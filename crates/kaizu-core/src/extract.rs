//! Lo que sale de leer un documento: bloques de texto en orden y sus secciones.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum BlockKind {
    Heading,
    Paragraph,
    List,
    Cell,
}

impl BlockKind {
    pub fn as_str(self) -> &'static str {
        match self {
            BlockKind::Heading => "heading",
            BlockKind::Paragraph => "paragraph",
            BlockKind::List => "list",
            BlockKind::Cell => "cell",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "heading" => BlockKind::Heading,
            "paragraph" => BlockKind::Paragraph,
            "list" => BlockKind::List,
            "cell" => BlockKind::Cell,
            _ => return None,
        })
    }
}

/// Un trozo del documento tal como se lee: un título, un párrafo, una viñeta o una celda.
#[derive(Debug, Clone, PartialEq)]
pub struct Block {
    pub kind: BlockKind,
    /// Nivel del título, de 1 (el más grande) a 9.
    pub level: Option<u8>,
    /// Página, contando desde 1. Los DOCX no tienen páginas.
    pub page: Option<u32>,
    pub text: String,
}

impl Block {
    pub fn paragraph(text: impl Into<String>, page: Option<u32>) -> Self {
        Block {
            kind: BlockKind::Paragraph,
            level: None,
            page,
            text: text.into(),
        }
    }
}

/// Una sección del índice del documento.
#[derive(Debug, Clone, PartialEq)]
pub struct Section {
    pub title: String,
    pub level: u8,
    pub page: Option<u32>,
    /// Primer bloque de la sección.
    pub block: usize,
}

#[derive(Debug, Clone, Default)]
pub struct Extracted {
    pub blocks: Vec<Block>,
    pub sections: Vec<Section>,
    pub page_count: Option<u32>,
    /// Páginas sin texto: escaneadas o solo imagen.
    pub empty_pages: u32,
}

impl Extracted {
    /// Índice de la sección a la que pertenece cada bloque.
    pub fn section_of_blocks(&self) -> Vec<Option<usize>> {
        let mut out = Vec::with_capacity(self.blocks.len());
        let mut current = None;
        let mut next = 0;
        for i in 0..self.blocks.len() {
            while next < self.sections.len() && self.sections[next].block <= i {
                current = Some(next);
                next += 1;
            }
            out.push(current);
        }
        out
    }

    pub fn word_count(&self) -> usize {
        self.blocks
            .iter()
            .map(|b| b.text.split_whitespace().count())
            .sum()
    }
}
