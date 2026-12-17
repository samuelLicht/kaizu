// Piezas comunes de las pruebas 4 y 5: fragmentos, búsqueda híbrida y llamadas al motor.
//
// El motor es llama-server, con el modelo de respuestas en el puerto 8090 y el de vectores
// en el 8091 (los mismos puertos de la prueba 1). Se pueden cambiar con KAIZU_CHAT y KAIZU_VECTORES.

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const AQUI = dirname(fileURLToPath(import.meta.url));
const CHAT = process.env.KAIZU_CHAT ?? "http://127.0.0.1:8090";
const VECTORES = process.env.KAIZU_VECTORES ?? "http://127.0.0.1:8091";

export const LIBROS = {
  "bases-de-datos": "Bases de datos",
  redes: "Redes de computadores",
  calculo: "Cálculo integral",
};

/** Un fragmento por página de los libros de muestra de la prueba 3. */
export async function fragmentos() {
  const truth = JSON.parse(await readFile(join(AQUI, "..", "3-extraccion", "muestras", "esperado.json"), "utf8"));
  const out = [];
  for (const [libro, book] of Object.entries(truth)) {
    const h1 = new Set(book.headings.filter(([l]) => l === 1).map(([, t]) => t));
    let capitulo = "";
    book.pages.forEach((page, i) => {
      if (page.imageOnly) return;
      if (h1.has(page.expected[0])) capitulo = page.expected[0];
      out.push({ libro, pagina: i + 1, capitulo, texto: page.expected.join("\n") });
    });
  }
  return out;
}

const STOP = new Set(
  "a al algo con cual cuando de del el en es esta este la las lo los para por que qué se sin su sus un una uno y o como cómo cuántos cuántas cuánto hay entre sirve sirven".split(" "),
);

export function palabras(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** BM25 sencillo, como hará FTS5 en la app. */
export function bm25(frags, pregunta) {
  const docs = frags.map((f) => palabras(f.texto));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const q = palabras(pregunta);
  return docs.map((d) => {
    let s = 0;
    for (const w of new Set(q)) {
      const tf = d.filter((x) => x === w).length;
      if (!tf) continue;
      const df = docs.filter((x) => x.includes(w)).length;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      s += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.length / avg)));
    }
    return s;
  });
}

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export async function vectores(textos) {
  const r = await post(`${VECTORES}/v1/embeddings`, { input: textos });
  return r.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/** Qwen3-Embedding pide una instrucción delante de la pregunta, no de los documentos. */
export const consulta = (p) => `Instruct: Dada una pregunta de un estudiante, encuentra el fragmento de sus apuntes que la responde\nQuery: ${p}`;

export function coseno(a, b) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
}

/** Reciprocal Rank Fusion de dos listas de puntajes (k = 60). */
export function rrf(...listas) {
  const n = listas[0].length;
  const total = new Array(n).fill(0);
  for (const puntajes of listas) {
    const orden = [...puntajes.keys()].sort((a, b) => puntajes[b] - puntajes[a]);
    orden.forEach((idx, rank) => {
      if (puntajes[idx] > 0) total[idx] += 1 / (60 + rank + 1);
    });
  }
  return total;
}

export async function chat(mensajes, extra = {}) {
  const start = performance.now();
  const r = await post(`${CHAT}/v1/chat/completions`, {
    messages: mensajes,
    temperature: 0,
    max_tokens: 400,
    // Qwen3.5 piensa en voz alta por defecto; para estas tareas no hace falta.
    chat_template_kwargs: { enable_thinking: false },
    ...extra,
  });
  return {
    texto: r.choices[0].message.content ?? "",
    ms: performance.now() - start,
    tokens: r.usage?.completion_tokens ?? 0,
  };
}

export async function modelo() {
  try {
    const r = await fetch(`${CHAT}/v1/models`).then((x) => x.json());
    return r.data?.[0]?.id ?? "?";
  } catch {
    return "?";
  }
}

export const sinTildes = (s) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
