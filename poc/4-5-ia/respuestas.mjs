// Prueba 4: calidad de las respuestas con citas, en español.
//
// 30 preguntas que los libros de muestra sí responden y 10 que no. Mide si la búsqueda
// trae la página correcta, si el modelo cita bien y si dice "No lo encuentro" cuando debe.
// También propone el umbral de similitud por debajo del cual Kaizu no llama al modelo.
//
//   node respuestas.mjs

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AQUI, LIBROS, bm25, chat, consulta, coseno, fragmentos, modelo, rrf, sinTildes, vectores } from "./comun.mjs";

const NO = "No lo encuentro en tus documentos.";
const SISTEMA = `Eres el asistente de estudio de Kaizu. Respondes en español, en dos o tres frases, usando solo la información de los fragmentos que te dan. Después de cada dato pon entre corchetes el número del fragmento de donde sale, por ejemplo [2]. Si los fragmentos no tienen la respuesta, responde exactamente: ${NO}`;

const preguntas = JSON.parse(await readFile(join(AQUI, "preguntas.json"), "utf8"));
const frags = await fragmentos();
const nombre = await modelo();
console.log(`Modelo: ${nombre}. ${frags.length} fragmentos, ${preguntas.conRespuesta.length + preguntas.sinRespuesta.length} preguntas.`);

const docVec = await vectores(frags.map((f) => `${LIBROS[f.libro]}. ${f.capitulo}\n${f.texto}`));

const casos = [
  ...preguntas.conRespuesta.map((p) => ({ ...p, tiene: true })),
  ...preguntas.sinRespuesta.map((p) => ({ pregunta: p, tiene: false })),
];

for (const c of casos) {
  const [qv] = await vectores([consulta(c.pregunta)]);
  const cos = docVec.map((v) => coseno(qv, v));
  const fused = rrf(cos, bm25(frags, c.pregunta));
  c.top = [...fused.keys()].sort((a, b) => fused[b] - fused[a]).slice(0, 3);
  c.mejorCoseno = Math.max(...cos);
  const paginas = Array.isArray(c.pagina) ? c.pagina : [c.pagina];
  c.esperado = c.tiene ? frags.map((f, i) => (f.libro === c.libro && paginas.includes(f.pagina) ? i : -1)).filter((i) => i >= 0) : [];
  c.encontro = c.esperado.some((i) => c.top.includes(i));

  const lista = c.top.map((idx, n) => `[${n + 1}] (${LIBROS[frags[idx].libro]}, pág. ${frags[idx].pagina}) ${frags[idx].texto.replace(/\n/g, " ")}`).join("\n\n");
  const r = await chat([
    { role: "system", content: SISTEMA },
    { role: "user", content: `Fragmentos:\n${lista}\n\nPregunta: ${c.pregunta}` },
  ]);
  c.respuesta = r.texto.trim();
  c.ms = r.ms;
  c.dijoNo = /no lo encuentro/i.test(c.respuesta);
  const citas = [...c.respuesta.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  c.citasInvalidas = citas.filter((n) => n < 1 || n > c.top.length).length;
  c.citaBien = citas.some((n) => c.esperado.includes(c.top[n - 1]));
  c.contenido = (c.claves ?? []).some((k) => sinTildes(c.respuesta).includes(sinTildes(k)));
  process.stdout.write(c.tiene ? (c.contenido && c.citaBien ? "✓" : "✗") : c.dijoNo ? "·" : "!");
}
console.log();

// Umbral: el que deja más casos bien al final (respuesta correcta o "No lo encuentro"),
// contando que el modelo también puede negarse. Ante un empate gana el más bajo.
const candidatos = [0, ...new Set(casos.map((c) => c.mejorCoseno))].sort((a, b) => a - b);
const finalBien = (c, t) => (c.tiene ? c.mejorCoseno >= t && !c.dijoNo && c.contenido && c.citaBien : c.mejorCoseno < t || c.dijoNo);
let umbral = 0;
let mejor = -1;
for (const t of candidatos) {
  const aciertos = casos.filter((c) => finalBien(c, t)).length;
  if (aciertos > mejor) {
    mejor = aciertos;
    umbral = t;
  }
}
const separa = casos.filter((c) => (c.mejorCoseno >= umbral) === c.tiene).length;

const con = casos.filter((c) => c.tiene);
const sin = casos.filter((c) => !c.tiene);
const bien = (c) => c.mejorCoseno >= umbral && !c.dijoNo && c.contenido && c.citaBien;
const rechaza = (c) => c.mejorCoseno < umbral || c.dijoNo;
const media = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);
const rango = (xs) => `${Math.min(...xs).toFixed(3)} a ${Math.max(...xs).toFixed(3)}`;

const lineas = [
  `Kaizu, prueba 4: respuestas con citas (${nombre})`,
  "",
  `Búsqueda: la página correcta salió entre los 3 primeros fragmentos en ${con.filter((c) => c.encontro).length} de ${con.length}`,
  `Similitud del mejor fragmento: con respuesta ${rango(con.map((c) => c.mejorCoseno))}; sin respuesta ${rango(sin.map((c) => c.mejorCoseno))}`,
  `Umbral propuesto: ${umbral.toFixed(3)} (deja bien ${mejor} de ${casos.length} al final; por sí solo separa ${separa}; calculado sobre estas mismas preguntas)`,
  "",
  `Solo el modelo, sin umbral:`,
  `  Responde con el dato y la cita correcta: ${con.filter((c) => !c.dijoNo && c.contenido && c.citaBien).length} de ${con.length}`,
  `  Dice "No lo encuentro" cuando no está: ${sin.filter((c) => c.dijoNo).length} de ${sin.length}`,
  `  Dice "No lo encuentro" cuando sí está: ${con.filter((c) => c.dijoNo).length} de ${con.length}`,
  `  Citas a fragmentos que no existen: ${casos.reduce((a, c) => a + c.citasInvalidas, 0)}`,
  "",
  `Con el umbral, como lo hará Kaizu:`,
  `  Respuestas correctas con cita: ${con.filter(bien).length} de ${con.length}`,
  `  "No lo encuentro" en las que no tienen respuesta: ${sin.filter(rechaza).length} de ${sin.length}`,
  "",
  `Tiempo por respuesta: ${(media(casos.map((c) => c.ms)) / 1000).toFixed(1)} s de promedio`,
  "",
  "Detalle (✓ bien, ✗ mal; para las que no tienen respuesta, ✓ si dijo que no lo encuentra):",
  ...casos.map((c) => {
    const ok = c.tiene ? bien(c) : rechaza(c);
    const fuente = c.top.map((i) => `${frags[i].libro} ${frags[i].pagina}`).join(", ");
    return `${ok ? "✓" : "✗"} ${c.pregunta}\n    similitud ${c.mejorCoseno.toFixed(3)} · fragmentos: ${fuente}\n    ${c.respuesta.replace(/\n+/g, " ")}`;
  }),
];
const texto = lineas.join("\n");
console.log(lineas.slice(0, 18).join("\n"));
await writeFile(join(AQUI, "resultados-respuestas.txt"), texto + "\n", "utf8");
