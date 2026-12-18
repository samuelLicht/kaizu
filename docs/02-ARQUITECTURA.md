# 02 · Arquitectura

## Piezas
- **Shell:** Tauri 2 (WebView2 en Windows). [V: licencia Apache-2.0 o MIT]
- **Núcleo en Rust:** base de datos, importación, cola de trabajos de IA, gestor del motor de IA, detección de equipo, programación de repasos.
- **Interfaz:** React 19 + TypeScript + Vite; universo con Three.js y React Three Fiber; lector con PDF.js; textos con i18next (solo español en la v1).
- **Motor de IA:** un proceso aparte (sidecar) que Kaizu arranca y apaga. llama.cpp (`llama-server`) u Ollama portable; se decide en la prueba 1. [PoC]
- **Sin Python.** A diferencia de NOVA, todo es Rust, la interfaz y el binario del motor. Menos peso y un solo instalador.

```mermaid
flowchart LR
  subgraph UI[Interfaz React]
    U[Universo R3F / 2D]
    L[Lector PDF.js]
    Q[Preguntas]
    R[Repaso]
  end
  subgraph Core[Núcleo Rust]
    DB[(SQLite + FTS5 + vectores)]
    IMP[Importación]
    JOB[Cola de IA: un trabajo a la vez]
    HW[Detección de equipo]
    SCH[Repasos FSRS]
    ENG[Gestor del motor]
  end
  M[[Motor IA local]]
  UI <-- comandos Tauri --> Core
  ENG --> M
  JOB --> ENG
  IMP --> DB
  JOB --> DB
  SCH --> DB
```

## Datos (SQLite en la carpeta de datos del usuario)
| Tabla | Qué guarda |
|---|---|
| documents | archivo copiado, hash, tipo, título, fecha |
| sections | capítulos y títulos con su rango de páginas |
| chunks | fragmentos de texto con documento, sección y página inicial y final |
| chunks_fts | índice FTS5 (búsqueda por palabras, BM25) |
| chunk_vectors | vectores de los fragmentos, 1024 números por fragmento (decisión 029) |
| concepts | estrellas: conceptos aprobados, con su documento y capítulo (decisión 030) |
| concept_sources | qué fragmentos respaldan cada concepto |
| proposals | conceptos y tarjetas propuestos por la IA, pendientes de tu aprobación |
| concept_jobs | lectura de cada documento por partes: estado, parte siguiente y total |
| part_summaries | resumen de cada parte, para la guía Resumen |
| cards | flashcards: pregunta, respuesta y estado FSRS (vence, estabilidad, dificultad, pasos, repasos, olvidos) |
| reviews | cada repaso con su nota, el estado de antes y el intervalo dado |
| card_jobs | escritura de tarjetas de cada documento por tandas |
| layout | posición guardada de cada cuerpo del universo |
| jobs | trabajos de IA, su estado y su error |
| settings, schema_migrations | ajustes y versión del esquema |

Migraciones versionadas como en NOVA. Una sola base; los documentos copiados viven junto a ella en `documents/<hash>.<ext>`.

## Flujo de importación
```mermaid
sequenceDiagram
  participant T as Tú
  participant UI as Interfaz
  participant C as Núcleo
  participant M as Motor IA
  T->>UI: arrastra PDF o DOCX
  UI->>C: copiar y registrar (hash evita duplicados)
  C->>UI: PDF: extraer texto por página con PDF.js
  UI-->>C: texto por página
  C->>C: secciones, fragmentos, índice FTS5
  C->>M: vectores de los fragmentos (cola)
  C->>M: proponer conceptos por capítulo (cola, con tope)
  C->>UI: propuestas listas para revisar
  T->>UI: aprueba, edita o descarta
  UI->>C: conceptos aprobados = estrellas
```
El documento se puede leer y buscar por palabras apenas termina la extracción; la IA trabaja después, en cola, y se puede pausar.

## Universo
- Se dibuja en 2D con SVG (decisión 031): cada documento es un planeta en su órbita, sus secciones principales son lunas y sus conceptos aprobados son estrellas en una espiral alrededor del planeta.
- Posiciones estables: el lugar de cada estrella depende solo de su orden, así que un concepto nuevo no mueve a los demás.
- Todo se alcanza con teclado: Tab recorre los planetas y, con un planeta abierto, sus estrellas.
- Una estrella sin repasar se ve solo con su contorno; en la fase 4 se rellena según la probabilidad de recordarla.

## Detección de equipo
RAM y núcleos con `sysinfo`; tarjetas gráficas de cualquier marca y su memoria con DXGI (NOVA solo veía NVIDIA). Espacio libre en disco antes de descargar.
