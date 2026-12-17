// Prueba 5: propuesta de conceptos por capítulo, en JSON validado y con tope.
//
// Corre cada capítulo de los libros de muestra de dos formas: con la gramática del motor
// (el esquema JSON obliga la forma de la salida) y solo con instrucciones. Mide cuántas
// salidas son válidas, si respetan el tope y cuánto tarda cada capítulo.
//
//   node conceptos.mjs

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AQUI, LIBROS, chat, fragmentos, modelo, palabras } from "./comun.mjs";

const TOPE = 6;

const ESQUEMA = {
  type: "object",
  properties: {
    conceptos: {
      type: "array",
      minItems: 1,
      maxItems: TOPE,
      items: {
        type: "object",
        properties: {
          nombre: { type: "string", minLength: 2, maxLength: 60 },
          definicion: { type: "string", minLength: 20, maxLength: 300 },
          paginas: { type: "array", minItems: 1, maxItems: 3, items: { type: "integer" } },
        },
        required: ["nombre", "definicion", "paginas"],
        additionalProperties: false,
      },
    },
  },
  required: ["conceptos"],
  additionalProperties: false,
};

const SISTEMA = `Eres el asistente de estudio de Kaizu. Lees un capítulo de los apuntes de un estudiante y propones los conceptos clave que debería aprender. Propón como máximo ${TOPE}, solo los importantes y solo con información del texto. Para cada uno da el nombre corto, una definición de una o dos frases en español y las páginas donde aparece. Responde solo con JSON con esta forma: {"conceptos":[{"nombre":"...","definicion":"...","paginas":[1]}]}`;

/** Revisa la salida sin confiar en la gramática: lo mismo que hará Kaizu antes de guardar. */
function validar(texto, paginas, capituloTexto) {
  let datos;
  const limpio = texto.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    datos = JSON.parse(limpio);
  } catch {
    return { valido: false, motivo: "no es JSON" };
  }
  const lista = datos?.conceptos;
  if (!Array.isArray(lista) || lista.length === 0) return { valido: false, motivo: "sin lista de conceptos" };
  if (lista.length > TOPE) return { valido: false, motivo: `${lista.length} conceptos, pasa el tope de ${TOPE}` };
  const vistos = new Set();
  for (const c of lista) {
    if (typeof c?.nombre !== "string" || c.nombre.trim().length < 2) return { valido: false, motivo: "un concepto sin nombre" };
    if (typeof c.definicion !== "string" || c.definicion.trim().length < 20) return { valido: false, motivo: `«${c.nombre}» sin definición` };
    if (!Array.isArray(c.paginas) || c.paginas.length === 0) return { valido: false, motivo: `«${c.nombre}» sin páginas` };
    if (c.paginas.some((p) => !paginas.includes(p))) return { valido: false, motivo: `«${c.nombre}» cita una página fuera del capítulo` };
    const clave = c.nombre.trim().toLowerCase();
    if (vistos.has(clave)) return { valido: false, motivo: `«${c.nombre}» repetido` };
    vistos.add(clave);
  }
  const texto2 = new Set(palabras(capituloTexto));
  const respaldados = lista.filter((c) => palabras(c.nombre).some((w) => texto2.has(w))).length;
  return { valido: true, conceptos: lista, respaldados };
}

const frags = await fragmentos();
const capitulos = [];
for (const f of frags) {
  const ultimo = capitulos.at(-1);
  if (ultimo && ultimo.libro === f.libro && ultimo.capitulo === f.capitulo) ultimo.fragmentos.push(f);
  else capitulos.push({ libro: f.libro, capitulo: f.capitulo, fragmentos: [f] });
}
const nombre = await modelo();
console.log(`Modelo: ${nombre}. ${capitulos.length} capítulos, tope de ${TOPE} conceptos.`);

const corridas = [];
for (const modo of ["esquema", "libre"]) {
  for (const cap of capitulos) {
    const paginas = cap.fragmentos.map((f) => f.pagina);
    const texto = cap.fragmentos.map((f) => `[Página ${f.pagina}]\n${f.texto}`).join("\n\n");
    const extra = modo === "esquema" ? { response_format: { type: "json_schema", json_schema: { name: "conceptos", schema: ESQUEMA } } } : {};
    const r = await chat(
      [
        { role: "system", content: SISTEMA },
        { role: "user", content: `${LIBROS[cap.libro]}, ${cap.capitulo}\n\n${texto}` },
      ],
      { max_tokens: 900, ...extra },
    );
    const v = validar(r.texto, paginas, texto);
    corridas.push({ modo, libro: cap.libro, capitulo: cap.capitulo, ms: r.ms, tokens: r.tokens, ...v, salida: r.texto });
    process.stdout.write(v.valido ? "✓" : "✗");
  }
}
console.log();

const lineas = [`Kaizu, prueba 5: propuesta de conceptos (${nombre}), tope de ${TOPE} por capítulo`, ""];
for (const modo of ["esquema", "libre"]) {
  const rs = corridas.filter((c) => c.modo === modo);
  const validas = rs.filter((c) => c.valido);
  const total = validas.reduce((a, c) => a + c.conceptos.length, 0);
  const resp = validas.reduce((a, c) => a + c.respaldados, 0);
  const seg = rs.map((c) => c.ms / 1000);
  lineas.push(
    modo === "esquema" ? "Con la gramática del motor (esquema JSON):" : "Solo con instrucciones, sin gramática:",
    `  Salidas válidas: ${validas.length} de ${rs.length} (${Math.round((100 * validas.length) / rs.length)} %)`,
    `  Conceptos por capítulo: ${(total / Math.max(validas.length, 1)).toFixed(1)} de promedio; con el nombre tomado del texto: ${resp} de ${total}`,
    `  Tiempo por capítulo: ${(seg.reduce((a, b) => a + b, 0) / seg.length).toFixed(1)} s de promedio, ${Math.max(...seg).toFixed(1)} s el más lento`,
    "",
  );
}
lineas.push("Detalle:");
for (const c of corridas) {
  lineas.push(`${c.valido ? "✓" : "✗"} [${c.modo}] ${LIBROS[c.libro]} · ${c.capitulo} · ${(c.ms / 1000).toFixed(1)} s`);
  if (c.valido) lineas.push(...c.conceptos.map((k) => `    - ${k.nombre} (pág. ${k.paginas.join(", ")}): ${k.definicion}`));
  else lineas.push(`    ${c.motivo}: ${c.salida.replace(/\s+/g, " ").slice(0, 160)}`);
}
const texto = lineas.join("\n");
console.log(lineas.slice(0, 12).join("\n"));
await writeFile(join(AQUI, "resultados-conceptos.txt"), texto + "\n", "utf8");
