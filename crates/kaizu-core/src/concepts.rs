//! Conceptos (fase 3): la IA lee cada parte de un documento, propone los
//! conceptos clave con los fragmentos que los respaldan y un resumen corto.
//! Nada entra al universo hasta que lo apruebas (decisión 010).

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};

use crate::{Error, Result};

/// Conceptos buscados por documento; con muchas partes, cada una aporta menos.
pub const DOC_TARGET: usize = 48;
/// Tope por parte (prueba 5: con 6 la salida siempre fue válida).
pub const MAX_PER_PART: usize = 6;
pub const MIN_PER_PART: usize = 2;
/// Fragmentos que puede citar cada concepto.
pub const MAX_SOURCES: usize = 3;

pub const NAME_MAX: usize = 80;
pub const SUMMARY_MAX: usize = 600;

/// Un fragmento tal como lo ve el modelo: numerado desde 1 dentro de la parte.
#[derive(Debug, Clone)]
pub struct Fragment {
    pub n: usize,
    pub chunk_id: i64,
    pub page: Option<u32>,
    pub text: String,
}

/// Un pedazo del documento que cabe en el contexto del modelo: un capítulo
/// entero o una parte de él.
#[derive(Debug, Clone)]
pub struct Part {
    pub index: usize,
    pub section_id: Option<i64>,
    pub title: String,
    pub fragments: Vec<Fragment>,
}

impl Part {
    pub fn pages(&self) -> (Option<u32>, Option<u32>) {
        let pages: Vec<u32> = self.fragments.iter().filter_map(|f| f.page).collect();
        (pages.iter().min().copied(), pages.iter().max().copied())
    }
}

/// Caracteres de documento que caben en una parte, según el contexto del
/// modelo. Se deja lugar para las instrucciones y la respuesta.
pub fn budget_chars(context_tokens: u32) -> usize {
    let usable = context_tokens.saturating_sub(1_600) as usize;
    (usable * 5 / 2).clamp(3_000, 18_000)
}

/// Tope de conceptos por parte para un documento de `parts` partes.
pub fn cap_per_part(parts: usize) -> usize {
    DOC_TARGET
        .div_ceil(parts.max(1))
        .clamp(MIN_PER_PART, MAX_PER_PART)
}

