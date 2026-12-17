//! Lectura de documentos de Word (DOCX) sin Word ni LibreOffice: zip y XML.

use std::collections::HashMap;
use std::io::{Read, Seek};

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};

use crate::extract::{Block, BlockKind, Extracted, Section};
use crate::{Error, Result};

/// Tope por archivo interno: un DOCX que se infla a más de esto se rechaza (bomba zip).
const MAX_PART: u64 = 64 * 1024 * 1024;

struct Style {
    name: String,
    based_on: Option<String>,
    outline: Option<u8>,
}

/// Lee un DOCX y devuelve sus bloques en orden, con los títulos como secciones.
pub fn extract<R: Read + Seek>(reader: R) -> Result<Extracted> {
    let mut zip = zip::ZipArchive::new(reader)
        .map_err(|_| Error::Invalid("el archivo no es un documento de Word válido".into()))?;
    let styles = read_part(&mut zip, "word/styles.xml")?
        .map(|x| parse_styles(&x))
        .unwrap_or_default();
    let document = read_part(&mut zip, "word/document.xml")?
        .ok_or_else(|| Error::Invalid("al documento de Word le falta su contenido".into()))?;
    let blocks = parse_document(&document, &styles);
    let sections = blocks
        .iter()
        .enumerate()
        .filter(|(_, b)| b.kind == BlockKind::Heading)
        .map(|(i, b)| Section {
            title: b.text.clone(),
            level: b.level.unwrap_or(1),
            page: None,
            block: i,
        })
        .collect();
    Ok(Extracted {
        blocks,
        sections,
        page_count: None,
        empty_pages: 0,
    })
}

fn read_part<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, name: &str) -> Result<Option<String>> {
    let file = match zip.by_name(name) {
        Ok(f) => f,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(_) => return Err(Error::Invalid(format!("no se pudo abrir {name}"))),
    };
    let mut text = String::new();
    file.take(MAX_PART + 1)
        .read_to_string(&mut text)
        .map_err(|_| Error::Invalid(format!("{name} está dañado")))?;
    if text.len() as u64 > MAX_PART {
        return Err(Error::Invalid(format!(
            "{name} pasa de {} MB",
            MAX_PART / 1024 / 1024
        )));
    }
    Ok(Some(text))
}

fn attr(e: &BytesStart, key: &str) -> Option<String> {
    e.attributes()
        .flatten()
        .find(|a| a.key.as_ref() == key)
        .and_then(|a| {
            a.normalized_value(XmlVersion::Implicit1_0)
                .ok()
                .map(|v| v.into_owned())
        })
}

