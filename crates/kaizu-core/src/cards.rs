//! Tarjetas de repaso (fase 4): la IA propone preguntas y respuestas para los
//! conceptos aprobados, tú las apruebas, y FSRS decide cuándo vuelve cada una.
//! El cálculo de FSRS vive en la interfaz (ts-fsrs); aquí se guarda el estado.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::concepts::key;
use crate::{Error, Result};

/// Conceptos por tanda: pocos, para que quepan con su texto de apoyo.
pub const MAX_CONCEPTS_PER_BATCH: usize = 4;
/// Tarjetas que puede proponer la IA por concepto.
pub const MAX_PER_CONCEPT: usize = 3;
pub const FRONT_MAX: usize = 300;
pub const BACK_MAX: usize = 600;
/// Texto de apoyo por concepto, en caracteres.
const SUPPORT_MAX: usize = 2_400;

fn clean(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Un concepto tal como lo ve el modelo en una tanda.
#[derive(Debug, Clone)]
pub struct Target {
    pub n: usize,
    pub concept_id: i64,
    pub name: String,
    pub summary: String,
    pub support: String,
}

/// Conceptos de un documento que aún no tienen tarjetas ni propuestas
/// pendientes, en el orden del texto, partidos en tandas que caben en el
/// contexto del modelo.
pub fn batches(conn: &Connection, document_id: i64, budget: usize) -> Result<Vec<Vec<Target>>> {
    let concepts: Vec<(i64, String, String)> = conn
        .prepare(
            "SELECT c.id, c.name, c.summary FROM concepts c
             LEFT JOIN concept_sources cs ON cs.concept_id = c.id
             LEFT JOIN chunks ch ON ch.id = cs.chunk_id
             WHERE c.document_id = ?1
               AND NOT EXISTS (SELECT 1 FROM cards WHERE concept_id = c.id)
               AND NOT EXISTS (
                   SELECT 1 FROM proposals p
                   WHERE p.kind = 'card' AND p.status = 'pending'
                     AND json_extract(p.payload, '$.conceptId') = c.id)
             GROUP BY c.id
             ORDER BY MIN(ch.ordinal), c.id",
        )?
        .query_map([document_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<std::result::Result<_, _>>()?;

    let mut support_stmt = conn.prepare(
        "SELECT ch.text FROM concept_sources cs JOIN chunks ch ON ch.id = cs.chunk_id
         WHERE cs.concept_id = ?1 ORDER BY ch.ordinal LIMIT 2",
    )?;
    let per_concept = (budget / MAX_CONCEPTS_PER_BATCH).clamp(600, SUPPORT_MAX);
    let mut out: Vec<Vec<Target>> = Vec::new();
    let mut size = 0usize;
    for (concept_id, name, summary) in concepts {
        let texts: Vec<String> = support_stmt
            .query_map([concept_id], |r| r.get::<_, String>(0))?
            .collect::<std::result::Result<_, _>>()?;
        let support: String = texts.join("\n").chars().take(per_concept).collect();
        let cost = support.len() + name.len() + summary.len() + 40;
        let full = out
            .last()
            .is_none_or(|b| b.len() >= MAX_CONCEPTS_PER_BATCH || size + cost > budget);
        if full {
            out.push(Vec::new());
            size = 0;
        }
        size += cost;
        let batch = out.last_mut().expect("hay una tanda");
        batch.push(Target {
            n: batch.len() + 1,
            concept_id,
            name,
            summary,
            support,
        });
    }
    Ok(out)
}

/// Esquema de la salida; el motor lo convierte en gramática (decisión 022).
pub fn schema(batch: &[Target]) -> Value {
    json!({
        "type": "object",
        "properties": {
            "tarjetas": {
                "type": "array",
                "minItems": 0,
                "maxItems": batch.len() * MAX_PER_CONCEPT,
                "items": {
                    "type": "object",
                    "properties": {
                        "concepto": { "type": "integer", "minimum": 1, "maximum": batch.len().max(1) },
                        "pregunta": { "type": "string", "minLength": 8, "maxLength": 200 },
                        "respuesta": { "type": "string", "minLength": 1, "maxLength": 300 }
                    },
                    "required": ["concepto", "pregunta", "respuesta"],
                    "additionalProperties": false
                }
            }
        },
        "required": ["tarjetas"],
        "additionalProperties": false
    })
}

pub fn system_prompt() -> String {
    format!(
        "Eres el asistente de estudio de Kaizu. Escribes tarjetas de repaso para un estudiante, \
a partir de conceptos numerados con su definición y el texto del documento de donde salen. \
Para cada concepto escribe una o dos tarjetas, como máximo {MAX_PER_CONCEPT}. Cada tarjeta \
tiene una pregunta concreta que se responde de memoria y una respuesta corta y exacta, de una \
frase o unas pocas palabras. Pregunta una sola cosa por tarjeta, no copies la definición \
entera como respuesta y usa solo información del texto. Escribe en español. Responde solo con \
JSON: {{\"tarjetas\":[{{\"concepto\":1,\"pregunta\":\"...\",\"respuesta\":\"...\"}}]}}"
    )
}

pub fn user_prompt(document_title: &str, batch: &[Target]) -> String {
    let body = batch
        .iter()
        .map(|t| {
            format!(
                "[{}] {}\nDefinición: {}\nTexto: {}",
                t.n, t.name, t.summary, t.support
            )
        })
        .collect::<Vec<_>>()
        .join("\n\n");
    format!("{document_title}\n\n{body}")
}

/// Una tarjeta propuesta, ya revisada contra la tanda.
#[derive(Debug, Clone, PartialEq)]
pub struct ProposedCard {
    pub concept_id: i64,
    pub front: String,
    pub back: String,
}

/// Revisa la salida del modelo sin confiar en la gramática (decisión 027).
pub fn validate(raw: &str, batch: &[Target]) -> std::result::Result<Vec<ProposedCard>, String> {
    let trimmed = raw.trim();
    let trimmed = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .unwrap_or(trimmed);
    let trimmed = trimmed.strip_suffix("```").unwrap_or(trimmed).trim();
    let v: Value =
        serde_json::from_str(trimmed).map_err(|_| "la IA no devolvió JSON".to_string())?;
    let list = v["tarjetas"]
        .as_array()
        .ok_or("falta la lista de tarjetas")?;
    let mut seen = HashSet::new();
    let mut per: HashMap<i64, usize> = HashMap::new();
    let mut out = Vec::new();
    for item in list {
        let Some(n) = item["concepto"].as_u64() else {
            continue;
        };
        let Some(t) = batch.iter().find(|t| t.n as u64 == n) else {
            continue;
        };
        let front = clean(item["pregunta"].as_str().unwrap_or(""));
        let back = clean(item["respuesta"].as_str().unwrap_or(""));
        if front.chars().count() < 8 || back.is_empty() {
            continue;
        }
        if front.chars().count() > FRONT_MAX || back.chars().count() > BACK_MAX {
            continue;
        }
        if !seen.insert(key(&front)) {
            continue;
        }
        let count = per.entry(t.concept_id).or_default();
        if *count >= MAX_PER_CONCEPT {
            continue;
        }
        *count += 1;
        out.push(ProposedCard {
            concept_id: t.concept_id,
            front,
            back,
        });
    }
    Ok(out)
}

// ------------------------------------------------------------- propuestas

/// Guarda lo propuesto. Salta las preguntas que ya existen para ese
/// concepto, como tarjeta o como propuesta. Devuelve cuántas guardó.
pub fn save_batch(
    conn: &mut Connection,
    document_id: i64,
    cards: &[ProposedCard],
) -> Result<usize> {
    let tx = conn.transaction()?;
    let mut known: HashSet<(i64, String)> = HashSet::new();
    {
        let mut stmt = tx.prepare(
            "SELECT k.concept_id, k.front FROM cards k JOIN concepts c ON c.id = k.concept_id
             WHERE c.document_id = ?1",
        )?;
        for row in stmt.query_map([document_id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })? {
            let (c, f) = row?;
            known.insert((c, key(&f)));
        }
        let mut stmt =
            tx.prepare("SELECT payload FROM proposals WHERE document_id = ?1 AND kind = 'card'")?;
        for p in stmt.query_map([document_id], |r| r.get::<_, String>(0))? {
            if let Ok(v) = serde_json::from_str::<Value>(&p?) {
                known.insert((
                    v["conceptId"].as_i64().unwrap_or(0),
                    key(v["front"].as_str().unwrap_or("")),
                ));
            }
        }
    }
    let mut saved = 0;
    for c in cards {
        if !known.insert((c.concept_id, key(&c.front))) {
            continue;
        }
        let payload = json!({ "conceptId": c.concept_id, "front": c.front, "back": c.back });
        tx.execute(
            "INSERT INTO proposals (kind, document_id, payload) VALUES ('card', ?1, ?2)",
            params![document_id, payload.to_string()],
        )?;
        saved += 1;
    }
    tx.commit()?;
    Ok(saved)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardProposalView {
    pub id: i64,
    pub document_id: i64,
    pub concept_id: i64,
    pub concept_name: String,
    pub front: String,
    pub back: String,
}

/// Tarjetas propuestas que esperan revisión, de conceptos que siguen
/// existiendo, en el orden de los conceptos.
pub fn pending(conn: &Connection) -> Result<Vec<CardProposalView>> {
    let mut stmt = conn.prepare(
        "SELECT p.id, p.document_id, c.id, c.name, p.payload
         FROM proposals p
         JOIN concepts c ON c.id = json_extract(p.payload, '$.conceptId')
         WHERE p.kind = 'card' AND p.status = 'pending'
         ORDER BY p.document_id, p.id",
    )?;
    let out = stmt
        .query_map([], |r| {
            let payload: String = r.get(4)?;
            let v: Value = serde_json::from_str(&payload).unwrap_or(Value::Null);
            Ok(CardProposalView {
                id: r.get(0)?,
                document_id: r.get(1)?,
                concept_id: r.get(2)?,
                concept_name: r.get(3)?,
                front: v["front"].as_str().unwrap_or("").to_string(),
                back: v["back"].as_str().unwrap_or("").to_string(),
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    Ok(out)
}

fn check_text(front: &str, back: &str) -> Result<(String, String)> {
    let front = front.trim().to_string();
    let back = back.trim().to_string();
    if front.chars().count() < 2 {
        return Err(Error::Invalid("la tarjeta necesita una pregunta".into()));
    }
    if back.is_empty() {
        return Err(Error::Invalid("la tarjeta necesita una respuesta".into()));
    }
    if front.chars().count() > FRONT_MAX {
        return Err(Error::Invalid(format!(
            "la pregunta puede tener hasta {FRONT_MAX} letras"
        )));
    }
    if back.chars().count() > BACK_MAX {
        return Err(Error::Invalid(format!(
            "la respuesta puede tener hasta {BACK_MAX} letras"
        )));
    }
    Ok((front, back))
}

/// Crea una tarjeta nueva, lista para su primer repaso ahora mismo.
pub fn create(
    conn: &Connection,
    concept_id: i64,
    front: &str,
    back: &str,
    now: &str,
) -> Result<i64> {
    let (front, back) = check_text(front, back)?;
    let exists: Option<i64> = conn
        .query_row("SELECT id FROM concepts WHERE id = ?1", [concept_id], |r| {
            r.get(0)
        })
        .optional()?;
    if exists.is_none() {
        return Err(Error::Invalid("ese concepto ya no existe".into()));
    }
    conn.execute(
        "INSERT INTO cards (concept_id, front, back, due) VALUES (?1, ?2, ?3, ?4)",
        params![concept_id, front, back, now],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Aprueba una propuesta con la pregunta y la respuesta que dejaste.
pub fn approve(
    conn: &mut Connection,
    proposal_id: i64,
    front: &str,
    back: &str,
    now: &str,
) -> Result<i64> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT payload, status FROM proposals WHERE id = ?1 AND kind = 'card'",
            [proposal_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (payload, status) =
        row.ok_or_else(|| Error::Invalid("esa propuesta ya no existe".into()))?;
    if status != "pending" {
        return Err(Error::Invalid("esa propuesta ya se revisó".into()));
    }
    let v: Value = serde_json::from_str(&payload).unwrap_or(Value::Null);
    let concept_id = v["conceptId"].as_i64().unwrap_or(0);
    let tx = conn.transaction()?;
    let id = create(&tx, concept_id, front, back, now)?;
    tx.execute(
        "UPDATE proposals SET status = 'approved' WHERE id = ?1",
        [proposal_id],
    )?;
    tx.commit()?;
    Ok(id)
}

pub fn reject(conn: &Connection, proposal_id: i64) -> Result<()> {
    conn.execute(
        "UPDATE proposals SET status = 'rejected' WHERE id = ?1 AND kind = 'card' AND status = 'pending'",
        [proposal_id],
    )?;
    Ok(())
}

// ----------------------------------------------------------------- tarjetas

/// El estado FSRS de una tarjeta, con los mismos nombres que ts-fsrs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub state: i64,
    pub due: String,
    pub stability: f64,
    pub difficulty: f64,
    pub elapsed_days: i64,
    pub scheduled_days: i64,
    pub learning_steps: i64,
    pub reps: i64,
    pub lapses: i64,
    pub last_review: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardView {
    pub id: i64,
    pub concept_id: i64,
    pub document_id: i64,
    pub front: String,
    pub back: String,
    #[serde(flatten)]
    pub schedule: Schedule,
}

/// Todas las tarjetas, en el orden de sus conceptos.
pub fn list(conn: &Connection) -> Result<Vec<CardView>> {
    let mut stmt = conn.prepare(
        "SELECT k.id, k.concept_id, c.document_id, k.front, k.back, k.state, k.due, k.stability,
                k.difficulty, k.elapsed_days, k.scheduled_days, k.learning_steps, k.reps,
                k.lapses, k.last_review
         FROM cards k JOIN concepts c ON c.id = k.concept_id
         ORDER BY c.document_id, k.concept_id, k.id",
    )?;
    let out = stmt
        .query_map([], |r| {
            Ok(CardView {
                id: r.get(0)?,
                concept_id: r.get(1)?,
                document_id: r.get(2)?,
                front: r.get(3)?,
                back: r.get(4)?,
                schedule: Schedule {
                    state: r.get(5)?,
                    due: r.get(6)?,
                    stability: r.get(7)?,
                    difficulty: r.get(8)?,
                    elapsed_days: r.get(9)?,
                    scheduled_days: r.get(10)?,
                    learning_steps: r.get(11)?,
                    reps: r.get(12)?,
                    lapses: r.get(13)?,
                    last_review: r.get(14)?,
                },
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    Ok(out)
}

pub fn update(conn: &Connection, card_id: i64, front: &str, back: &str) -> Result<()> {
    let (front, back) = check_text(front, back)?;
    let n = conn.execute(
        "UPDATE cards SET front = ?2, back = ?3 WHERE id = ?1",
        params![card_id, front, back],
    )?;
    if n == 0 {
        return Err(Error::Invalid("esa tarjeta ya no existe".into()));
    }
    Ok(())
}

pub fn delete(conn: &Connection, card_id: i64) -> Result<()> {
    conn.execute("DELETE FROM cards WHERE id = ?1", [card_id])?;
    Ok(())
}

/// Guarda un repaso: el nuevo estado que calculó FSRS y la nota en el
/// historial, juntos.
pub fn record_review(
    conn: &mut Connection,
    card_id: i64,
    rating: i64,
    next: &Schedule,
    reviewed_at: &str,
) -> Result<()> {
    if !(1..=4).contains(&rating) {
        return Err(Error::Invalid("la nota va de 1 a 4".into()));
    }
    if !(0..=3).contains(&next.state) || !next.stability.is_finite() || !next.difficulty.is_finite()
    {
        return Err(Error::Invalid(
            "el estado de la tarjeta no es válido".into(),
        ));
    }
    let tx = conn.transaction()?;
    let before: Option<i64> = tx
        .query_row("SELECT state FROM cards WHERE id = ?1", [card_id], |r| {
            r.get(0)
        })
        .optional()?;
    let before = before.ok_or_else(|| Error::Invalid("esa tarjeta ya no existe".into()))?;
    tx.execute(
        "UPDATE cards SET state = ?2, due = ?3, stability = ?4, difficulty = ?5,
             elapsed_days = ?6, scheduled_days = ?7, learning_steps = ?8, reps = ?9,
             lapses = ?10, last_review = ?11
         WHERE id = ?1",
        params![
            card_id,
            next.state,
            next.due,
            next.stability,
            next.difficulty,
            next.elapsed_days,
            next.scheduled_days,
            next.learning_steps,
            next.reps,
            next.lapses,
            next.last_review
        ],
    )?;
    tx.execute(
        "INSERT INTO reviews (card_id, rating, state_before, scheduled_days, reviewed_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![card_id, rating, before, next.scheduled_days, reviewed_at],
    )?;
    tx.commit()?;
    Ok(())
}

/// Repasos hechos desde una fecha (ISO 8601), para el contador del día.
pub fn reviews_since(conn: &Connection, since: &str) -> Result<i64> {
    Ok(conn.query_row(
        "SELECT COUNT(*) FROM reviews WHERE reviewed_at >= ?1",
        [since],
        |r| r.get(0),
    )?)
}

// ------------------------------------------------------------------- trabajos

pub use crate::concepts::Job;

/// Pone un documento en la cola de tarjetas.
pub fn enqueue(conn: &Connection, document_id: i64) -> Result<()> {
    conn.execute(
        "INSERT INTO card_jobs (document_id) VALUES (?1)
         ON CONFLICT (document_id) DO UPDATE SET
             status = 'queued', error = NULL, next_part = 0, total_parts = 0,
             updated_at = datetime('now')",
        [document_id],
    )?;
    Ok(())
}

pub fn jobs(conn: &Connection) -> Result<Vec<Job>> {
    let mut stmt = conn.prepare(
        "SELECT document_id, status, next_part, total_parts, error FROM card_jobs ORDER BY rowid",
    )?;
    let out = stmt
        .query_map([], |r| {
            Ok(Job {
                document_id: r.get(0)?,
                status: r.get(1)?,
                next_part: r.get(2)?,
                total_parts: r.get(3)?,
                error: r.get(4)?,
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    Ok(out)
}

pub fn next_job(conn: &Connection) -> Result<Option<Job>> {
    Ok(jobs(conn)?
        .into_iter()
        .find(|j| j.status == "queued" || j.status == "running"))
}

pub fn mark_job(
    conn: &Connection,
    document_id: i64,
    status: &str,
    next_part: i64,
    total_parts: i64,
    error: Option<&str>,
) -> Result<()> {
    conn.execute(
        "UPDATE card_jobs SET status = ?2, next_part = ?3, total_parts = ?4, error = ?5,
             updated_at = datetime('now')
         WHERE document_id = ?1",
        params![document_id, status, next_part, total_parts, error],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    const NOW: &str = "2026-12-18T15:00:00.000Z";

    #[test]
    fn schedule_reads_the_interface_json() {
        let s: Schedule = serde_json::from_str(
            r#"{"state":2,"due":"2026-12-21T15:00:00.000Z","stability":3.17,"difficulty":5.28,
                "elapsedDays":0,"scheduledDays":3,"learningSteps":0,"reps":2,"lapses":0,
                "lastReview":"2026-12-18T15:00:00.000Z"}"#,
        )
        .unwrap();
        assert_eq!(s.scheduled_days, 3);
        assert_eq!(s.last_review.as_deref(), Some(NOW));
        let back = serde_json::to_value(&s).unwrap();
        assert_eq!(back["learningSteps"], 0);
    }

    fn sample() -> Connection {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name) VALUES (1, 'h', 'pdf', 'Redes', 'h.pdf');
             INSERT INTO chunks (id, document_id, section_id, ordinal, page_start, page_end, block_start, block_end, text) VALUES
                 (11, 1, NULL, 0, 1, 1, 0, 1, 'Un protocolo es un conjunto de reglas para comunicarse.'),
                 (12, 1, NULL, 1, 2, 2, 2, 3, 'TCP usa un saludo de tres pasos: SYN, SYN-ACK y ACK.');
             INSERT INTO concepts (id, document_id, name, summary) VALUES
                 (1, 1, 'Protocolo', 'Reglas para comunicarse.'),
                 (2, 1, 'Saludo de tres pasos', 'Cómo TCP abre una conexión.');
             INSERT INTO concept_sources (concept_id, chunk_id) VALUES (1, 11), (2, 12);",
        )
        .unwrap();
        conn
    }

    #[test]
    fn arma_tandas_con_el_texto_de_cada_concepto() {
        let conn = sample();
        let b = batches(&conn, 1, 10_000).unwrap();
        assert_eq!(b.len(), 1);
        assert_eq!(b[0].len(), 2);
        assert_eq!(b[0][1].n, 2);
        assert!(b[0][1].support.contains("SYN-ACK"));
        // Con poco espacio, una tanda por concepto.
        assert_eq!(batches(&conn, 1, 100).unwrap().len(), 2);
    }

    #[test]
    fn valida_y_guarda_sin_repetir() {
        let mut conn = sample();
        let b = &batches(&conn, 1, 10_000).unwrap()[0];
        let raw = r#"{"tarjetas":[
            {"concepto":1,"pregunta":"¿Qué es un protocolo?","respuesta":"Un conjunto de reglas para comunicarse."},
            {"concepto":1,"pregunta":"¿Qué es un protocolo?","respuesta":"Repetida."},
            {"concepto":2,"pregunta":"¿Cuáles son los pasos del saludo de TCP?","respuesta":"SYN, SYN-ACK y ACK."},
            {"concepto":9,"pregunta":"¿Concepto que no existe?","respuesta":"No."},
            {"concepto":2,"pregunta":"corta","respuesta":"x"}
        ]}"#;
        let cards = validate(raw, b).unwrap();
        assert_eq!(cards.len(), 2);
        assert_eq!(save_batch(&mut conn, 1, &cards).unwrap(), 2);
        assert_eq!(save_batch(&mut conn, 1, &cards).unwrap(), 0);
        // Con propuestas pendientes, esos conceptos ya no entran en otra tanda.
        assert!(batches(&conn, 1, 10_000).unwrap().is_empty());
        assert!(validate("no es json", b).is_err());
    }

    #[test]
    fn aprueba_repasa_y_borra_con_el_concepto() {
        let mut conn = sample();
        let b = &batches(&conn, 1, 10_000).unwrap()[0];
        let cards = validate(
            r#"{"tarjetas":[{"concepto":1,"pregunta":"¿Qué es un protocolo?","respuesta":"Reglas."}]}"#,
            b,
        )
        .unwrap();
        save_batch(&mut conn, 1, &cards).unwrap();
        let p = pending(&conn).unwrap();
        assert_eq!(p.len(), 1);
        assert_eq!(p[0].concept_name, "Protocolo");
        let id = approve(
            &mut conn,
            p[0].id,
            "¿Qué es un protocolo de red?",
            "Reglas.",
            NOW,
        )
        .unwrap();
        assert!(approve(&mut conn, p[0].id, "x", "y", NOW).is_err());
        assert!(pending(&conn).unwrap().is_empty());

        let list = list(&conn).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].schedule.state, 0);
        assert_eq!(list[0].schedule.due, NOW);

        let next = Schedule {
            state: 2,
            due: "2026-12-21T15:00:00.000Z".into(),
            stability: 3.2,
            difficulty: 5.1,
            elapsed_days: 0,
            scheduled_days: 3,
            learning_steps: 0,
            reps: 1,
            lapses: 0,
            last_review: Some(NOW.into()),
        };
        record_review(&mut conn, id, 3, &next, NOW).unwrap();
        assert!(record_review(&mut conn, id, 7, &next, NOW).is_err());
        assert_eq!(super::list(&conn).unwrap()[0].schedule, next);
        assert_eq!(reviews_since(&conn, "2026-12-18").unwrap(), 1);

        conn.execute("DELETE FROM concepts WHERE id = 1", [])
            .unwrap();
        assert!(super::list(&conn).unwrap().is_empty());
        assert_eq!(reviews_since(&conn, "2026-12-18").unwrap(), 0);
    }

    #[test]
    fn crea_a_mano_y_revisa_el_texto() {
        let conn = sample();
        assert!(create(&conn, 2, "", "algo", NOW).is_err());
        assert!(create(&conn, 99, "¿Pregunta?", "Respuesta", NOW).is_err());
        let id = create(&conn, 2, "¿Cuántos pasos tiene?", "Tres", NOW).unwrap();
        update(&conn, id, "¿Cuántos pasos tiene el saludo?", "Tres").unwrap();
        assert_eq!(
            super::list(&conn).unwrap()[0].front,
            "¿Cuántos pasos tiene el saludo?"
        );
        delete(&conn, id).unwrap();
        assert!(super::list(&conn).unwrap().is_empty());
    }
}
