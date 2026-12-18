//! Preguntas a tus documentos con citas.
//!
//! 1. Búsqueda híbrida: palabras (FTS5) y significado (vectores), unidas con
//!    Reciprocal Rank Fusion.
//! 2. El modelo recibe solo los 3 mejores fragmentos numerados y responde
//!    citando sus números. Si no están ahí, dice "No lo encuentro" (decisión 021).
//! 3. Cada número se vuelve "documento, página" con un enlace al lector; una cita
//!    a un número que no se entregó se descarta.
//!
//! El mensaje del sistema es el de la prueba 4.

use std::collections::HashMap;

use rusqlite::{params, Connection};
use serde::Serialize;

use crate::Result;

/// Fragmentos que recibe el modelo.
pub const SOURCES: usize = 3;

pub const NOT_FOUND: &str = "No lo encuentro en tus documentos.";

pub fn system_prompt() -> String {
    format!(
        "Eres el asistente de estudio de Kaizu. Respondes en español, en dos o tres frases, usando solo la información de los fragmentos que te dan. Después de cada dato pon entre corchetes el número del fragmento de donde sale, por ejemplo [2]. Si los fragmentos no tienen la respuesta, responde exactamente: {NOT_FOUND}"
    )
}

/// Palabras que no ayudan a encontrar nada (las mismas de la prueba 4).
const STOP: &[&str] = &[
    "a", "al", "algo", "con", "cual", "cuando", "de", "del", "el", "en", "es", "esta", "este",
    "la", "las", "lo", "los", "para", "por", "que", "qué", "se", "sin", "su", "sus", "un", "una",
    "uno", "y", "o", "como", "cómo", "cuántos", "cuántas", "cuánto", "hay", "entre", "sirve",
    "sirven", "cuál", "cuáles", "dónde", "donde", "quién", "quien",
];

/// Consulta FTS5 para una pregunta: cualquiera de sus palabras con contenido,
/// cada una entre comillas y como prefijo. Nada de la sintaxis de FTS5 pasa
/// sin escapar.
pub fn keyword_query(question: &str) -> Option<String> {
    let mut seen = Vec::new();
    for w in question.split(|c: char| !c.is_alphanumeric()) {
        let lower = w.to_lowercase();
        if lower.chars().count() < 2 || STOP.contains(&lower.as_str()) || seen.contains(&lower) {
            continue;
        }
        seen.push(lower);
        if seen.len() == 16 {
            break;
        }
    }
    if seen.is_empty() {
        None
    } else {
        Some(
            seen.iter()
                .map(|t| format!("\"{t}\"*"))
                .collect::<Vec<_>>()
                .join(" OR "),
        )
    }
}

/// Fragmentos ordenados por BM25 para la pregunta.
pub fn keyword_ranking(
    conn: &Connection,
    question: &str,
    document: Option<i64>,
    limit: u32,
) -> Result<Vec<i64>> {
    let Some(q) = keyword_query(question) else {
        return Ok(Vec::new());
    };
    let mut stmt = conn.prepare(
        "SELECT c.id FROM chunks_fts
         JOIN chunks c ON c.id = chunks_fts.rowid
         WHERE chunks_fts MATCH ?1 AND (?2 IS NULL OR c.document_id = ?2)
         ORDER BY bm25(chunks_fts)
         LIMIT ?3",
    )?;
    let ids = stmt
        .query_map(params![q, document, limit], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<i64>>>()?;
    Ok(ids)
}

/// Reciprocal Rank Fusion (k = 60) de varias listas ya ordenadas.
pub fn fuse(lists: &[&[i64]]) -> Vec<i64> {
    let mut score: HashMap<i64, f64> = HashMap::new();
    let mut first_seen: Vec<i64> = Vec::new();
    for list in lists {
        for (rank, id) in list.iter().enumerate() {
            let e = score.entry(*id).or_insert_with(|| {
                first_seen.push(*id);
                0.0
            });
            *e += 1.0 / (60.0 + rank as f64 + 1.0);
        }
    }
    let mut ids = first_seen;
    ids.sort_by(|a, b| score[b].total_cmp(&score[a]));
    ids
}

/// Un fragmento entregado al modelo, con todo lo que hace falta para citarlo.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    /// Número con el que lo cita el modelo, desde 1.
    pub n: usize,
    pub chunk_id: i64,
    pub document_id: i64,
    pub document_title: String,
    pub page: Option<u32>,
    pub block: Option<i64>,
    pub section: Option<String>,
    pub text: String,
}

/// Carga los fragmentos en el orden dado y los numera.
pub fn load_sources(conn: &Connection, ids: &[i64]) -> Result<Vec<Source>> {
    let mut stmt = conn.prepare(
        "SELECT c.id, c.document_id, d.title, c.page_start, c.block_start, s.title, c.text
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         LEFT JOIN sections s ON s.id = c.section_id
         WHERE c.id = ?1",
    )?;
    let mut out = Vec::new();
    for id in ids {
        let row = stmt.query_row([id], |r| {
            Ok(Source {
                n: 0,
                chunk_id: r.get(0)?,
                document_id: r.get(1)?,
                document_title: r.get(2)?,
                page: r.get(3)?,
                block: r.get(4)?,
                section: r.get(5)?,
                text: r.get(6)?,
            })
        });
        match row {
            Ok(mut s) => {
                s.n = out.len() + 1;
                out.push(s);
            }
            Err(rusqlite::Error::QueryReturnedNoRows) => continue,
            Err(e) => return Err(e.into()),
        }
    }
    Ok(out)
}

