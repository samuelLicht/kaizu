//! Vectores de los fragmentos para buscar por significado.
//!
//! Se comparan uno por uno en Rust (decisión 029): con los apuntes de una
//! persona son miles de fragmentos, no millones, y así no hace falta una
//! extensión de SQLite compilada aparte.

use rusqlite::{params, Connection};

use crate::Result;

/// Qwen3-Embedding pide una instrucción delante de la pregunta, no de los
/// documentos. Es la misma de la prueba 4.
pub fn query_text(question: &str) -> String {
    format!(
        "Instruct: Dada una pregunta de un estudiante, encuentra el fragmento de sus apuntes que la responde\nQuery: {}",
        question.trim()
    )
}

pub fn encode(v: &[f32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

pub fn decode(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect()
}

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let (mut ab, mut aa, mut bb) = (0f32, 0f32, 0f32);
    for (x, y) in a.iter().zip(b) {
        ab += x * y;
        aa += x * x;
        bb += y * y;
    }
    if aa == 0.0 || bb == 0.0 {
        0.0
    } else {
        ab / (aa.sqrt() * bb.sqrt())
    }
}

/// Un fragmento que todavía no tiene vector, con el texto que se le manda al
/// modelo: título del documento y de la sección delante, como en la prueba 4.
#[derive(Debug, Clone, PartialEq)]
pub struct Pending {
    pub chunk_id: i64,
    pub text: String,
}

/// Fragmentos sin vector de `model`, en orden de importación.
pub fn pending(conn: &Connection, model: &str, limit: u32) -> Result<Vec<Pending>> {
    let mut stmt = conn.prepare(
        "SELECT c.id, d.title, s.title, c.text
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         LEFT JOIN sections s ON s.id = c.section_id
         LEFT JOIN chunk_vectors v ON v.chunk_id = c.id AND v.model = ?1
         WHERE v.chunk_id IS NULL
         ORDER BY c.id
         LIMIT ?2",
    )?;
    let rows = stmt
        .query_map(params![model, limit], |r| {
            let title: String = r.get(1)?;
            let section: Option<String> = r.get(2)?;
            let text: String = r.get(3)?;
            let head = match section {
                Some(s) if !s.trim().is_empty() => format!("{title}. {s}"),
                _ => title,
            };
            Ok(Pending {
                chunk_id: r.get(0)?,
                text: format!("{head}\n{text}"),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Guarda vectores. Si el fragmento ya no existe (se borró el documento
/// mientras se calculaba), se salta sin error.
pub fn store(conn: &mut Connection, model: &str, items: &[(i64, Vec<f32>)]) -> Result<usize> {
    let tx = conn.transaction()?;
    let mut saved = 0;
    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO chunk_vectors (chunk_id, model, vector)
             SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM chunks WHERE id = ?1)",
        )?;
        for (id, v) in items {
            saved += stmt.execute(params![id, model, encode(v)])?;
        }
    }
    tx.commit()?;
    Ok(saved)
}

/// Cuántos fragmentos tienen vector de `model` y cuántos hay en total.
pub fn progress(conn: &Connection, model: &str) -> Result<(u64, u64)> {
    let total: i64 = conn.query_row("SELECT COUNT(*) FROM chunks", [], |r| r.get(0))?;
    let done: i64 = conn.query_row(
        "SELECT COUNT(*) FROM chunk_vectors WHERE model = ?1",
        [model],
        |r| r.get(0),
    )?;
    Ok((done.max(0) as u64, total.max(0) as u64))
}

/// Los `k` fragmentos más parecidos a `query`, del más al menos parecido.
pub fn nearest(
    conn: &Connection,
    model: &str,
    query: &[f32],
    document: Option<i64>,
    k: usize,
) -> Result<Vec<(i64, f32)>> {
    let mut stmt = conn.prepare(
        "SELECT v.chunk_id, v.vector FROM chunk_vectors v
         JOIN chunks c ON c.id = v.chunk_id
         WHERE v.model = ?1 AND (?2 IS NULL OR c.document_id = ?2)",
    )?;
    let mut scored = stmt
        .query_map(params![model, document], |r| {
            let id: i64 = r.get(0)?;
            let bytes: Vec<u8> = r.get(1)?;
            Ok((id, cosine(query, &decode(&bytes))))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    scored.sort_by(|a, b| b.1.total_cmp(&a.1));
    scored.truncate(k);
    Ok(scored)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn setup() -> Connection {
        let conn = open_in_memory().unwrap();
        conn.execute_batch(
            "INSERT INTO documents (id, hash, kind, title, file_name) VALUES
                 (1, 'a', 'pdf', 'Redes', 'a.pdf'),
                 (2, 'b', 'pdf', 'Cálculo', 'b.pdf');
             INSERT INTO sections (id, document_id, ordinal, title) VALUES (1, 1, 0, 'Modelo OSI');
             INSERT INTO chunks (id, document_id, section_id, ordinal, text) VALUES
                 (1, 1, 1, 0, 'siete capas'),
                 (2, 1, NULL, 1, 'enrutamiento'),
                 (3, 2, NULL, 0, 'integrales');",
        )
        .unwrap();
        conn
    }

    #[test]
    fn ida_y_vuelta_de_un_vector() {
        let v = vec![0.5, -1.25, 3.0];
        assert_eq!(decode(&encode(&v)), v);
    }

    #[test]
    fn el_texto_lleva_documento_y_seccion() {
        let conn = setup();
        let p = pending(&conn, "m", 10).unwrap();
        assert_eq!(p.len(), 3);
        assert_eq!(p[0].text, "Redes. Modelo OSI\nsiete capas");
        assert_eq!(p[1].text, "Redes\nenrutamiento");
    }

    #[test]
    fn guarda_avanza_y_busca_el_mas_parecido() {
        let mut conn = setup();
        store(
            &mut conn,
            "m",
            &[
                (1, vec![1.0, 0.0]),
                (2, vec![0.0, 1.0]),
                (3, vec![0.9, 0.1]),
                (99, vec![1.0, 0.0]),
            ],
        )
        .unwrap();
        assert_eq!(progress(&conn, "m").unwrap(), (3, 3));
        assert!(pending(&conn, "m", 10).unwrap().is_empty());
        assert_eq!(pending(&conn, "otro", 10).unwrap().len(), 3);

        let all = nearest(&conn, "m", &[1.0, 0.0], None, 2).unwrap();
        assert_eq!(all.iter().map(|x| x.0).collect::<Vec<_>>(), [1, 3]);
        let only_calc = nearest(&conn, "m", &[1.0, 0.0], Some(2), 5).unwrap();
        assert_eq!(only_calc.iter().map(|x| x.0).collect::<Vec<_>>(), [3]);
    }

    #[test]
    fn borrar_el_documento_borra_sus_vectores() {
        let mut conn = setup();
        store(&mut conn, "m", &[(1, vec![1.0]), (3, vec![1.0])]).unwrap();
        conn.execute("DELETE FROM documents WHERE id = 1", [])
            .unwrap();
        assert_eq!(progress(&conn, "m").unwrap(), (1, 1));
    }
}
