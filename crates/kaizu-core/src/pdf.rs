//! Arma el texto de un PDF a partir de las líneas que saca PDF.js en la interfaz:
//! quita encabezados y pies, separa párrafos y une palabras partidas con guion.

use std::collections::{HashMap, HashSet};

use serde::Deserialize;

use crate::extract::{Block, Extracted, Section};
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

    let mut blocks = Vec::new();
    for (i, lines) in pages.iter().enumerate() {
        let page = i as u32 + 1;
        for para in paragraphs(lines) {
            let text = join_lines(&para, &words);
            if !text.is_empty() {
                blocks.push(Block::paragraph(text, Some(page)));
            }
        }
    }

    let sections = outline
        .into_iter()
        .filter(|o| o.page >= 1 && o.page <= page_count.max(1))
        .filter_map(|o| {
            let title = clean_spaces(&o.title);
            if title.is_empty() {
                return None;
            }
            let block = blocks
                .iter()
                .position(|b| b.page.is_some_and(|p| p >= o.page))
                .unwrap_or(blocks.len());
            Some(Section {
                title: title.chars().take(300).collect(),
                level: o.level.clamp(1, 9),
                page: Some(o.page),
                block,
            })
        })
        .collect();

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

/// Quita encabezados y pies: líneas al principio o al final de la página que se
/// repiten en la mitad de las páginas o más, y los números de página.
fn remove_running_lines(pages: Vec<Vec<Line>>) -> Vec<Vec<Line>> {
    const EDGE: usize = 2;
    let edge = |len: usize, i: usize| i < EDGE || i + EDGE >= len;
    let mut count: HashMap<String, usize> = HashMap::new();
    for lines in &pages {
        let keys: HashSet<String> = lines
            .iter()
            .enumerate()
            .filter(|(i, _)| edge(lines.len(), *i))
            .map(|(_, l)| running_key(&l.text))
            .collect();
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
            let len = lines.len();
            lines
                .into_iter()
                .enumerate()
                .filter(|(i, l)| {
                    !(edge(len, *i)
                        && (repeated.contains(&running_key(&l.text)) || is_page_number(&l.text)))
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
        let text = line.text.as_str();
        if out.is_empty() {
            out.push_str(text);
            continue;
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
    out.replace('\u{ad}', "")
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
}
