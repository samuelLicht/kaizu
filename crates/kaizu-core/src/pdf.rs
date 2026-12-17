//! Arma el texto de un PDF a partir de las líneas que saca PDF.js en la interfaz:
//! quita encabezados y pies, separa párrafos y une palabras partidas con guion.

use std::collections::{HashMap, HashSet};

use serde::Deserialize;

use crate::extract::{Block, BlockKind, Extracted, Section};
use crate::{Error, Result};

/// Una línea de texto de una página. Las medidas van en puntos, con `y` contada
/// desde arriba de la página hasta la base de la línea.
#[derive(Debug, Clone, Deserialize)]
pub struct Line {
    pub text: String,
    #[serde(default)]
    pub x: f32,
    #[serde(default)]
    pub y: f32,
    #[serde(default)]
    pub w: f32,
    #[serde(default)]
    pub h: f32,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Page {
    pub lines: Vec<Line>,
}

/// Una entrada del índice del PDF (los marcadores).
#[derive(Debug, Clone, Deserialize)]
pub struct OutlineItem {
    pub title: String,
    pub level: u8,
    /// Página, contando desde 1.
    pub page: u32,
}

/// Topes para no guardar un PDF desmedido.
const MAX_PAGES: usize = 5_000;
const MAX_CHARS: usize = 40_000_000;
/// Sin índice en el PDF, los títulos detectados por tamaño arman el índice hasta este tope.
const MAX_DETECTED_SECTIONS: usize = 2_000;

/// Un párrafo ya armado, con lo que hace falta para saber si es un título.
struct Para {
    text: String,
    page: u32,
    lines: usize,
    /// Alto de la letra más grande del párrafo.
    size: f32,
}

/// Une un párrafo que sigue en la página siguiente: la página termina a mitad de
/// oración (sin punto, en una palabra o una coma) o la siguiente empieza en minúscula.
fn join_across_pages(paras: Vec<Para>, words: &Vocabulary) -> Vec<Para> {
    let mut out: Vec<Para> = Vec::with_capacity(paras.len());
    for p in paras {
        if let Some(prev) = out.last_mut() {
            let continues = p.page == prev.page + 1
                && !ends_sentence(&prev.text)
                && (p.size - prev.size).abs() <= prev.size.max(1.0) * 0.2
                && (p.text.chars().next().is_some_and(char::is_lowercase)
                    || prev
                        .text
                        .chars()
                        .last()
                        .is_some_and(|c| c.is_alphabetic() || c == ','));
            if continues {
                append_line(&mut prev.text, &p.text, words);
                prev.lines += p.lines;
                continue;
            }
        }
        out.push(p);
    }
    out
}

/// Tamaños de letra que se usan para títulos, del más grande al más chico
/// (máximo tres niveles). El cuerpo es el tamaño que cubre más líneas.
fn heading_sizes(paras: &[Para]) -> Vec<f32> {
    let mut by_size: HashMap<i32, usize> = HashMap::new();
    for p in paras {
        if p.size > 0.0 {
            *by_size.entry((p.size * 2.0).round() as i32).or_default() += p.lines;
        }
    }
    let Some((&body, _)) = by_size.iter().max_by_key(|(k, n)| (**n, -**k)) else {
        return Vec::new();
    };
    let body = body as f32 / 2.0;
    let mut sizes: Vec<f32> = paras
        .iter()
        .filter(|p| looks_like_heading(p, body))
        .map(|p| (p.size * 2.0).round() / 2.0)
        .collect();
    sizes.sort_by(|a, b| b.total_cmp(a));
    sizes.dedup();
    sizes.truncate(3);
    // El último nivel también cubre los tamaños más chicos que sigan siendo títulos.
    sizes.push(body * 1.15);
    sizes
}

fn looks_like_heading(p: &Para, body: f32) -> bool {
    p.lines <= 3
        && p.size >= body * 1.15
        && p.text.chars().count() <= 160
        && p.text.chars().any(char::is_alphabetic)
        && !p.text.trim_end().ends_with(['.', ',', ';'])
}

fn heading_level(p: &Para, sizes: &[f32]) -> Option<u8> {
    let (&floor, levels) = sizes.split_last()?;
    if !looks_like_heading(p, floor / 1.15) {
        return None;
    }
    let size = (p.size * 2.0).round() / 2.0;
    let level = levels
        .iter()
        .position(|s| size >= *s)
        .unwrap_or(levels.len().saturating_sub(1));
    Some(level as u8 + 1)
}

/// Letras y números en minúscula, para comparar un marcador con el texto de la página.
fn title_key(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// El índice del PDF manda: cada entrada apunta al bloque de su página que tiene
/// su mismo texto, que pasa a ser título. Si no se encuentra, a lo primero de la página.
fn outline_sections(
    outline: Vec<OutlineItem>,
    blocks: &mut [Block],
    page_count: u32,
) -> Vec<Section> {
    outline
        .into_iter()
        .filter(|o| o.page >= 1 && o.page <= page_count.max(1))
        .filter_map(|o| {
            let title = clean_spaces(&o.title);
            if title.is_empty() {
                return None;
            }
            let level = o.level.clamp(1, 9);
            let key = title_key(&title);
            let first = blocks
                .iter()
                .position(|b| b.page.is_some_and(|p| p >= o.page))
                .unwrap_or(blocks.len());
            let matched = (!key.is_empty())
                .then(|| {
                    blocks[first..]
                        .iter()
                        .take_while(|b| b.page.is_some_and(|p| p <= o.page + 1))
                        .position(|b| {
                            let k = title_key(&b.text);
                            k == key || (b.text.chars().count() <= 200 && k.starts_with(&key))
                        })
                        .map(|i| first + i)
                })
                .flatten();
            let block = match matched {
                Some(i) => {
                    blocks[i].kind = BlockKind::Heading;
                    blocks[i].level = Some(level);
                    i
                }
                None => first,
            };
            Some(Section {
                title: title.chars().take(300).collect(),
                level,
                page: Some(o.page),
                block,
            })
        })
        .collect()
}

pub fn build(pages: Vec<Page>, outline: Vec<OutlineItem>) -> Result<Extracted> {
    if pages.len() > MAX_PAGES {
        return Err(Error::Invalid(format!(
            "el PDF tiene más de {MAX_PAGES} páginas"
        )));
    }
    let total: usize = pages
        .iter()
        .flat_map(|p| &p.lines)
        .map(|l| l.text.len())
        .sum();
    if total > MAX_CHARS {
        return Err(Error::Invalid("el PDF tiene demasiado texto".into()));
    }

    let pages: Vec<Vec<Line>> = pages
        .into_iter()
        .map(|p| {
            p.lines
                .into_iter()
                .map(|mut l| {
                    l.text = clean_spaces(&l.text);
                    l
                })
                .filter(|l| !l.text.is_empty())
                .collect()
        })
        .collect();
    let page_count = pages.len() as u32;
    let empty_pages = pages.iter().filter(|p| p.is_empty()).count() as u32;

    let pages = remove_running_lines(pages);
    let words = Vocabulary::from_pages(&pages);

    // Párrafos de cada página, con el tamaño de letra de sus líneas.
    let mut paras: Vec<Para> = Vec::new();
    for (i, lines) in pages.iter().enumerate() {
        let page = i as u32 + 1;
        for para in paragraphs(lines) {
            let text = join_lines(&para, &words);
            if !text.is_empty() {
                paras.push(Para {
                    text,
                    page,
                    lines: para.len(),
                    size: para.iter().map(|l| l.h).fold(0.0, f32::max),
                });
            }
        }
    }
    let paras = join_across_pages(paras, &words);
    let heading_levels = heading_sizes(&paras);

    let mut blocks: Vec<Block> = paras
        .iter()
        .map(|p| match heading_level(p, &heading_levels) {
            Some(level) => Block {
                kind: BlockKind::Heading,
                level: Some(level),
                page: Some(p.page),
                text: p.text.clone(),
            },
            None => Block::paragraph(p.text.clone(), Some(p.page)),
        })
        .collect();

    let sections = if outline.is_empty() {
        blocks
            .iter()
            .enumerate()
            .filter(|(_, b)| b.kind == BlockKind::Heading)
            .take(MAX_DETECTED_SECTIONS)
            .map(|(i, b)| Section {
                title: b.text.chars().take(300).collect(),
                level: b.level.unwrap_or(1),
                page: b.page,
                block: i,
            })
            .collect()
    } else {
        outline_sections(outline, &mut blocks, page_count)
    };

    Ok(Extracted {
        blocks,
        sections,
        page_count: Some(page_count),
        empty_pages,
    })
}

fn clean_spaces(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Clave para comparar encabezados y pies entre páginas: sin números ni mayúsculas.
fn running_key(text: &str) -> String {
    let mut out = String::new();
    let mut last_digit = false;
    for c in text.chars() {
        if c.is_ascii_digit() {
            if !last_digit {
                out.push('#');
            }
            last_digit = true;
        } else {
            out.extend(c.to_lowercase());
            last_digit = false;
        }
    }
    out
}

/// Una línea que solo es un número de página, como «12», «- 12 -» o «Página 12 de 80».
fn is_page_number(text: &str) -> bool {
    let key = running_key(text);
    if !key.contains('#') || key.chars().count() > 20 {
        return false;
    }
    let letters: String = key.chars().filter(|c| c.is_alphabetic()).collect();
    letters.is_empty()
        || matches!(
            letters.as_str(),
            "página" | "pagina" | "pág" | "pag" | "p" | "páginade" | "paginade" | "page" | "pageof"
        )
}

/// Quita encabezados y pies: de las dos líneas más arriba y las dos más abajo de
/// cada página, las que se repiten a la misma altura en la mitad de las páginas o
/// más, y los números de página.
fn remove_running_lines(pages: Vec<Vec<Line>>) -> Vec<Vec<Line>> {
    const EDGE: usize = 2;
    // Índices de las líneas del borde según su altura en la página, no según el
    // orden en que vienen en el PDF.
    let edges = |lines: &[Line]| -> HashSet<usize> {
        let mut order: Vec<usize> = (0..lines.len()).collect();
        order.sort_by(|a, b| lines[*a].y.total_cmp(&lines[*b].y));
        let n = order.len();
        order
            .iter()
            .enumerate()
            .filter(|(rank, _)| *rank < EDGE || rank + EDGE >= n)
            .map(|(_, i)| *i)
            .collect()
    };
    let key = |l: &Line| format!("{}@{}", running_key(&l.text), (l.y / 8.0).round() as i32);
    let mut count: HashMap<String, usize> = HashMap::new();
    for lines in &pages {
        let keys: HashSet<String> = edges(lines).into_iter().map(|i| key(&lines[i])).collect();
        for k in keys {
            *count.entry(k).or_default() += 1;
        }
    }
    let limit = 2.max(pages.len().div_ceil(2));
    let repeated: HashSet<String> = count
        .into_iter()
        .filter(|(_, n)| *n >= limit)
        .map(|(k, _)| k)
        .collect();
    pages
        .into_iter()
        .map(|lines| {
            let edge = edges(&lines);
            lines
                .into_iter()
                .enumerate()
                .filter(|(i, l)| {
                    !(edge.contains(i) && (repeated.contains(&key(l)) || is_page_number(&l.text)))
                })
                .map(|(_, l)| l)
                .collect()
        })
        .collect()
}

fn percentile(mut values: Vec<f32>, p: f32) -> Option<f32> {
    values.retain(|v| v.is_finite());
    if values.is_empty() {
        return None;
    }
    values.sort_by(|a, b| a.total_cmp(b));
    let idx = ((values.len() - 1) as f32 * p).round() as usize;
    Some(values[idx])
}

fn ends_sentence(text: &str) -> bool {
    text.trim_end()
        .chars()
        .last()
        .is_some_and(|c| matches!(c, '.' | ':' | '!' | '?' | '»' | '"' | '”' | ')' | ';'))
}

/// Separa las líneas de una página en párrafos usando su posición: un espacio
/// vertical mayor que el normal, una línea corta que cierra una oración, una
/// sangría o un cambio de tamaño de letra empiezan un párrafo nuevo.
fn paragraphs(lines: &[Line]) -> Vec<Vec<&Line>> {
    let mut out: Vec<Vec<&Line>> = Vec::new();
    if lines.is_empty() {
        return out;
    }
    let has_geometry = lines.iter().any(|l| l.h > 0.0);
    let gaps: Vec<f32> = lines
        .windows(2)
        .map(|w| w[1].y - w[0].y)
        .filter(|d| *d > 0.0)
        .collect();
    let gap = percentile(gaps, 0.5).unwrap_or(0.0);
    let right = percentile(
        lines
            .iter()
            .filter(|l| l.w > 0.0)
            .map(|l| l.x + l.w)
            .collect(),
        0.9,
    )
    .unwrap_or(0.0);
    let left = percentile(lines.iter().map(|l| l.x).collect(), 0.1).unwrap_or(0.0);
    let width = (right - left).max(1.0);

    let mut current: Vec<&Line> = vec![&lines[0]];
    for pair in lines.windows(2) {
        let (prev, line) = (&pair[0], &pair[1]);
        let mut split = false;
        if has_geometry {
            let d = line.y - prev.y;
            let h = prev.h.max(line.h).max(1.0);
            let big_gap = gap > 0.0 && d > gap * 1.45 && d > h * 0.5;
            let short = prev.w > 0.0 && prev.x + prev.w < right - (width * 0.12).max(h * 2.0);
            let indent = line.x > left + h * 0.9 && line.x < left + width * 0.3;
            let size_change = (line.h - prev.h).abs() > h * 0.2;
            split = big_gap || size_change || (ends_sentence(&prev.text) && (short || indent));
        }
        if split {
            out.push(std::mem::take(&mut current));
        }
        current.push(line);
    }
    out.push(current);
    out
}

/// Palabras del documento, para decidir si un guion al final de línea parte una
/// palabra («concien-cia») o es parte de ella («bombas-cohete»).
struct Vocabulary {
    words: HashSet<String>,
    compounds: HashSet<String>,
}

fn is_word_char(c: char) -> bool {
    c.is_alphanumeric()
}

impl Vocabulary {
    fn from_pages(pages: &[Vec<Line>]) -> Self {
        let mut words = HashSet::new();
        let mut compounds = HashSet::new();
        for line in pages.iter().flatten() {
            let tokens: Vec<&str> = line.text.split_whitespace().collect();
            for (i, token) in tokens.iter().enumerate() {
                let at_end = i + 1 == tokens.len();
                let token = token.trim_matches(|c: char| !is_word_char(c) && c != '-');
                if at_end && token.ends_with('-') {
                    continue;
                }
                let parts: Vec<&str> = token.split('-').collect();
                if parts.len() == 2 && parts.iter().all(|p| p.chars().any(char::is_alphabetic)) {
                    compounds.insert(token.to_lowercase());
                }
                for p in parts {
                    if p.chars().count() > 1 && p.chars().all(is_word_char) {
                        words.insert(p.to_lowercase());
                    }
                }
            }
        }
        Vocabulary { words, compounds }
    }

    /// ¿Hay que dejar el guion al unir `head-` con `tail`?
    fn keep_hyphen(&self, head: &str, tail: &str) -> bool {
        let (h, t) = (head.to_lowercase(), tail.to_lowercase());
        if self.compounds.contains(&format!("{h}-{t}")) {
            return true;
        }
        if self.words.contains(&format!("{h}{t}")) {
            return false;
        }
        h.chars().count() >= 3
            && t.chars().count() >= 3
            && self.words.contains(&h)
            && self.words.contains(&t)
    }
}

fn last_word(text: &str) -> &str {
    let start = text
        .char_indices()
        .rev()
        .find(|(_, c)| !c.is_alphabetic())
        .map(|(i, c)| i + c.len_utf8())
        .unwrap_or(0);
    &text[start..]
}

fn first_word(text: &str) -> &str {
    let end = text
        .char_indices()
        .find(|(_, c)| !c.is_alphabetic())
        .map(|(i, _)| i)
        .unwrap_or(text.len());
    &text[..end]
}

/// Une las líneas de un párrafo en un solo texto.
fn join_lines(lines: &[&Line], words: &Vocabulary) -> String {
    let mut out = String::new();
    for line in lines {
        append_line(&mut out, &line.text, words);
    }
    out.replace('\u{ad}', "")
}

/// Pega una línea al final del texto, uniendo la palabra si quedó partida con guion.
fn append_line(out: &mut String, text: &str, words: &Vocabulary) {
    if out.is_empty() {
        out.push_str(text);
        return;
    }
    let soft = out.ends_with('\u{ad}');
    let hard = out.ends_with('-') || out.ends_with('‐');
    let next_lower = text.chars().next().is_some_and(char::is_lowercase);
    let before_hyphen = out
        .trim_end_matches(['-', '‐', '\u{ad}'])
        .chars()
        .last()
        .is_some_and(char::is_alphabetic);
    if (soft || hard) && before_hyphen {
        if soft {
            out.pop();
            out.push_str(text);
        } else if next_lower {
            let head = last_word(out.trim_end_matches(['-', '‐']));
            let tail = first_word(text);
            if !words.keep_hyphen(head, tail) {
                out.pop();
            }
            out.push_str(text);
        } else {
            // «anti-\nOTAN»: el guion se queda, sin espacio.
            out.push_str(text);
        }
    } else {
        out.push(' ');
        out.push_str(text);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(text: &str, x: f32, y: f32, w: f32) -> Line {
        Line {
            text: text.into(),
            x,
            y,
            w,
            h: 11.0,
        }
    }

    /// Una página con encabezado, cuerpo y pie, al estilo de un libro.
    fn book_page(n: u32, body: &[(&str, f32, f32)]) -> Page {
        let mut lines = vec![line("1984 — George Orwell", 72.0, 40.0, 150.0)];
        let mut y = 80.0;
        for (text, x, w) in body {
            lines.push(line(text, *x, y, *w));
            y += 14.0;
        }
        lines.push(line(
            "www.philosophia.cl / Escuela de Filosofía",
            72.0,
            760.0,
            250.0,
        ));
        lines.push(line(&format!("- {n} -"), 290.0, 780.0, 20.0));
        Page { lines }
    }

    #[test]
    fn quita_encabezados_pies_y_numeros_de_pagina() {
        let body = [
            "Era un día luminoso y frío de abril.",
            "Los relojes daban las trece.",
            "Winston subió despacio la escalera.",
            "En cada rellano lo miraba el cartel.",
        ];
        let pages = (1..=4)
            .map(|n| book_page(n, &[(body[n as usize - 1], 72.0, 300.0)]))
            .collect();
        let ex = build(pages, vec![]).unwrap();
        let texts: Vec<_> = ex.blocks.iter().map(|b| b.text.as_str()).collect();
        assert_eq!(texts, body);
        assert_eq!(ex.page_count, Some(4));
    }

    #[test]
    fn separa_parrafos_por_linea_corta_y_sangria() {
        let body = [
            ("Winston Smith, con la barbilla clavada en el", 72.0, 440.0),
            ("pecho, se deslizó rápidamente por entre las", 72.0, 440.0),
            ("puertas de cristal.", 72.0, 120.0),
            ("El vestíbulo olía a legumbres cocidas y a", 90.0, 422.0),
            ("esteras viejas.", 72.0, 90.0),
        ];
        let other = [("Otra página distinta del libro.", 72.0, 300.0)];
        let pages = vec![book_page(1, &body), book_page(2, &other)];
        let ex = build(pages, vec![]).unwrap();
        let page1: Vec<_> = ex.blocks.iter().filter(|b| b.page == Some(1)).collect();
        assert_eq!(page1.len(), 2);
        assert_eq!(
            page1[0].text,
            "Winston Smith, con la barbilla clavada en el pecho, se deslizó rápidamente por entre las puertas de cristal."
        );
        assert_eq!(
            page1[1].text,
            "El vestíbulo olía a legumbres cocidas y a esteras viejas."
        );
    }

    #[test]
    fn separa_parrafos_por_espacio_vertical() {
        let mut lines = vec![
            line("Primer párrafo que sigue", 72.0, 100.0, 400.0),
            line("en esta línea", 72.0, 114.0, 400.0),
            line("Segundo párrafo", 72.0, 140.0, 400.0),
            line("continúa aquí", 72.0, 154.0, 400.0),
        ];
        lines.push(line("y termina", 72.0, 168.0, 400.0));
        let ex = build(vec![Page { lines }], vec![]).unwrap();
        let texts: Vec<_> = ex.blocks.iter().map(|b| b.text.as_str()).collect();
        assert_eq!(
            texts,
            vec![
                "Primer párrafo que sigue en esta línea",
                "Segundo párrafo continúa aquí y termina"
            ]
        );
    }

    #[test]
    fn une_silabas_y_respeta_palabras_compuestas() {
        let lines = vec![
            line(
                "Las bombas-cohete caían sobre Londres y la",
                72.0,
                100.0,
                400.0,
            ),
            line("concien-", 72.0, 114.0, 400.0),
            line(
                "cia de la gente no cambiaba. Otra vez las bombas-",
                72.0,
                128.0,
                400.0,
            ),
            line("cohete; la conciencia del Partido.", 72.0, 142.0, 400.0),
            line("Un guion suave conti\u{ad}", 72.0, 156.0, 400.0),
            line("núa sin guion.", 72.0, 170.0, 400.0),
        ];
        let mut text = String::new();
        let ex = build(vec![Page { lines }], vec![]).unwrap();
        for b in &ex.blocks {
            text.push_str(&b.text);
            text.push(' ');
        }
        assert!(text.contains("la conciencia de la gente"), "{text}");
        assert!(text.contains("las bombas-cohete; la"), "{text}");
        assert!(text.contains("continúa sin guion"), "{text}");
        assert!(!text.contains('\u{ad}'));
    }

    #[test]
    fn cuenta_paginas_escaneadas_y_ubica_el_indice() {
        let pages = vec![
            Page {
                lines: vec![line("Capítulo uno", 72.0, 100.0, 100.0)],
            },
            Page { lines: vec![] },
            Page {
                lines: vec![line("Capítulo dos", 72.0, 100.0, 100.0)],
            },
        ];
        let outline = vec![
            OutlineItem {
                title: "  Uno ".into(),
                level: 1,
                page: 1,
            },
            OutlineItem {
                title: "Dos".into(),
                level: 1,
                page: 3,
            },
            OutlineItem {
                title: "Fuera".into(),
                level: 1,
                page: 99,
            },
        ];
        let ex = build(pages, outline).unwrap();
        assert_eq!(ex.empty_pages, 1);
        assert_eq!(ex.sections.len(), 2);
        assert_eq!(ex.sections[0].title, "Uno");
        assert_eq!(ex.sections[1].block, 1);
        assert_eq!(ex.blocks[1].page, Some(3));
    }

    #[test]
    fn sin_medidas_deja_la_pagina_en_un_parrafo() {
        let lines = vec![
            Line {
                text: "uno".into(),
                x: 0.0,
                y: 0.0,
                w: 0.0,
                h: 0.0,
            },
            Line {
                text: "dos.".into(),
                x: 0.0,
                y: 0.0,
                w: 0.0,
                h: 0.0,
            },
        ];
        let ex = build(vec![Page { lines }], vec![]).unwrap();
        assert_eq!(ex.blocks.len(), 1);
        assert_eq!(ex.blocks[0].text, "uno dos.");
    }

    #[test]
    fn reconoce_numeros_de_pagina() {
        assert!(is_page_number("12"));
        assert!(is_page_number("- 12 -"));
        assert!(is_page_number("Página 3 de 80"));
        assert!(!is_page_number("Capítulo 3"));
        assert!(!is_page_number("En 1984 la gente"));
    }

    fn sized(text: &str, y: f32, w: f32, h: f32) -> Line {
        Line {
            text: text.into(),
            x: 72.0,
            y,
            w,
            h,
        }
    }

    #[test]
    fn detecta_titulos_por_tamano_sin_indice() {
        let page = Page {
            lines: vec![
                sized("Capítulo uno", 80.0, 200.0, 20.0),
                sized("Las redes locales", 120.0, 150.0, 15.0),
                sized(
                    "Una red local conecta equipos cercanos y comparte",
                    150.0,
                    400.0,
                    11.0,
                ),
                sized(
                    "recursos entre ellos en una misma oficina.",
                    164.0,
                    300.0,
                    11.0,
                ),
                sized(
                    "Los conmutadores reenvían tramas según la dirección",
                    190.0,
                    400.0,
                    11.0,
                ),
                sized(
                    "de destino que aprenden de cada puerto.",
                    204.0,
                    280.0,
                    11.0,
                ),
            ],
        };
        let ex = build(vec![page], vec![]).unwrap();
        let kinds: Vec<_> = ex.blocks.iter().map(|b| (b.kind, b.level)).collect();
        assert_eq!(kinds[0], (BlockKind::Heading, Some(1)));
        assert_eq!(kinds[1], (BlockKind::Heading, Some(2)));
        assert_eq!(kinds[2].0, BlockKind::Paragraph);
        assert_eq!(ex.sections.len(), 2);
        assert_eq!(ex.sections[1].title, "Las redes locales");
        assert_eq!(ex.sections[1].block, 1);
    }

    #[test]
    fn el_indice_marca_su_titulo_en_la_pagina() {
        let pages = vec![
            Page {
                lines: vec![sized(
                    "Texto del final de algo anterior.",
                    80.0,
                    200.0,
                    11.0,
                )],
            },
            Page {
                lines: vec![
                    sized(
                        "Un párrafo que viene de antes y cierra aquí.",
                        80.0,
                        300.0,
                        11.0,
                    ),
                    sized("2.1 Enrutamiento", 120.0, 120.0, 14.0),
                    sized(
                        "El enrutador decide el siguiente salto.",
                        150.0,
                        280.0,
                        11.0,
                    ),
                ],
            },
        ];
        let outline = vec![OutlineItem {
            title: "2.1  Enrutamiento".into(),
            level: 2,
            page: 2,
        }];
        let ex = build(pages, outline).unwrap();
        let s = &ex.sections[0];
        assert_eq!(ex.blocks[s.block].text, "2.1 Enrutamiento");
        assert_eq!(ex.blocks[s.block].kind, BlockKind::Heading);
        assert_eq!(ex.blocks[s.block].level, Some(2));
    }

    #[test]
    fn une_el_parrafo_que_sigue_en_la_pagina_siguiente() {
        let pages = vec![
            Page {
                lines: vec![
                    sized(
                        "La memoria caché guarda los datos que se usan",
                        80.0,
                        400.0,
                        11.0,
                    ),
                    sized(
                        "con más frecuencia para que el procesador no",
                        94.0,
                        400.0,
                        11.0,
                    ),
                ],
            },
            Page {
                lines: vec![
                    sized("espere a la memoria principal.", 80.0, 250.0, 11.0),
                    sized("Otro tema empieza aquí y sigue con", 120.0, 400.0, 11.0),
                    sized("una segunda línea que lo termina.", 134.0, 300.0, 11.0),
                ],
            },
        ];
        let ex = build(pages, vec![]).unwrap();
        assert_eq!(ex.blocks.len(), 2);
        assert!(ex.blocks[0]
            .text
            .ends_with("no espere a la memoria principal."));
        assert_eq!(ex.blocks[0].page, Some(1));
    }

    #[test]
    fn los_pies_se_buscan_por_altura_y_no_por_orden() {
        // El PDF trae primero el encabezado y el número de página, y luego el cuerpo.
        let words = ["árbol", "bosque", "camino", "desierto"];
        let pages: Vec<Page> = (1..=4)
            .map(|n| Page {
                lines: vec![
                    sized("Apuntes de redes", 40.0, 120.0, 8.0),
                    sized(&n.to_string(), 800.0, 6.0, 8.0),
                    sized(
                        &format!("Cuerpo propio sobre el {}.", words[n - 1]),
                        100.0,
                        300.0,
                        11.0,
                    ),
                    sized(
                        &format!("Última línea sobre el {}.", words[n - 1]),
                        700.0,
                        300.0,
                        11.0,
                    ),
                ],
            })
            .collect();
        let ex = build(pages, vec![]).unwrap();
        let text: Vec<&str> = ex.blocks.iter().map(|b| b.text.as_str()).collect();
        assert!(!text.iter().any(|t| t.contains("Apuntes de redes")));
        assert!(text
            .iter()
            .any(|t| t.contains("Última línea sobre el desierto")));
        assert!(!text.contains(&"2"));
    }
}
