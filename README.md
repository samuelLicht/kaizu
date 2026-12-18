# Kaizu

Kaizu (海図, "carta de navegación") convierte tus PDF y documentos de Word en un universo para estudiar. Cada documento es un planeta, sus secciones son lunas y cada concepto que aprendes es una estrella que brilla según lo bien que lo recuerdas. Preguntas a tus documentos y la respuesta trae citas a la página; repasas con tarjetas que vuelven justo antes de que las olvides.

Todo corre en tu computador. Los documentos no salen de él, la IA es local y no hay cuentas ni suscripciones.

![El universo de Kaizu con tres documentos como planetas y sus conceptos como estrellas](docs/capturas/01-universo.png)

**[Probar la demo web](https://samuellicht.github.io/kaizu/)** · **[Descargar para Windows](https://github.com/samuelLicht/kaizu/releases/latest)**

La demo web es la misma interfaz con tres documentos de ejemplo ya estudiados. No tiene IA ni guarda nada: sirve para recorrer el universo, la lectura, las guías y el repaso.

## Qué hace

- **Importa PDF y Word.** Arrastra los archivos o usa el botón. Kaizu guarda una copia, la lee por páginas (con modo noche para el PDF) y arma el índice.
- **Busca en todo.** `Ctrl` `K` busca en todos tus documentos y ejecuta comandos; `Ctrl` `F` busca dentro del que estás leyendo.
- **Pregunta con citas.** La IA responde solo con lo que dicen tus documentos y cada cita abre el lector en su página. Si no lo encuentra, lo dice.
- **Propone conceptos.** La IA lee el documento por partes y te propone conceptos con su definición. Tú los corriges, apruebas o descartas; cada uno aprobado aparece como estrella y te lleva al párrafo de donde sale.
- **Propone tarjetas.** De cada concepto salen preguntas y respuestas que revisas antes de estudiar. También puedes escribir las tuyas.
- **Repasa con FSRS.** La pestaña Repasar dice cuántas tarjetas tocan hoy. `Espacio` muestra la respuesta y `1` a `4` la califican; cada botón dice cuándo vuelve la tarjeta.
- **Guías de estudio.** Desde cada planeta: resumen, guía por capítulos, tarjetas y preguntas de práctica.
- **Pensado para estudiar de noche.** Toda la app va en tonos oscuros y los movimientos duran menos de medio segundo, o nada si tu sistema pide reducir el movimiento.

| | |
|---|---|
| ![Panel de un planeta con sus conceptos, tarjetas y guías](docs/capturas/02-planeta.png) | ![Una estrella abierta con su definición y sus tarjetas](docs/capturas/03-estrella.png) |
| Cada planeta abre sus conceptos, tarjetas y guías. | Cada estrella muestra su definición y lo bien que la recuerdas. |
| ![La vista de repaso con las tarjetas de hoy y los conceptos que se están olvidando](docs/capturas/04-repaso.png) | ![Una tarjeta con la respuesta a la vista y los cuatro botones de calificación](docs/capturas/05-tarjeta.png) |
| Repasar muestra lo que toca hoy y lo que se te está olvidando. | Cada botón dice cuándo vuelve la tarjeta. |
| ![El lector con los conceptos del documento a un lado](docs/capturas/06-lector.png) | ![La guía de estudio de un documento, por capítulos](docs/capturas/07-guia.png) |
| El lector marca dónde nace cada concepto. | Las guías se arman con los conceptos aprobados. |

## Instalar

1. Descarga `Kaizu_x.y.z_x64-setup.exe` de la [última versión](https://github.com/samuelLicht/kaizu/releases/latest).
2. Ábrelo. Windows puede mostrar "Windows protegió su PC" porque el instalador aún no está firmado: pulsa **Más información** y luego **Ejecutar de todas formas**.
3. La primera vez que preguntes, Kaizu muestra tu tarjeta de video, el modelo que le corresponde y cuánto pesa, y descarga el motor y el modelo solo cuando pulsas el botón. Después funciona sin internet.

| Tu equipo | Modelo | Descarga |
|---|---|---|
| Tarjeta de video con 8 GB o más | Qwen3.5 9B | 6,4 GB |
| Tarjeta de 4 a 8 GB | Qwen3.5 4B | 3,4 GB |
| Sin tarjeta compatible | Qwen3.5 2B, en el procesador | 1,9 GB |

Leer, buscar y repasar funcionan sin descargar ningún modelo.

## Tecnología

| Parte | Herramienta |
|---|---|
| Escritorio | Tauri 2 (WebView2 en Windows) |
| Núcleo | Rust, SQLite con búsqueda FTS5 (rusqlite) |
| Interfaz | React 19, TypeScript, Vite, CSS propio |
| Documentos | PDF.js para PDF; Word leído en Rust con zip y quick-xml |
| IA local | llama.cpp (llama-server), Qwen3.5 y Qwen3-Embedding |
| Repaso | FSRS con ts-fsrs |
| Tipografía | IBM Plex Sans y IBM Plex Serif |
| Pruebas | cargo test, Vitest, Testing Library, GitHub Actions en Linux y Windows |

Todas las piezas son de código abierto y gratis. La licencia de cada una está en [docs/07](docs/07-LICENCIAS_Y_COSTO_CERO.md).

## Desarrollo

Necesitas Rust estable, Node 22 y pnpm 10.

```bash
pnpm install
pnpm dev          # abre la app de escritorio
pnpm test         # pruebas de la interfaz
cargo test        # pruebas del núcleo
pnpm build        # instalador de Windows (NSIS)
```

Para la demo web, con datos de ejemplo y sin IA:

```bash
cd apps/desktop
VITE_DEMO=1 pnpm exec vite      # en PowerShell: $env:VITE_DEMO=1; pnpm exec vite
```

Las pruebas de IA en CI usan un motor falso, así que no descargan modelos.

### Actualizar desde la app

El botón **Actualizar** usa tu propia copia del proyecto:

1. Clona el repositorio: `git clone https://github.com/samuelLicht/kaizu.git`.
2. En Kaizu, pulsa **Actualizar** y elige esa carpeta.
3. Kaizu hace `git pull`, instala dependencias si cambiaron, compila y abre el instalador nuevo.

Si la carpeta tiene cambios sin guardar en git, no actualiza encima de ellos.

## Estructura

```
apps/desktop/           interfaz React y demo web (src/demo)
apps/desktop/src-tauri  ventana Tauri, comandos y trabajos de la IA
crates/kaizu-core       base de datos, documentos, conceptos, tarjetas y lógica sin interfaz
docs/                   plan, arquitectura y decisiones
```

## Documentación

El plan completo está en [docs/](docs/README.md): alcance, arquitectura, IA y búsqueda, aprendizaje, identidad visual, seguridad, licencias, pruebas de concepto, fases y el registro de decisiones.

## Licencia

[MIT](LICENSE) © 2026 Samuel Díaz