/// Parte el documento por capítulos (los títulos del nivel más alto) y, si un
/// capítulo no cabe, en pedazos seguidos que sí caben.
pub fn parts(conn: &Connection, document_id: i64, budget: usize) -> Result<Vec<Part>> {
    let sections: Vec<(i64, i64, String)> = conn
        .prepare("SELECT id, level, title FROM sections WHERE document_id = ?1 ORDER BY ordinal")?
        .query_map([document_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<std::result::Result<_, _>>()?;
    let top = sections.iter().map(|s| s.1).min().unwrap_or(1);
    let mut chapter_of: HashMap<i64, (i64, String)> = HashMap::new();
    let mut current: Option<(i64, String)> = None;
    for (id, level, title) in &sections {
        if *level == top || current.is_none() {
            current = Some((*id, title.clone()));
        }
        if let Some(c) = &current {
            chapter_of.insert(*id, c.clone());
        }
    }

    let chunks: Vec<(i64, Option<i64>, Option<u32>, String)> = conn
        .prepare(
            "SELECT id, section_id, page_start, text FROM chunks
             WHERE document_id = ?1 ORDER BY ordinal",
        )?
        .query_map([document_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<std::result::Result<_, _>>()?;

    let mut out: Vec<Part> = Vec::new();
    let mut size = 0usize;
    let mut last_chapter: Option<Option<i64>> = None;
    for (chunk_id, section, page, text) in chunks {
        let chapter = section.and_then(|s| chapter_of.get(&s).cloned());
        let chapter_id = chapter.as_ref().map(|c| c.0);
        let same = last_chapter == Some(chapter_id);
        if !same || size + text.len() > budget || out.is_empty() {
            let title = chapter.as_ref().map(|c| c.1.clone()).unwrap_or_default();
            out.push(Part {
                index: out.len(),
                section_id: chapter_id,
                title,
                fragments: Vec::new(),
            });
            size = 0;
        }
        last_chapter = Some(chapter_id);
        size += text.len();
        let part = out.last_mut().expect("hay una parte");
        part.fragments.push(Fragment {
            n: part.fragments.len() + 1,
            chunk_id,
            page,
            text,
        });
    }
    // Los capítulos partidos y los pedazos sin título se nombran por páginas.
    let mut seen: HashMap<String, usize> = HashMap::new();
    for p in &out {
        *seen.entry(p.title.clone()).or_default() += 1;
    }
    for p in &mut out {
        let pages = match p.pages() {
            (Some(a), Some(b)) if a != b => format!("págs. {a} a {b}"),
            (Some(a), _) => format!("pág. {a}"),
            _ => String::new(),
        };
        if p.title.is_empty() {
            p.title = if pages.is_empty() {
                format!("Parte {}", p.index + 1)
            } else {
                capitalize(&pages)
            };
        } else if seen.get(&p.title).copied().unwrap_or(0) > 1 && !pages.is_empty() {
            p.title = format!("{} ({pages})", p.title);
        }
    }
    Ok(out)
}

fn capitalize(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// Esquema de la salida; el motor lo convierte en gramática (decisión 022).
pub fn schema(part: &Part, cap: usize) -> Value {
    json!({
        "type": "object",
        "properties": {
            "resumen": { "type": "string", "minLength": 20, "maxLength": 500 },
            "conceptos": {
                "type": "array",
                "minItems": 0,
                "maxItems": cap,
                "items": {
                    "type": "object",
                    "properties": {
                        "nombre": { "type": "string", "minLength": 2, "maxLength": 60 },
                        "definicion": { "type": "string", "minLength": 20, "maxLength": 300 },
                        "fragmentos": {
                            "type": "array",
                            "minItems": 1,
                            "maxItems": MAX_SOURCES,
                            "items": { "type": "integer", "minimum": 1, "maximum": part.fragments.len().max(1) }
                        }
                    },
                    "required": ["nombre", "definicion", "fragmentos"],
                    "additionalProperties": false
                }
            }
        },
        "required": ["resumen", "conceptos"],
        "additionalProperties": false
    })
}

pub fn system_prompt(cap: usize) -> String {
    format!(
        "Eres el asistente de estudio de Kaizu. Lees una parte de los documentos de un estudiante, \
dividida en fragmentos numerados, y haces dos cosas. Primero, un resumen de dos o tres frases \
de lo que trata esa parte. Segundo, los conceptos clave que el estudiante debería aprender: \
como máximo {cap}, solo los importantes y solo con información del texto. Un concepto es una \
idea, término, persona, lugar o proceso que se puede definir; no propongas frases sueltas ni \
datos de edición. Si la parte no tiene nada que aprender (un índice, una portada, créditos), \
devuelve la lista vacía. Para cada concepto da un nombre corto, una definición de una o dos \
frases en español con tus palabras y los números de los fragmentos que la respaldan. \
Responde solo con JSON: {{\"resumen\":\"...\",\"conceptos\":[{{\"nombre\":\"...\",\
\"definicion\":\"...\",\"fragmentos\":[1]}}]}}"
    )
}

pub fn user_prompt(document_title: &str, part: &Part) -> String {
    let body = part
        .fragments
        .iter()
        .map(|f| match f.page {
            Some(p) => format!("[{}] (pág. {p})\n{}", f.n, f.text),
            None => format!("[{}]\n{}", f.n, f.text),
        })
        .collect::<Vec<_>>()
        .join("\n\n");
    format!("{document_title} · {}\n\n{body}", part.title)
}

/// Un concepto propuesto, ya revisado contra la parte.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proposed {
    pub name: String,
    pub summary: String,
    pub chunk_ids: Vec<i64>,
    pub pages: Vec<u32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PartOutput {
    pub summary: String,
    pub concepts: Vec<Proposed>,
}

/// Nombre para comparar: sin mayúsculas, tildes ni signos.
pub fn key(name: &str) -> String {
    name.trim()
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'ä' | 'â' => 'a',
            'é' | 'è' | 'ë' | 'ê' => 'e',
            'í' | 'ì' | 'ï' | 'î' => 'i',
            'ó' | 'ò' | 'ö' | 'ô' => 'o',
            'ú' | 'ù' | 'ü' | 'û' => 'u',
            c if c.is_alphanumeric() => c,
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn clean(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Revisa la salida del modelo sin confiar en la gramática (decisión 027).
/// Error si no es JSON o no tiene la forma; los conceptos sueltos que no
/// cumplen se descartan.
pub fn validate(raw: &str, part: &Part, cap: usize) -> std::result::Result<PartOutput, String> {
    let trimmed = raw.trim();
    let trimmed = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .unwrap_or(trimmed);
    let trimmed = trimmed.strip_suffix("```").unwrap_or(trimmed).trim();
    let v: Value =
        serde_json::from_str(trimmed).map_err(|_| "la IA no devolvió JSON".to_string())?;
    let summary = clean(v["resumen"].as_str().ok_or("falta el resumen")?);
    let list = v["conceptos"]
        .as_array()
        .ok_or("falta la lista de conceptos")?;
    let mut seen = HashSet::new();
    let mut concepts = Vec::new();
    for item in list {
        let name = clean(item["nombre"].as_str().unwrap_or(""));
        let def = clean(item["definicion"].as_str().unwrap_or(""));
        let n_chars = name.chars().count();
        if !(2..=NAME_MAX).contains(&n_chars) || def.chars().count() < 20 {
            continue;
        }
        if !seen.insert(key(&name)) {
            continue;
        }
        let mut chunk_ids = Vec::new();
        let mut pages = Vec::new();
        for n in item["fragmentos"].as_array().into_iter().flatten() {
            let Some(n) = n.as_u64() else { continue };
            let Some(f) = part.fragments.iter().find(|f| f.n as u64 == n) else {
                continue;
            };
            if !chunk_ids.contains(&f.chunk_id) && chunk_ids.len() < MAX_SOURCES {
                chunk_ids.push(f.chunk_id);
                if let Some(p) = f.page {
                    if !pages.contains(&p) {
                        pages.push(p);
                    }
                }
            }
        }
        if chunk_ids.is_empty() {
            continue;
        }
        pages.sort_unstable();
        concepts.push(Proposed {
            name,
            summary: def.chars().take(SUMMARY_MAX).collect(),
            chunk_ids,
            pages,
        });
        if concepts.len() == cap {
            break;
        }
    }
    Ok(PartOutput { summary, concepts })
}

// ------------------------------------------------------------- guardar y leer

/// Guarda lo propuesto para una parte. Salta lo que ya está aprobado o
/// pendiente con el mismo nombre en el documento. Devuelve cuántos guardó.
pub fn save_part(
    conn: &mut Connection,
    document_id: i64,
    part: &Part,
    out: &PartOutput,
) -> Result<usize> {
    let tx = conn.transaction()?;
    let mut known: HashSet<String> = HashSet::new();
    {
        let mut stmt = tx.prepare("SELECT name FROM concepts WHERE document_id = ?1")?;
        for n in stmt.query_map([document_id], |r| r.get::<_, String>(0))? {
            known.insert(key(&n?));
        }
        let mut stmt = tx.prepare(
            "SELECT payload FROM proposals
             WHERE document_id = ?1 AND kind = 'concept' AND status != 'rejected'",
        )?;
        for p in stmt.query_map([document_id], |r| r.get::<_, String>(0))? {
            if let Ok(v) = serde_json::from_str::<Value>(&p?) {
                known.insert(key(v["name"].as_str().unwrap_or("")));
            }
        }
    }
    let mut saved = 0;
    for c in &out.concepts {
        if !known.insert(key(&c.name)) {
            continue;
        }
        let payload = json!({
            "name": c.name,
            "summary": c.summary,
            "chunkIds": c.chunk_ids,
            "pages": c.pages,
            "chapter": part.title,
            "part": part.index,
        });
        tx.execute(
            "INSERT INTO proposals (kind, document_id, section_id, payload) VALUES ('concept', ?1, ?2, ?3)",
            params![document_id, part.section_id, payload.to_string()],
        )?;
        saved += 1;
    }
    let (from, to) = part.pages();
    tx.execute(
        "INSERT INTO part_summaries (document_id, part, title, summary, page_start, page_end)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (document_id, part) DO UPDATE SET
             title = excluded.title, summary = excluded.summary,
             page_start = excluded.page_start, page_end = excluded.page_end",
        params![
            document_id,
            part.index as i64,
            part.title,
            out.summary,
            from,
            to
        ],
    )?;
    tx.commit()?;
    Ok(saved)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProposalView {
    pub id: i64,
    pub document_id: i64,
    pub part: i64,
    pub chapter: String,
    pub name: String,
    pub summary: String,
    pub pages: Vec<u32>,
    pub chunk_ids: Vec<i64>,
}

/// Propuestas pendientes; de un documento o de todos.
pub fn pending(conn: &Connection, document_id: Option<i64>) -> Result<Vec<ProposalView>> {
    let mut stmt = conn.prepare(
        "SELECT id, document_id, payload FROM proposals
         WHERE kind = 'concept' AND status = 'pending' AND (?1 IS NULL OR document_id = ?1)
         ORDER BY document_id, id",
    )?;
    let rows = stmt.query_map([document_id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, String>(2)?,
        ))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (id, doc, payload) = row?;
        let v: Value = serde_json::from_str(&payload).unwrap_or(Value::Null);
        out.push(ProposalView {
            id,
            document_id: doc,
            part: v["part"].as_i64().unwrap_or(0),
            chapter: v["chapter"].as_str().unwrap_or("").to_string(),
            name: v["name"].as_str().unwrap_or("").to_string(),
            summary: v["summary"].as_str().unwrap_or("").to_string(),
            pages: v["pages"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|p| p.as_u64().map(|p| p as u32))
                        .collect()
                })
                .unwrap_or_default(),
            chunk_ids: v["chunkIds"]
                .as_array()
                .map(|a| a.iter().filter_map(|c| c.as_i64()).collect())
                .unwrap_or_default(),
        });
    }
    Ok(out)
}

fn check_text(name: &str, summary: &str) -> Result<(String, String)> {
    let name = clean(name);
    let summary = summary.trim().to_string();
    if name.chars().count() < 2 {
        return Err(Error::Invalid("el concepto necesita un nombre".into()));
    }
    if name.chars().count() > NAME_MAX {
        return Err(Error::Invalid(format!(
            "el nombre puede tener hasta {NAME_MAX} letras"
        )));
    }
    if summary.chars().count() > SUMMARY_MAX {
        return Err(Error::Invalid(format!(
            "la definición puede tener hasta {SUMMARY_MAX} letras"
        )));
    }
    Ok((name, summary))
}

fn name_taken(
    conn: &Connection,
    document_id: i64,
    name: &str,
    except: Option<i64>,
) -> Result<bool> {
    let mut stmt = conn.prepare("SELECT id, name FROM concepts WHERE document_id = ?1")?;
    let k = key(name);
    let taken = stmt
        .query_map([document_id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })?
        .filter_map(|r| r.ok())
        .any(|(id, n)| Some(id) != except && key(&n) == k);
    Ok(taken)
}

/// Aprueba una propuesta, con el nombre y la definición que dejaste.
/// Devuelve el id del concepto nuevo.
pub fn approve(conn: &mut Connection, proposal_id: i64, name: &str, summary: &str) -> Result<i64> {
    let (name, summary) = check_text(name, summary)?;
    let row: Option<(i64, Option<i64>, String, String)> = conn
        .query_row(
            "SELECT document_id, section_id, payload, status FROM proposals
             WHERE id = ?1 AND kind = 'concept'",
            [proposal_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?;
    let (document_id, section_id, payload, status) =
        row.ok_or_else(|| Error::Invalid("esa propuesta ya no existe".into()))?;
    if status != "pending" {
        return Err(Error::Invalid("esa propuesta ya se revisó".into()));
    }
    if name_taken(conn, document_id, &name, None)? {
        return Err(Error::Invalid(format!(
            "ya tienes un concepto llamado «{name}» en este documento"
        )));
    }
    let v: Value = serde_json::from_str(&payload).unwrap_or(Value::Null);
    let chapter = v["chapter"].as_str().unwrap_or("").to_string();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO concepts (document_id, section_id, chapter, name, summary) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![document_id, section_id, chapter, name, summary],
    )?;
    let concept_id = tx.last_insert_rowid();
    for c in v["chunkIds"].as_array().into_iter().flatten() {
        if let Some(c) = c.as_i64() {
            tx.execute(
                "INSERT OR IGNORE INTO concept_sources (concept_id, chunk_id)
                 SELECT ?1, id FROM chunks WHERE id = ?2",
                params![concept_id, c],
            )?;
        }
    }
    tx.execute(
        "UPDATE proposals SET status = 'approved' WHERE id = ?1",
        [proposal_id],
    )?;
    tx.commit()?;
    Ok(concept_id)
}

pub fn reject(conn: &Connection, proposal_id: i64) -> Result<()> {
    conn.execute(
        "UPDATE proposals SET status = 'rejected' WHERE id = ?1 AND status = 'pending'",
        [proposal_id],
    )?;
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceRef {
    pub chunk_id: i64,
    pub page: Option<u32>,
    pub block_start: Option<i64>,
    pub block_end: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConceptView {
    pub id: i64,
    pub document_id: i64,
    pub chapter: String,
    pub name: String,
    pub summary: String,
    pub sources: Vec<SourceRef>,
}

/// Todos los conceptos aprobados, por documento y en el orden del texto.
pub fn list(conn: &Connection) -> Result<Vec<ConceptView>> {
    let mut stmt = conn.prepare(
        "SELECT c.id, c.document_id, c.chapter, c.name, c.summary,
                MIN(ch.ordinal) AS first
         FROM concepts c
         LEFT JOIN concept_sources cs ON cs.concept_id = c.id
         LEFT JOIN chunks ch ON ch.id = cs.chunk_id
         GROUP BY c.id
         ORDER BY c.document_id, first, c.id",
    )?;
    let mut out: Vec<ConceptView> = stmt
        .query_map([], |r| {
            Ok(ConceptView {
                id: r.get(0)?,
                document_id: r.get(1)?,
                chapter: r.get(2)?,
                name: r.get(3)?,
                summary: r.get(4)?,
                sources: Vec::new(),
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    let mut src = conn.prepare(
        "SELECT cs.concept_id, ch.id, ch.page_start, ch.block_start, ch.block_end
         FROM concept_sources cs JOIN chunks ch ON ch.id = cs.chunk_id
         ORDER BY ch.ordinal",
    )?;
    let mut by_concept: HashMap<i64, Vec<SourceRef>> = HashMap::new();
    for row in src.query_map([], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            SourceRef {
                chunk_id: r.get(1)?,
                page: r.get(2)?,
                block_start: r.get(3)?,
                block_end: r.get(4)?,
            },
        ))
    })? {
        let (id, s) = row?;
        by_concept.entry(id).or_default().push(s);
    }
    for c in &mut out {
        c.sources = by_concept.remove(&c.id).unwrap_or_default();
    }
    Ok(out)
}

pub fn update(conn: &Connection, concept_id: i64, name: &str, summary: &str) -> Result<()> {
    let (name, summary) = check_text(name, summary)?;
    let document_id: Option<i64> = conn
        .query_row(
            "SELECT document_id FROM concepts WHERE id = ?1",
            [concept_id],
            |r| r.get(0),
        )
        .optional()?;
    let document_id =
        document_id.ok_or_else(|| Error::Invalid("ese concepto ya no existe".into()))?;
    if name_taken(conn, document_id, &name, Some(concept_id))? {
        return Err(Error::Invalid(format!(
            "ya tienes un concepto llamado «{name}» en este documento"
        )));
    }
    conn.execute(
        "UPDATE concepts SET name = ?2, summary = ?3 WHERE id = ?1",
        params![concept_id, name, summary],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, concept_id: i64) -> Result<()> {
    conn.execute("DELETE FROM concepts WHERE id = ?1", [concept_id])?;
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartSummary {
    pub part: i64,
    pub title: String,
    pub summary: String,
    pub page_start: Option<u32>,
    pub page_end: Option<u32>,
}

pub fn summaries(conn: &Connection, document_id: i64) -> Result<Vec<PartSummary>> {
    let mut stmt = conn.prepare(
        "SELECT part, title, summary, page_start, page_end FROM part_summaries
         WHERE document_id = ?1 ORDER BY part",
    )?;
    let out = stmt
        .query_map([document_id], |r| {
            Ok(PartSummary {
                part: r.get(0)?,
                title: r.get(1)?,
                summary: r.get(2)?,
                page_start: r.get(3)?,
                page_end: r.get(4)?,
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    Ok(out)
}

// ------------------------------------------------------------------- trabajos

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub document_id: i64,
    pub status: String,
    pub next_part: i64,
    pub total_parts: i64,
    pub error: Option<String>,
}

/// Pone un documento en la cola. Si ya terminó, empieza de nuevo y solo
/// añade lo que no estaba; si quedó a medias o falló, sigue donde iba.
pub fn enqueue(conn: &Connection, document_id: i64) -> Result<()> {
    conn.execute(
        "INSERT INTO concept_jobs (document_id) VALUES (?1)
         ON CONFLICT (document_id) DO UPDATE SET
             status = 'queued', error = NULL, updated_at = datetime('now'),
             next_part = CASE WHEN concept_jobs.status = 'done' THEN 0 ELSE concept_jobs.next_part END",
        [document_id],
    )?;
    Ok(())
}

pub fn jobs(conn: &Connection) -> Result<Vec<Job>> {
    let mut stmt = conn.prepare(
        "SELECT document_id, status, next_part, total_parts, error FROM concept_jobs ORDER BY rowid",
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

/// El siguiente documento por trabajar, en el orden en que se pidió.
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
        "UPDATE concept_jobs SET status = ?2, next_part = ?3, total_parts = ?4, error = ?5,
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

    fn sample() -> Connection {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name) VALUES (1, 'h', 'pdf', 'Redes', 'h.pdf');
             INSERT INTO sections (id, document_id, ordinal, level, title, page_start) VALUES
                 (1, 1, 0, 1, 'Capítulo 1. Protocolos', 1),
                 (2, 1, 1, 2, 'TCP', 2),
                 (3, 1, 2, 1, 'Capítulo 2. Direcciones', 5);
             INSERT INTO chunks (id, document_id, section_id, ordinal, page_start, page_end, block_start, block_end, text) VALUES
                 (10, 1, NULL, 0, 1, 1, 0, 0, 'Portada del libro de redes.'),
                 (11, 1, 1, 1, 1, 1, 1, 2, 'Un protocolo es un conjunto de reglas para comunicarse.'),
                 (12, 1, 2, 2, 2, 2, 3, 4, 'TCP usa un saludo de tres pasos: SYN, SYN-ACK y ACK.'),
                 (13, 1, 3, 3, 5, 5, 5, 6, 'Una dirección IP identifica a un equipo en la red.');",
        )
        .unwrap();
        conn
    }

    #[test]
    fn parte_por_capitulos_de_nivel_alto() {
        let conn = sample();
        let p = parts(&conn, 1, 10_000).unwrap();
        let titles: Vec<&str> = p.iter().map(|p| p.title.as_str()).collect();
        assert_eq!(
            titles,
            [
                "Pág. 1",
                "Capítulo 1. Protocolos",
                "Capítulo 2. Direcciones"
            ]
        );
        // TCP es subtítulo del capítulo 1: va en la misma parte.
        assert_eq!(p[1].fragments.len(), 2);
        assert_eq!(p[1].fragments[1].n, 2);
        assert_eq!(p[1].section_id, Some(1));
    }

    #[test]
    fn un_capitulo_que_no_cabe_se_parte_por_paginas() {
        let conn = sample();
        let p = parts(&conn, 1, 60).unwrap();
        let titles: Vec<&str> = p.iter().map(|p| p.title.as_str()).collect();
        assert_eq!(
            titles,
            [
                "Pág. 1",
                "Capítulo 1. Protocolos (pág. 1)",
                "Capítulo 1. Protocolos (pág. 2)",
                "Capítulo 2. Direcciones"
            ]
        );
    }

    #[test]
    fn el_tope_baja_con_muchas_partes() {
        assert_eq!(cap_per_part(1), MAX_PER_PART);
        assert_eq!(cap_per_part(12), 4);
        assert_eq!(cap_per_part(200), MIN_PER_PART);
        assert!(budget_chars(8192) > budget_chars(4096));
    }

    #[test]
    fn valida_la_salida_y_descarta_lo_que_no_sirve() {
        let conn = sample();
        let part = &parts(&conn, 1, 10_000).unwrap()[1];
        let raw = r#"```json
        {"resumen":"Explica qué es un protocolo y cómo abre conexiones TCP.",
         "conceptos":[
           {"nombre":"Protocolo","definicion":"Conjunto de reglas que siguen dos equipos para comunicarse.","fragmentos":[1]},
           {"nombre":"protocolo","definicion":"Repetido con otra mayúscula, se descarta.","fragmentos":[1]},
           {"nombre":"Saludo TCP","definicion":"Tres mensajes SYN, SYN-ACK y ACK que abren la conexión.","fragmentos":[2, 9, 2]},
           {"nombre":"Inventado","definicion":"Cita un fragmento que no existe en la parte.","fragmentos":[7]},
           {"nombre":"Corto","definicion":"Muy corta","fragmentos":[1]}
         ]}
        ```"#;
        let out = validate(raw, part, 6).unwrap();
        assert_eq!(out.concepts.len(), 2);
        assert_eq!(out.concepts[1].chunk_ids, vec![12]);
        assert_eq!(out.concepts[1].pages, vec![2]);
        assert!(validate("no es json", part, 6).is_err());
        assert!(validate(r#"{"conceptos":[]}"#, part, 6).is_err());
        // Respeta el tope.
        assert_eq!(validate(raw, part, 1).unwrap().concepts.len(), 1);
    }

    #[test]
    fn el_esquema_limita_los_numeros_de_fragmento() {
        let conn = sample();
        let part = &parts(&conn, 1, 10_000).unwrap()[1];
        let s = schema(part, 4);
        assert_eq!(s["properties"]["conceptos"]["maxItems"], 4);
        assert_eq!(
            s["properties"]["conceptos"]["items"]["properties"]["fragmentos"]["items"]["maximum"],
            2
        );
        assert!(user_prompt("Redes", part).contains("[2] (pág. 2)"));
    }

    #[test]
    fn aprobar_crea_la_estrella_con_sus_fuentes() {
        let mut conn = sample();
        let part = parts(&conn, 1, 10_000).unwrap()[1].clone();
        let out = PartOutput {
            summary: "Protocolos y el saludo de TCP.".into(),
            concepts: vec![
                Proposed {
                    name: "Protocolo".into(),
                    summary: "Reglas para comunicarse.".into(),
                    chunk_ids: vec![11],
                    pages: vec![1],
                },
                Proposed {
                    name: "Saludo TCP".into(),
                    summary: "SYN, SYN-ACK y ACK.".into(),
                    chunk_ids: vec![12],
                    pages: vec![2],
                },
            ],
        };
        assert_eq!(save_part(&mut conn, 1, &part, &out).unwrap(), 2);
        // Lo mismo otra vez no se repite.
        assert_eq!(save_part(&mut conn, 1, &part, &out).unwrap(), 0);
        let pend = pending(&conn, Some(1)).unwrap();
        assert_eq!(pend.len(), 2);
        assert_eq!(pend[0].chapter, "Capítulo 1. Protocolos");

        let id = approve(&mut conn, pend[0].id, "Protocolo de red", "Reglas comunes.").unwrap();
        reject(&conn, pend[1].id).unwrap();
        assert!(pending(&conn, Some(1)).unwrap().is_empty());
        assert!(approve(&mut conn, pend[0].id, "Otro", "").is_err());

        let all = list(&conn).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].id, id);
        assert_eq!(all[0].name, "Protocolo de red");
        assert_eq!(all[0].sources[0].page, Some(1));
        assert_eq!(all[0].sources[0].block_start, Some(1));

        assert!(update(&conn, id, "x", "").is_err());
        update(&conn, id, "Protocolo", "Reglas que siguen dos equipos.").unwrap();
        assert_eq!(list(&conn).unwrap()[0].name, "Protocolo");
        assert_eq!(
            summaries(&conn, 1).unwrap()[0].title,
            "Capítulo 1. Protocolos"
        );

        // Borrar el documento borra sus conceptos.
        conn.execute("DELETE FROM documents WHERE id = 1", [])
            .unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }

    #[test]
    fn la_cola_sigue_donde_iba() {
        let conn = sample();
        enqueue(&conn, 1).unwrap();
        let j = next_job(&conn).unwrap().unwrap();
        assert_eq!((j.status.as_str(), j.next_part), ("queued", 0));
        mark_job(&conn, 1, "running", 2, 4, None).unwrap();
        enqueue(&conn, 1).unwrap();
        assert_eq!(next_job(&conn).unwrap().unwrap().next_part, 2);
        mark_job(&conn, 1, "done", 4, 4, None).unwrap();
        assert!(next_job(&conn).unwrap().is_none());
        enqueue(&conn, 1).unwrap();
        assert_eq!(next_job(&conn).unwrap().unwrap().next_part, 0);
    }
}
