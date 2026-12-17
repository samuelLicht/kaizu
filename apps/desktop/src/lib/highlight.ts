/** Un pedazo de texto, resaltado o no. */
export interface Part {
  text: string;
  mark: boolean;
}

const START = "\uE000";
const END = "\uE001";

/** Parte un extracto de la búsqueda en pedazos según las marcas del núcleo. */
export function snippetParts(snippet: string): Part[] {
  const parts: Part[] = [];
  let mark = false;
  let text = "";
  for (const ch of snippet) {
    if (ch === START || ch === END) {
      if (text) parts.push({ text, mark });
      text = "";
      mark = ch === START;
    } else {
      text += ch;
    }
  }
  if (text) parts.push({ text, mark });
  return parts;
}

const VARIANTS: Record<string, string> = {
  a: "aáàäâã",
  e: "eéèëê",
  i: "iíìïî",
  o: "oóòöôõ",
  u: "uúùüû",
  n: "nñ",
  c: "cç",
};

function escape(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Palabras de una búsqueda, sin tildes ni mayúsculas. */
export function searchTerms(query: string): string[] {
  return query
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 12);
}

/**
 * Resalta en `text` las palabras que empiezan como alguno de los términos,
 * sin importar tildes ni mayúsculas (igual que la búsqueda del núcleo).
 */
export function highlight(text: string, terms: string[]): Part[] {
  if (terms.length === 0) return [{ text, mark: false }];
  const alternatives = terms.map((term) =>
    [...term].map((ch) => (VARIANTS[ch] ? `[${VARIANTS[ch]}]` : escape(ch))).join(""),
  );
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})[\\p{L}\\p{N}]*`, "giu");
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), mark: false });
    parts.push({ text: m[0], mark: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), mark: false });
  return parts;
}
