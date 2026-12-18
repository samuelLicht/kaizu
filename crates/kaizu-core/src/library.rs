//! La biblioteca: guardar documentos importados, listarlos, leerlos y borrarlos.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::chunk::chunk;
use crate::extract::{BlockKind, Extracted};
use crate::Result;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Pdf,
    Docx,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Pdf => "pdf",
            Kind::Docx => "docx",
        }
    }

    /// Tipo según la extensión del archivo.
    pub fn from_path(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "pdf" => Some(Kind::Pdf),
            "docx" => Some(Kind::Docx),
            _ => None,
        }
    }
}

/// Huella SHA-256 del archivo, en hexadecimal. Sirve para no importar dos veces lo mismo.
pub fn hash_file(path: &Path) -> Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}

/// Título legible a partir del nombre del archivo: «apuntes_calculo-2» → «Apuntes calculo 2».
pub fn title_from_file_name(name: &str) -> String {
    let stem = Path::new(name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(name);
    let clean = stem
        .replace(['_', '-', '.'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let mut chars = clean.chars();
    match chars.next() {
        None => "Documento sin nombre".into(),
        Some(first) => first.to_uppercase().chain(chars).collect(),
    }
}

/// Usa el título que trae el PDF solo si parece un título de verdad.
pub fn pick_title(metadata: Option<&str>, file_name: &str) -> String {
    let meta = metadata
        .map(|t| t.split_whitespace().collect::<Vec<_>>().join(" "))
        .unwrap_or_default();
    let lower = meta.to_lowercase();
    let junk = meta.chars().count() < 3
        || meta.chars().count() > 200
        || lower.starts_with("microsoft word")
        || lower.starts_with("untitled")
        || lower.starts_with("sin título")
        || lower.ends_with(".doc")
        || lower.ends_with(".docx")
        || lower.ends_with(".pdf");
    if junk {
        title_from_file_name(file_name)
    } else {
        meta
    }
}

pub struct NewDocument<'a> {
    pub hash: &'a str,
    pub kind: Kind,
    pub title: &'a str,
    /// Nombre de la copia dentro de la carpeta de Kaizu.
    pub file_name: &'a str,
    /// Nombre que tenía el archivo en el equipo de la persona.
    pub original_name: &'a str,
    pub size_bytes: u64,
}

/// Documento ya importado con ese contenido, si lo hay.
pub fn find_by_hash(conn: &Connection, hash: &str) -> Result<Option<i64>> {
    Ok(conn
        .query_row("SELECT id FROM documents WHERE hash = ?1", [hash], |r| {
            r.get(0)
        })
        .optional()?)
}

/// Guarda el documento con sus bloques, secciones y fragmentos, todo o nada.
pub fn insert(conn: &mut Connection, doc: &NewDocument, ex: &Extracted) -> Result<i64> {
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO documents (hash, kind, title, file_name, original_name, size_bytes, page_count, empty_pages)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            doc.hash,
            doc.kind.as_str(),
            doc.title,
            doc.file_name,
            doc.original_name,
            doc.size_bytes as i64,
            ex.page_count,
            ex.empty_pages,
        ],
    )?;
    let id = tx.last_insert_rowid();
    {
        let mut block_stmt = tx.prepare(
            "INSERT INTO blocks (document_id, ordinal, kind, level, page, text) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for (i, b) in ex.blocks.iter().enumerate() {
            block_stmt.execute(params![
                id,
                i as i64,
                b.kind.as_str(),
                b.level,
                b.page,
                b.text
            ])?;
        }
        let mut section_ids = Vec::with_capacity(ex.sections.len());
        let mut section_stmt = tx.prepare(
            "INSERT INTO sections (document_id, ordinal, level, title, page_start, block_start)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for (i, s) in ex.sections.iter().enumerate() {
            section_stmt.execute(params![
                id,
                i as i64,
                s.level,
                s.title,
                s.page,
                s.block as i64
            ])?;
            section_ids.push(tx.last_insert_rowid());
        }
        let mut chunk_stmt = tx.prepare(
            "INSERT INTO chunks (document_id, section_id, ordinal, page_start, page_end, block_start, block_end, text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        )?;
        for (i, c) in chunk(ex).iter().enumerate() {
            chunk_stmt.execute(params![
                id,
                c.section.map(|s| section_ids[s]),
                i as i64,
                c.page_start,
                c.page_end,
                c.block_start as i64,
                c.block_end as i64,
                c.text,
            ])?;
        }
    }
    tx.commit()?;
    Ok(id)
}

/// Un documento de la biblioteca, como lo muestra la interfaz.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSummary {
    pub id: i64,
    pub kind: Kind,
    pub title: String,
    pub original_name: String,
    pub page_count: Option<u32>,
    pub empty_pages: u32,
    pub size_bytes: u64,
    pub imported_at: String,
    pub word_count: u64,
    /// Títulos de primer nivel, para las lunas del planeta.
    pub top_sections: Vec<String>,
}

