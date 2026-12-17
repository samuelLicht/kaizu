//! Prueba 3, parte DOCX: títulos y texto con zip y quick-xml, sin Word ni LibreOffice.
//!
//!   cargo run --release                         compara los libros de muestra con lo esperado
//!   cargo run --release -- "C:\ruta\apuntes.docx"  muestra los títulos y el tamaño de un documento tuyo

use quick_xml::events::Event;
use quick_xml::Reader;
use quick_xml::XmlVersion;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Instant;

/// Tope por archivo interno: un DOCX que se infla a más de esto se rechaza (bomba zip).
const MAX_PART: u64 = 64 * 1024 * 1024;

#[derive(Debug)]
enum Block {
    Heading(u8, String),
    Paragraph(String),
    ListItem(String),
    Cell(String),
}

impl Block {
    fn text(&self) -> &str {
        match self {
            Block::Heading(_, t) | Block::Paragraph(t) | Block::ListItem(t) | Block::Cell(t) => t,
        }
    }
}

struct Style {
    name: String,
    based_on: Option<String>,
    outline: Option<u8>,
}

fn read_part(zip: &mut zip::ZipArchive<std::fs::File>, name: &str) -> Result<Option<String>, String> {
    let file = match zip.by_name(name) {
        Ok(f) => f,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(e) => return Err(format!("no se pudo abrir {name}: {e}")),
    };
    let mut text = String::new();
    file.take(MAX_PART + 1)
        .read_to_string(&mut text)
        .map_err(|e| format!("{name} no es texto válido: {e}"))?;
    if text.len() as u64 > MAX_PART {
        return Err(format!("{name} pasa de {} MB", MAX_PART / 1024 / 1024));
    }
    Ok(Some(text))
}

fn attr(e: &quick_xml::events::BytesStart, key: &str) -> Option<String> {
    e.attributes()
        .flatten()
        .find(|a| a.key.as_ref() == key)
        .and_then(|a| a.normalized_value(XmlVersion::Implicit1_0).ok().map(|v| v.into_owned()))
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
                            current = Some((id, Style { name: String::new(), based_on: None, outline: None }));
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

/// Nivel de título de un estilo: su nivel de esquema, su nombre («heading 2», «Título 2»)
/// o el del estilo en que se basa. 0 es el título más grande.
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
                    let style_is_list = style.as_deref().is_some_and(|s| s.to_lowercase().contains("list"));
                    blocks.push(match (table_depth > 0, level) {
                        (true, _) => Block::Cell(clean),
                        (false, Some(l)) => Block::Heading(l + 1, clean),
                        _ if list || style_is_list => Block::ListItem(clean),
                        _ => Block::Paragraph(clean),
                    });
                }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(e) => {
                eprintln!("XML dañado cerca de la posición {}: {e}", reader.buffer_position());
                break;
            }
            _ => {}
        }
    }
    blocks
}

fn extract(path: &Path) -> Result<(Vec<Block>, f64), String> {
    let start = Instant::now();
    let file = std::fs::File::open(path).map_err(|e| format!("no se pudo abrir {}: {e}", path.display()))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("no es un DOCX válido: {e}"))?;
    let styles = read_part(&mut zip, "word/styles.xml")?.map(|x| parse_styles(&x)).unwrap_or_default();
    let document = read_part(&mut zip, "word/document.xml")?.ok_or("falta word/document.xml")?;
    let blocks = parse_document(&document, &styles);
    Ok((blocks, start.elapsed().as_secs_f64() * 1000.0))
}

fn muestras() -> Result<(), String> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("muestras");
    let truth: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(dir.join("esperado.json")).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    let mut lines = Vec::new();
    let mut ok_books = 0;
    let books = truth.as_object().ok_or("esperado.json no es un objeto")?;
    for (name, book) in books {
        let (blocks, ms) = extract(&dir.join(format!("{name}.docx")))?;
        let headings: Vec<(u64, String)> = blocks
            .iter()
            .filter_map(|b| match b {
                Block::Heading(l, t) => Some((*l as u64, t.clone())),
                _ => None,
            })
            .collect();
        let want: Vec<(u64, String)> = book["headings"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|h| Some((h[0].as_u64()?, h[1].as_str()?.to_string())))
            .collect();
        let all: String = blocks.iter().map(Block::text).collect::<Vec<_>>().join("\n");
        let mut cursor = 0;
        let mut missing = Vec::new();
        for piece in book["pages"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|p| p["expected"].as_array().cloned().unwrap_or_default())
            .filter_map(|v| v.as_str().map(str::to_string))
        {
            match all[cursor..].find(&piece) {
                Some(at) => cursor += at + piece.len(),
                None => missing.push(piece),
            }
        }
        let lists = blocks.iter().filter(|b| matches!(b, Block::ListItem(_))).count();
        let cells = blocks.iter().filter(|b| matches!(b, Block::Cell(_))).count();
        let good = headings == want && missing.is_empty();
        if good {
            ok_books += 1;
        }
        lines.push(format!(
            "{} {name}.docx en {ms:.1} ms: {} de {} títulos con su nivel, {} trozos de texto en orden, {lists} viñetas, {cells} celdas",
            if good { "✓" } else { "✗" },
            headings.iter().filter(|h| want.contains(h)).count(),
            want.len(),
            if missing.is_empty() { "todos los".to_string() } else { format!("faltan {}", missing.len()) },
        ));
        if headings != want {
            lines.push(format!("    salió: {headings:?}"));
        }
        for m in missing.iter().take(3) {
            lines.push(format!("    falta: «{}»", m.chars().take(70).collect::<String>()));
        }
    }
    lines.insert(0, format!("Prueba 3, DOCX: {ok_books} de {} documentos correctos", books.len()));
    let text = lines.join("\n");
    println!("{text}");
    std::fs::write(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resultados-muestras.txt"), text + "\n")
        .map_err(|e| e.to_string())
}

fn libro(path: &Path) -> Result<(), String> {
    let (blocks, ms) = extract(path)?;
    let words: usize = blocks.iter().map(|b| b.text().split_whitespace().count()).sum();
    println!("{}: {} bloques, {words} palabras, en {ms:.1} ms", path.display(), blocks.len());
    println!("Títulos que encontró (revisa que coincidan con el documento):");
    for b in &blocks {
        if let Block::Heading(level, text) = b {
            println!("{}{text}", "  ".repeat(*level as usize));
        }
    }
    Ok(())
}

fn main() {
    let result = match std::env::args().nth(1) {
        Some(p) => libro(Path::new(&p)),
        None => muestras(),
    };
    if let Err(e) = result {
        eprintln!("Error: {e}");
        std::process::exit(1);
    }
}