/// El mensaje con los fragmentos numerados y la pregunta.
pub fn user_prompt(question: &str, sources: &[Source]) -> String {
    let list = sources
        .iter()
        .map(|s| {
            let place = match s.page {
                Some(p) => format!("{}, pág. {p}", s.document_title),
                None => s.document_title.clone(),
            };
            format!("[{}] ({place}) {}", s.n, s.text.replace('\n', " "))
        })
        .collect::<Vec<_>>()
        .join("\n\n");
    format!("Fragmentos:\n{list}\n\nPregunta: {}", question.trim())
}

/// Números citados en la respuesta, sin repetir, y cuántas citas apuntan a un
/// fragmento que no se entregó.
pub fn citations(answer: &str, sources: usize) -> (Vec<usize>, usize) {
    let mut valid = Vec::new();
    let mut invalid = 0;
    let bytes = answer.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'[' {
            let start = i + 1;
            let mut j = start;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            if j > start && j < bytes.len() && bytes[j] == b']' {
                match answer[start..j].parse::<usize>() {
                    Ok(n) if (1..=sources).contains(&n) => {
                        if !valid.contains(&n) {
                            valid.push(n);
                        }
                    }
                    _ => invalid += 1,
                }
                i = j;
            }
        }
        i += 1;
    }
    (valid, invalid)
}

/// Quita de la respuesta las citas a fragmentos que no se entregaron.
pub fn strip_invalid(answer: &str, sources: usize) -> String {
    let mut out = String::with_capacity(answer.len());
    let mut rest = answer;
    while let Some(open) = rest.find('[') {
        let after = &rest[open + 1..];
        let digits = after.chars().take_while(|c| c.is_ascii_digit()).count();
        let closes = digits > 0 && after[digits..].starts_with(']');
        if closes {
            let n: usize = after[..digits].parse().unwrap_or(0);
            out.push_str(&rest[..open]);
            if (1..=sources).contains(&n) {
                out.push_str(&rest[open..open + digits + 2]);
            } else if out.ends_with(' ') {
                out.pop();
            }
            rest = &after[digits + 1..];
        } else {
            out.push_str(&rest[..open + 1]);
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

pub fn is_not_found(answer: &str) -> bool {
    answer.to_lowercase().contains("no lo encuentro")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn la_consulta_usa_las_palabras_con_contenido() {
        assert_eq!(
            keyword_query("¿Qué es la tercera forma normal?").unwrap(),
            "\"tercera\"* OR \"forma\"* OR \"normal\"*"
        );
        assert!(keyword_query("¿qué es?").is_none());
        // Nada de la sintaxis de FTS5 pasa.
        assert_eq!(keyword_query("NEAR(\"x*").unwrap(), "\"near\"*");
    }

    #[test]
    fn la_fusion_premia_lo_que_aparece_en_las_dos_listas() {
        let words = [1, 2, 3];
        let meaning = [4, 3, 5];
        let fused = fuse(&[&words, &meaning]);
        assert_eq!(fused[0], 3);
        assert_eq!(fused.len(), 5);
    }

    #[test]
    fn busca_por_palabras_en_todos_o_en_uno() {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name) VALUES
                 (1, 'a', 'pdf', 'Bases', 'a.pdf'), (2, 'b', 'pdf', 'Otro', 'b.pdf');
             INSERT INTO chunks (id, document_id, ordinal, page_start, text) VALUES
                 (1, 1, 0, 87, 'La tercera forma normal evita datos repetidos'),
                 (2, 2, 0, 3, 'Una forma de integrar'),
                 (3, 1, 1, 90, 'Claves primarias');",
        )
        .unwrap();
        let ids = keyword_ranking(&conn, "¿Qué es la tercera forma normal?", None, 10).unwrap();
        assert_eq!(ids[0], 1);
        assert!(ids.contains(&2));
        assert_eq!(
            keyword_ranking(&conn, "forma normal", Some(2), 10).unwrap(),
            [2]
        );

        let sources = load_sources(&conn, &[3, 99, 1]).unwrap();
        assert_eq!(sources.len(), 2);
        assert_eq!((sources[0].n, sources[0].chunk_id), (1, 3));
        assert_eq!((sources[1].n, sources[1].page), (2, Some(87)));
        let prompt = user_prompt("¿Qué es?", &sources);
        assert!(prompt.contains("[2] (Bases, pág. 87) La tercera forma normal"));
        assert!(prompt.ends_with("Pregunta: ¿Qué es?"));
    }

    #[test]
    fn lee_las_citas_y_descarta_las_que_no_existen() {
        let a = "La 3FN evita repetidos [2]. Usa claves [1][2] y algo más [7]. Ver [x].";
        assert_eq!(citations(a, 3), (vec![2, 1], 1));
        assert_eq!(
            strip_invalid(a, 3),
            "La 3FN evita repetidos [2]. Usa claves [1][2] y algo más. Ver [x]."
        );
        assert!(is_not_found(NOT_FOUND));
    }
}
