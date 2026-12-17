// Prueba 3: texto por página con PDF.js, igual que lo hará Kaizu al importar.
//
//   node extraer.mjs --muestras          compara los tres libros de muestra con lo esperado
//   node extraer.mjs "C:\ruta\libro.pdf"  saca el texto de un libro tuyo para revisarlo a mano
//
// Para un libro propio escribe <libro>.paginas.txt al lado de este script, con 20 páginas
// al azar marcadas, para compararlas con el PDF abierto en otra ventana.

import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MUESTRAS = join(AQUI, "..", "muestras");

/** Une los trozos de una página en líneas, respetando los saltos que marca PDF.js. */
function pageLines(items) {
  const lines = [];
  let line = "";
  for (const item of items) {
    if (!("str" in item)) continue;
    line += item.str;
    if (item.hasEOL) {
      lines.push(line);
      line = "";
    }
  }
  if (line) lines.push(line);
  return lines.map((l) => l.normalize("NFC").replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** Texto continuo: une palabras partidas con guion al final de línea. */
function joinLines(lines) {
  return lines
    .join("\n")
    .replace(/(\p{L})[-\u00ad]\n(\p{Ll})/gu, "$1$2")
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Líneas que se repiten en la mitad o más de las páginas: encabezados y pies. */
function repeatedLines(pages) {
  const key = (l) => l.replace(/\d+/g, "#");
  const count = new Map();
  for (const lines of pages) {
    for (const k of new Set(lines.map(key))) count.set(k, (count.get(k) ?? 0) + 1);
  }
  const limit = Math.max(2, Math.ceil(pages.length / 2));
  return new Set([...count].filter(([, n]) => n >= limit).map(([k]) => k));
}

async function extract(path) {
  const data = new Uint8Array(await readFile(path));
  const start = performance.now();
  const task = getDocument({ data, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const raw = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    raw.push(pageLines(content.items));
    page.cleanup();
  }
  const ms = performance.now() - start;
  await task.destroy();
  const repeated = repeatedLines(raw);
  const pages = raw.map((lines) => joinLines(lines.filter((l) => !repeated.has(l.replace(/\d+/g, "#")))));
  return { pages, rawPages: raw.map(joinLines), repeated: [...repeated], ms };
}

const norm = (s) => s.normalize("NFC").replace(/\s+/g, " ").trim();

function checkPage(text, expected, others) {
  const missing = [];
  let cursor = 0;
  let outOfOrder = 0;
  for (const piece of expected.map(norm)) {
    // Se busca desde el trozo anterior: palabras cortas como SELECT también salen antes.
    const at = text.indexOf(piece, cursor);
    if (at >= 0) cursor = at + piece.length;
    else if (text.includes(piece)) outOfOrder += 1;
    else missing.push(piece);
  }
  const leaked = others.map(norm).filter((p) => p.length > 30 && text.includes(p));
  return { missing, outOfOrder, leaked };
}

async function muestras() {
  const truth = JSON.parse(await readFile(join(MUESTRAS, "esperado.json"), "utf8"));
  let ok = 0;
  let total = 0;
  const report = [];
  for (const [name, book] of Object.entries(truth)) {
    const result = await extract(join(MUESTRAS, `${name}.pdf`));
    report.push(`\n${name}.pdf: ${result.pages.length} páginas en ${Math.round(result.ms)} ms`);
    if (result.repeated.length) report.push(`  Encabezados y pies quitados: ${result.repeated.join(" | ")}`);
    if (result.pages.length !== book.pages.length) {
      report.push(`  ✗ Se esperaban ${book.pages.length} páginas`);
    }
    book.pages.forEach((page, i) => {
      total += 1;
      const text = result.pages[i] ?? "";
      if (page.imageOnly) {
        const good = text.length === 0;
        if (good) ok += 1;
        report.push(`  ${good ? "✓" : "✗"} pág. ${i + 1}: escaneada, ${good ? "sin texto (se marca para que la persona lo sepa)" : `salió texto: ${text.slice(0, 60)}`}`);
        return;
      }
      const others = book.pages.filter((_, j) => j !== i).flatMap((p) => p.expected);
      const { missing, outOfOrder, leaked } = checkPage(text, page.expected, others);
      const good = missing.length === 0 && outOfOrder === 0 && leaked.length === 0;
      if (good) ok += 1;
      const notes = [];
      if (missing.length) notes.push(`faltan ${missing.length}: «${missing[0].slice(0, 70)}»`);
      if (outOfOrder) notes.push(`${outOfOrder} fuera de orden`);
      if (leaked.length) notes.push(`trae texto de otra página`);
      report.push(`  ${good ? "✓" : "✗"} pág. ${i + 1}${notes.length ? ": " + notes.join("; ") : ""}`);
    });
  }
  report.unshift(`Prueba 3, PDF.js: ${ok} de ${total} páginas correctas`);
  const text = report.join("\n");
  console.log(text);
  await writeFile(join(AQUI, "resultados-muestras.txt"), text + "\n", "utf8");
}

async function libro(path) {
  const result = await extract(path);
  const n = result.pages.length;
  const empty = result.pages.filter((p) => p.length === 0).length;
  const sample = [...Array(n).keys()].sort(() => Math.random() - 0.5).slice(0, 20).sort((a, b) => a - b);
  const lines = [
    `${basename(path)}: ${n} páginas en ${Math.round(result.ms)} ms (${(result.ms / Math.max(n, 1)).toFixed(1)} ms por página)`,
    `Páginas sin texto (escaneadas o solo imagen): ${empty}`,
    `Encabezados y pies quitados: ${result.repeated.join(" | ") || "ninguno"}`,
    `Muestra para revisar a mano: ${sample.map((i) => i + 1).join(", ")}`,
    "",
    ...sample.flatMap((i) => [`===== Página ${i + 1} =====`, result.pages[i] || "(sin texto)", ""]),
  ];
  const out = join(AQUI, `${basename(path).replace(/\.pdf$/i, "")}.paginas.txt`);
  await writeFile(out, lines.join("\n"), "utf8");
  console.log(lines.slice(0, 4).join("\n"));
  console.log(`\nTexto de la muestra guardado en ${out}`);
}

const arg = process.argv[2];
if (!arg || arg === "--muestras") await muestras();
else await libro(arg);
