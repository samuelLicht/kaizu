# Kaizu

Kaizu (海図, "carta de navegación") convierte tus PDF y documentos de Word en un mapa de conceptos para estudiar. A la izquierda, un universo donde cada disciplina es un planeta, cada módulo un satélite y cada concepto una estrella. A la derecha, la lectura en una hoja clara. Las preguntas se responden con citas a la página y los conceptos se repasan con flashcards (FSRS).

Todo corre en tu equipo: los documentos no salen de tu computador y la IA es local. Costo cero.

> Estado: **fase 0**. Ya está el esqueleto de la app, la identidad visual y las pruebas automáticas. La importación de documentos llega en la fase 1.

## Qué hay hoy

- Ventana de escritorio con Tauri 2, con el universo oscuro y la lectura en papel lado a lado.
- Separador movible con el ratón o con las flechas del teclado; doble clic lo restablece.
- `Ctrl` `K` abre la paleta de comandos y `Ctrl` `\` muestra u oculta el universo. En pantallas de menos de 1280 px el universo arranca oculto.
- Barra superior mínima que se esconde sola y vuelve al acercar el puntero.
- Base de datos SQLite con migraciones y búsqueda por palabras (FTS5) lista para los documentos.
- Perfil del equipo (alto, medio o liviano) para decidir cuánta IA y cuánto 3D se pide.

## Tecnología

| Parte | Herramienta |
|---|---|
| Escritorio | Tauri 2 (WebView2 en Windows) |
| Núcleo | Rust, rusqlite con SQLite y FTS5 |
| Interfaz | React 19, TypeScript, Vite, CSS propio |
| Tipografía | IBM Plex Sans y IBM Plex Serif (OFL) |
| Idioma | i18next, español |
| Pruebas | cargo test, Vitest, Testing Library, GitHub Actions |

## Desarrollo

Necesitas Rust estable, Node 22 y pnpm 10.

```bash
pnpm install
pnpm dev          # abre la app de escritorio
pnpm test         # pruebas de la interfaz
cargo test        # pruebas del núcleo
pnpm build        # instalador de Windows (NSIS)
pnpm build:web    # solo la interfaz, en apps/desktop/dist
```

## Estructura

```
apps/desktop/          interfaz React
apps/desktop/src-tauri ventana Tauri y comandos
crates/kaizu-core      base de datos, perfil del equipo y lógica sin interfaz
docs/                  plan, arquitectura y decisiones
```

## Plan

El plan completo está en [docs/](docs/README.md): alcance, arquitectura, IA y búsqueda, aprendizaje, identidad visual, seguridad, licencias, pruebas de concepto y fases.

## Licencia

[MIT](LICENSE) © 2026 Samuel Díaz