fn parse_styles(xml: &str) -> HashMap<String, Style> {
    let mut styles = HashMap::new();
    let mut reader = Reader::from_str(xml);
    let mut current: Option<(String, Style)> = None;
    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) | Ok(Event::Empty(e)) => match e.name().as_ref() {
                "w:style" => {
                    if attr(&e, "w:type").as_deref() == Some("paragraph") {
                        if let Some(id) = attr(&e, "w:styleId") {
                            current = Some((
                                id,
                                Style {
                                    name: String::new(),
                                    based_on: None,
                                    outline: None,
                                },
                            ));
                        }
                    }
                }
                "w:name" => {
                    if let Some((_, s)) = current.as_mut() {
                        s.name = attr(&e, "w:val").unwrap_or_default();
                    }
                }
                "w:basedOn" => {
                    if let Some((_, s)) = current.as_mut() {
                        s.based_on = attr(&e, "w:val");
                    }
                }
                "w:outlineLvl" => {
                    if let Some((_, s)) = current.as_mut() {
                        s.outline = attr(&e, "w:val").and_then(|v| v.parse().ok());
                    }
                }
                _ => {}
            },
            Ok(Event::End(e)) if e.name().as_ref() == "w:style" => {
                if let Some((id, s)) = current.take() {
                    styles.insert(id, s);
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    styles
}

/// Nivel de título de un estilo: su nivel de esquema, su nombre («heading 2»,
/// «Título 2») o el del estilo en que se basa. 0 es el título más grande.
fn heading_level(styles: &HashMap<String, Style>, id: &str) -> Option<u8> {
    let mut id = id.to_string();
    for _ in 0..10 {
        let style = styles.get(&id)?;
        if let Some(level) = style.outline.filter(|l| *l < 9) {
            return Some(level);
        }
        let lower = style.name.to_lowercase();
        for prefix in ["heading ", "título ", "titulo "] {
            if let Some(rest) = lower.strip_prefix(prefix) {
                if let Ok(n) = rest.trim().parse::<u8>() {
                    return Some(n.saturating_sub(1));
                }
            }
        }
        id = style.based_on.clone()?;
    }
    None
}

fn parse_document(xml: &str, styles: &HashMap<String, Style>) -> Vec<Block> {
    let mut blocks = Vec::new();
    let mut reader = Reader::from_str(xml);
    let mut table_depth = 0u32;
    let mut in_text = false;
    let mut text = String::new();
    let mut style: Option<String> = None;
    let mut outline: Option<u8> = None;
    let mut list = false;
    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => match e.name().as_ref() {
                "w:tbl" => table_depth += 1,
                "w:p" => {
                    text.clear();
                    style = None;
                    outline = None;
                    list = false;
                }
                "w:t" => in_text = true,
                "w:numPr" => list = true,
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                "w:pStyle" => style = attr(&e, "w:val"),
                "w:outlineLvl" => outline = attr(&e, "w:val").and_then(|v| v.parse().ok()),
                "w:tab" | "w:br" | "w:cr" => text.push(' '),
                "w:numId" => list = true,
                _ => {}
            },
            Ok(Event::Text(t)) if in_text => {
                text.push_str(&t.xml10_content());
            }
            Ok(Event::GeneralRef(r)) if in_text => {
                // Entidades como &amp; o &#8211; dentro de w:t.
                if let Ok(Some(c)) = r.resolve_char_ref() {
                    text.push(c);
                } else {
                    text.push_str(match r.xml10_content().as_ref() {
                        "amp" => "&",
                        "lt" => "<",
                        "gt" => ">",
                        "quot" => "\"",
                        "apos" => "'",
                        _ => "",
                    });
                }
            }
            Ok(Event::End(e)) => match e.name().as_ref() {
                "w:t" => in_text = false,
                "w:tbl" => table_depth = table_depth.saturating_sub(1),
                "w:p" => {
                    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
                    if clean.is_empty() {
                        continue;
                    }
                    let level = outline
                        .filter(|l| *l < 9)
                        .or_else(|| style.as_deref().and_then(|s| heading_level(styles, s)));
                    let style_is_list = style
                        .as_deref()
                        .is_some_and(|s| s.to_lowercase().contains("list"));
                    let (kind, level) = match (table_depth > 0, level) {
                        (true, _) => (BlockKind::Cell, None),
                        (false, Some(l)) => (BlockKind::Heading, Some(l + 1)),
                        _ if list || style_is_list => (BlockKind::List, None),
                        _ => (BlockKind::Paragraph, None),
                    };
                    blocks.push(Block {
                        kind,
                        level,
                        page: None,
                        text: clean,
                    });
                }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(e) => {
                log::warn!(
                    "XML dañado cerca de la posición {}: {e}",
                    reader.buffer_position()
                );
                break;
            }
            _ => {}
        }
    }
    blocks
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    /// Arma un DOCX mínimo en memoria con los párrafos dados: (estilo, texto).
    pub(crate) fn make_docx(paragraphs: &[(&str, &str)]) -> Vec<u8> {
        let styles = r#"<?xml version="1.0"?><w:styles xmlns:w="w">
            <w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style>
            <w:style w:type="paragraph" w:styleId="Ttulo2"><w:name w:val="Título 2"/></w:style>
            <w:style w:type="paragraph" w:styleId="Mio"><w:name w:val="Mi título"/><w:basedOn w:val="Ttulo2"/></w:style>
            <w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/></w:style>
        </w:styles>"#;
        let mut body = String::from(r#"<?xml version="1.0"?><w:document xmlns:w="w"><w:body>"#);
        for (style, text) in paragraphs {
            body.push_str("<w:p>");
            if !style.is_empty() {
                body.push_str(&format!(r#"<w:pPr><w:pStyle w:val="{style}"/></w:pPr>"#));
            }
            body.push_str(&format!("<w:r><w:t>{text}</w:t></w:r></w:p>"));
        }
        body.push_str("</w:body></w:document>");
        let mut out = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut out);
            let opts = zip::write::SimpleFileOptions::default();
            zip.start_file("word/styles.xml", opts).unwrap();
            zip.write_all(styles.as_bytes()).unwrap();
            zip.start_file("word/document.xml", opts).unwrap();
            zip.write_all(body.as_bytes()).unwrap();
            zip.finish().unwrap();
        }
        out.into_inner()
    }

    #[test]
    fn lee_titulos_parrafos_y_viñetas() {
        let bytes = make_docx(&[
            ("Ttulo1", "Cálculo integral"),
            ("", "La integral definida mide el área &amp; algo más."),
            ("Mio", "Sustitución"),
            ("ListParagraph", "Elegir u"),
            ("", "   "),
        ]);
        let ex = extract(Cursor::new(bytes)).unwrap();
        let kinds: Vec<_> = ex.blocks.iter().map(|b| (b.kind, b.level)).collect();
        assert_eq!(
            kinds,
            vec![
                (BlockKind::Heading, Some(1)),
                (BlockKind::Paragraph, None),
                (BlockKind::Heading, Some(2)),
                (BlockKind::List, None),
            ]
        );
        assert_eq!(
            ex.blocks[1].text,
            "La integral definida mide el área & algo más."
        );
        assert_eq!(ex.sections.len(), 2);
        assert_eq!(ex.sections[1].title, "Sustitución");
        assert_eq!(ex.sections[1].block, 2);
    }

    #[test]
    fn rechaza_un_archivo_que_no_es_docx() {
        let err = extract(Cursor::new(b"hola".to_vec())).unwrap_err();
        assert!(err.to_string().contains("Word"));
    }
}