pub fn list(conn: &Connection) -> Result<Vec<DocumentSummary>> {
    let mut stmt = conn.prepare(
        "SELECT d.id, d.kind, d.title, d.original_name, d.page_count, d.empty_pages, d.size_bytes, d.imported_at,
                COALESCE((SELECT SUM(LENGTH(text) - LENGTH(REPLACE(text, ' ', '')) + 1) FROM blocks b WHERE b.document_id = d.id), 0)
         FROM documents d ORDER BY d.imported_at, d.id",
    )?;
    let mut docs = stmt
        .query_map([], |r| {
            let kind: String = r.get(1)?;
            Ok(DocumentSummary {
                id: r.get(0)?,
                kind: if kind == "pdf" { Kind::Pdf } else { Kind::Docx },
                title: r.get(2)?,
                original_name: r.get(3)?,
                page_count: r.get(4)?,
                empty_pages: r.get(5)?,
                size_bytes: r.get::<_, i64>(6)? as u64,
                imported_at: r.get(7)?,
                word_count: r.get::<_, i64>(8)? as u64,
                top_sections: Vec::new(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut top = conn.prepare(
        "SELECT title FROM sections WHERE document_id = ?1
         AND level = (SELECT MIN(level) FROM sections WHERE document_id = ?1)
         ORDER BY ordinal LIMIT 12",
    )?;
    for d in &mut docs {
        d.top_sections = top
            .query_map([d.id], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
    }
    Ok(docs)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredBlock {
    pub kind: BlockKind,
    pub level: Option<u8>,
    pub page: Option<u32>,
    pub text: String,
}

pub fn blocks(conn: &Connection, document_id: i64) -> Result<Vec<StoredBlock>> {
    let mut stmt = conn.prepare(
        "SELECT kind, level, page, text FROM blocks WHERE document_id = ?1 ORDER BY ordinal",
    )?;
    let rows = stmt
        .query_map([document_id], |r| {
            let kind: String = r.get(0)?;
            Ok(StoredBlock {
                kind: BlockKind::parse(&kind).unwrap_or(BlockKind::Paragraph),
                level: r.get(1)?,
                page: r.get(2)?,
                text: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSection {
    pub title: String,
    pub level: u8,
    pub page: Option<u32>,
    pub block: Option<i64>,
}

pub fn sections(conn: &Connection, document_id: i64) -> Result<Vec<StoredSection>> {
    let mut stmt = conn.prepare(
        "SELECT title, level, page_start, block_start FROM sections WHERE document_id = ?1 ORDER BY ordinal",
    )?;
    let rows = stmt
        .query_map([document_id], |r| {
            Ok(StoredSection {
                title: r.get(0)?,
                level: r.get(1)?,
                page: r.get(2)?,
                block: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Nombre de la copia guardada y tipo del documento.
pub fn stored_file(conn: &Connection, document_id: i64) -> Result<Option<(String, Kind)>> {
    Ok(conn
        .query_row(
            "SELECT file_name, kind FROM documents WHERE id = ?1",
            [document_id],
            |r| {
                let kind: String = r.get(1)?;
                Ok((
                    r.get(0)?,
                    if kind == "pdf" { Kind::Pdf } else { Kind::Docx },
                ))
            },
        )
        .optional()?)
}

/// Borra el documento de la biblioteca y devuelve el nombre de su copia para borrarla.
pub fn delete(conn: &Connection, document_id: i64) -> Result<Option<String>> {
    let file = stored_file(conn, document_id)?.map(|(f, _)| f);
    conn.execute("DELETE FROM documents WHERE id = ?1", [document_id])?;
    Ok(file)
}

pub fn rename(conn: &Connection, document_id: i64, title: &str) -> Result<bool> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() || title.chars().count() > 200 {
        return Ok(false);
    }
    Ok(conn.execute(
        "UPDATE documents SET title = ?1 WHERE id = ?2",
        params![title, document_id],
    )? == 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::extract::{Block, Section};

    fn sample() -> Extracted {
        Extracted {
            blocks: vec![
                Block {
                    kind: BlockKind::Heading,
                    level: Some(1),
                    page: None,
                    text: "Modelo relacional".into(),
                },
                Block::paragraph("Una relación es una tabla con filas y columnas.", None),
                Block {
                    kind: BlockKind::Heading,
                    level: Some(1),
                    page: None,
                    text: "Normalización".into(),
                },
                Block::paragraph("La tercera forma normal evita datos repetidos.", None),
            ],
            sections: vec![
                Section {
                    title: "Modelo relacional".into(),
                    level: 1,
                    page: None,
                    block: 0,
                },
                Section {
                    title: "Normalización".into(),
                    level: 1,
                    page: None,
                    block: 2,
                },
            ],
            page_count: None,
            empty_pages: 0,
        }
    }

    fn new_doc(hash: &str) -> NewDocument<'_> {
        NewDocument {
            hash,
            kind: Kind::Docx,
            title: "Bases de datos",
            file_name: "abc.docx",
            original_name: "bases.docx",
            size_bytes: 1234,
        }
    }

    #[test]
    fn guarda_lista_y_borra_un_documento() {
        let mut conn = open_in_memory().unwrap();
        let id = insert(&mut conn, &new_doc("abc"), &sample()).unwrap();
        assert_eq!(find_by_hash(&conn, "abc").unwrap(), Some(id));

        let docs = list(&conn).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].title, "Bases de datos");
        assert_eq!(
            docs[0].top_sections,
            vec!["Modelo relacional", "Normalización"]
        );
        assert!(docs[0].word_count >= 16);

        assert_eq!(blocks(&conn, id).unwrap().len(), 4);
        assert_eq!(sections(&conn, id).unwrap()[1].block, Some(2));

        assert_eq!(delete(&conn, id).unwrap().as_deref(), Some("abc.docx"));
        assert!(list(&conn).unwrap().is_empty());
        let n: i64 = conn
            .query_row("SELECT COUNT(*) FROM blocks", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn el_mismo_contenido_no_se_guarda_dos_veces() {
        let mut conn = open_in_memory().unwrap();
        insert(&mut conn, &new_doc("abc"), &sample()).unwrap();
        assert!(insert(&mut conn, &new_doc("abc"), &sample()).is_err());
        assert_eq!(list(&conn).unwrap().len(), 1);
    }

    #[test]
    fn titulos_legibles() {
        assert_eq!(
            title_from_file_name("apuntes_calculo-2.pdf"),
            "Apuntes calculo 2"
        );
        assert_eq!(title_from_file_name("álgebra.docx"), "Álgebra");
        assert_eq!(title_from_file_name("___.pdf"), "Documento sin nombre");
        assert_eq!(
            pick_title(Some("Microsoft Word - tarea.doc"), "tarea.pdf"),
            "Tarea"
        );
        assert_eq!(pick_title(Some("  1984  "), "x.pdf"), "1984");
        assert_eq!(pick_title(None, "redes.docx"), "Redes");
    }

    #[test]
    fn huella_del_archivo() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.txt");
        std::fs::write(&path, b"abc").unwrap();
        assert_eq!(
            hash_file(&path).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
