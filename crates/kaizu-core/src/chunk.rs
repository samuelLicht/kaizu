//! Parte el documento en fragmentos de unas 200 palabras para la búsqueda.
//! Un fragmento no cruza de una sección a otra y recuerda sus páginas y bloques.

use crate::extract::{BlockKind, Extracted};

/// Tamaño buscado y tamaño máximo de un fragmento, en caracteres.
const TARGET: usize = 1_000;
const MAX: usize = 1_800;

#[derive(Debug, Clone, PartialEq)]
pub struct Chunk {
    pub section: Option<usize>,
    pub page_start: Option<u32>,
    pub page_end: Option<u32>,
    pub block_start: usize,
    pub block_end: usize,
    pub text: String,
}

pub fn chunk(ex: &Extracted) -> Vec<Chunk> {
    let sections = ex.section_of_blocks();
    let mut out: Vec<Chunk> = Vec::new();
    let mut current: Option<Chunk> = None;

    for (i, block) in ex.blocks.iter().enumerate() {
        let section = sections[i];
        let starts_new = match &current {
            None => true,
            Some(c) => {
                let grown = c.text.len() + block.text.len() + 1;
                let full = c.text.len() >= TARGET / 2 && grown > TARGET;
                c.section != section || block.kind == BlockKind::Heading || full || grown > MAX
            }
        };
        if starts_new {
            if let Some(c) = current.take() {
                out.push(c);
            }
        }
        for piece in split_long(&block.text) {
            match current.as_mut() {
                Some(c) if c.text.len() + piece.len() < MAX => {
                    c.text.push('\n');
                    c.text.push_str(piece);
                    c.block_end = i;
                    c.page_end = block.page.or(c.page_end);
                    if c.page_start.is_none() {
                        c.page_start = block.page;
                    }
                }
                _ => {
                    if let Some(c) = current.take() {
                        out.push(c);
                    }
                    current = Some(Chunk {
                        section,
                        page_start: block.page,
                        page_end: block.page,
                        block_start: i,
                        block_end: i,
                        text: piece.to_string(),
                    });
                }
            }
        }
    }
    if let Some(c) = current {
        out.push(c);
    }
    out
}

/// Parte un bloque muy largo en trozos de hasta `TARGET` caracteres, por oraciones
/// o, si no hay, por palabras.
fn split_long(text: &str) -> Vec<&str> {
    if text.len() <= MAX {
        return vec![text];
    }
    let mut out = Vec::new();
    let mut rest = text;
    while rest.len() > TARGET {
        let mut limit = TARGET;
        while !rest.is_char_boundary(limit) {
            limit -= 1;
        }
        let window = &rest[..limit];
        let cut = window
            .rfind(". ")
            .filter(|i| *i > TARGET / 2)
            .map(|i| i + 1)
            .or_else(|| window.rfind(' ').filter(|i| *i > 0))
            .unwrap_or(limit);
        out.push(rest[..cut].trim());
        rest = rest[cut..].trim_start();
    }
    let rest = rest.trim_end();
    if !rest.is_empty() {
        out.push(rest);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::extract::{Block, Section};

    fn para(text: &str, page: u32) -> Block {
        Block::paragraph(text, Some(page))
    }

    #[test]
    fn junta_parrafos_cortos_y_respeta_secciones() {
        let ex = Extracted {
            blocks: vec![
                para("Uno.", 1),
                para("Dos.", 1),
                para("Tres.", 2),
                para("Cuatro.", 3),
            ],
            sections: vec![
                Section {
                    title: "A".into(),
                    level: 1,
                    page: Some(1),
                    block: 0,
                },
                Section {
                    title: "B".into(),
                    level: 1,
                    page: Some(3),
                    block: 3,
                },
            ],
            ..Default::default()
        };
        let chunks = chunk(&ex);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].text, "Uno.\nDos.\nTres.");
        assert_eq!(
            (chunks[0].page_start, chunks[0].page_end),
            (Some(1), Some(2))
        );
        assert_eq!((chunks[0].block_start, chunks[0].block_end), (0, 2));
        assert_eq!(chunks[1].section, Some(1));
        assert_eq!(chunks[1].block_start, 3);
    }

    #[test]
    fn parte_un_parrafo_enorme_sin_cortar_palabras() {
        let sentence = "La tercera forma normal evita repetir datos en varias tablas. ";
        let long = sentence.repeat(80);
        let ex = Extracted {
            blocks: vec![para(&long, 5)],
            ..Default::default()
        };
        let chunks = chunk(&ex);
        assert!(chunks.len() >= 3);
        for c in &chunks {
            assert!(c.text.len() <= MAX, "{}", c.text.len());
            assert!(c.text.ends_with('.'), "{}", c.text);
            assert_eq!(c.page_start, Some(5));
        }
        let words: usize = chunks
            .iter()
            .map(|c| c.text.split_whitespace().count())
            .sum();
        assert_eq!(words, long.split_whitespace().count());
    }

    #[test]
    fn un_titulo_empieza_fragmento() {
        let ex = Extracted {
            blocks: vec![
                para("Antes.", 1),
                Block {
                    kind: BlockKind::Heading,
                    level: Some(1),
                    page: None,
                    text: "Título".into(),
                },
                para("Después.", 1),
            ],
            ..Default::default()
        };
        let chunks = chunk(&ex);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[1].text, "Título\nDespués.");
    }
}
