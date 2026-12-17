//! Búsqueda por palabras en los documentos (FTS5, orden BM25).

use rusqlite::{params, Connection};
use serde::Serialize;

use crate::Result;

/// Marcas que rodean las palabras encontradas dentro del extracto. Son caracteres
/// de uso privado: no aparecen en un texto normal y la interfaz los vuelve resaltado.
pub const MARK_START: char = '\u{E000}';
pub const MARK_END: char = '\u{E001}';

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub document_id: i64,
    pub document_title: String,
    pub page: Option<u32>,
    pub block: Option<i64>,
    pub section: Option<String>,
    pub snippet: String,
}

/// Convierte lo que escribe la persona en una consulta segura de FTS5: cada palabra
/// entre comillas y como prefijo, todas obligatorias. Nada de la sintaxis de FTS5
/// (OR, NEAR, comillas, asteriscos) llega sin escapar.
pub fn fts_query(input: &str) -> Option<String> {
    let terms: Vec<String> = input
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .take(12)
        .map(|t| format!("\"{t}\"*"))
        .collect();
    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" "))
    }
}

/// Busca `input` en todos los documentos o en uno solo.
pub fn search(
    conn: &Connection,
    input: &str,
    document: Option<i64>,
    limit: u32,
) -> Result<Vec<Hit>> {
    let Some(query) = fts_query(input) else {
        return Ok(Vec::new());
    };
    let mut stmt = conn.prepare(
        "SELECT c.document_id, d.title, c.page_start, c.block_start, s.title,
                snippet(chunks_fts, 0, char(57344), char(57345), '…', 16)
         FROM chunks_fts
         JOIN chunks c ON c.id = chunks_fts.rowid
         JOIN documents d ON d.id = c.document_id
         LEFT JOIN sections s ON s.id = c.section_id
         WHERE chunks_fts MATCH ?1 AND (?2 IS NULL OR c.document_id = ?2)
         ORDER BY bm25(chunks_fts)
         LIMIT ?3",
    )?;
    let hits = stmt
        .query_map(params![query, document, limit.clamp(1, 200)], |r| {
            let snippet: String = r.get(5)?;
            Ok(Hit {
                document_id: r.get(0)?,
                document_title: r.get(1)?,
                page: r.get(2)?,
                block: r.get(3)?,
                section: r.get(4)?,
                snippet: snippet.replace('\n', " "),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(hits)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::extract::{Block, Extracted};
    use crate::library::{insert, Kind, NewDocument};

    fn setup() -> Connection {
        let mut conn = open_in_memory().unwrap();
        for (hash, title, text, page) in [
            (
                "a",
                "Cálculo",
                "La integral definida mide el área bajo la curva.",
                12,
            ),
            (
                "b",
                "Bases de datos",
                "La tercera forma normal evita datos repetidos.",
                87,
            ),
        ] {
            let ex = Extracted {
                blocks: vec![Block::paragraph(text, Some(page))],
                page_count: Some(100),
                ..Default::default()
            };
            insert(
                &mut conn,
                &NewDocument {
                    hash,
                    kind: Kind::Pdf,
                    title,
                    file_name: "x.pdf",
                    original_name: "x.pdf",
                    size_bytes: 1,
                },
                &ex,
            )
            .unwrap();
        }
        conn
    }

    #[test]
    fn encuentra_sin_tildes_y_por_prefijo() {
        let conn = setup();
        let hits = search(&conn, "AREA integ", None, 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].document_title, "Cálculo");
        assert_eq!(hits[0].page, Some(12));
        assert!(hits[0].snippet.contains(MARK_START));
    }

    #[test]
    fn filtra_por_documento() {
        let conn = setup();
        assert_eq!(search(&conn, "la", None, 10).unwrap().len(), 2);
        let only = search(&conn, "la", Some(2), 10).unwrap();
        assert_eq!(only.len(), 1);
        assert_eq!(only[0].page, Some(87));
    }

    #[test]
    fn la_sintaxis_de_fts_no_rompe_la_busqueda() {
        let conn = setup();
        for raw in ["\"", "forma OR", "NEAR(", "a*b", "-normal", "", "   ", "()"] {
            assert!(search(&conn, raw, None, 10).is_ok(), "{raw}");
        }
        assert_eq!(
            fts_query("hola, mundo!").as_deref(),
            Some("\"hola\"* \"mundo\"*")
        );
        assert_eq!(fts_query("¿?"), None);
    }
}
