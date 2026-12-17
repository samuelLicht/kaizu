# Kaizu

Kaizu (海図, "carta de navegación") convierte tus PDF y documentos de Word en un mapa de conceptos para estudiar. La pantalla principal es un universo donde cada materia es un planeta, cada módulo una luna y cada concepto una estrella; al abrir un planeta aparecen sus guías de estudio. Todo en tonos oscuros para estudiar de noche. Las preguntas se responden con citas a la página y los conceptos se repasan con flashcards (FSRS).

Todo corre en tu equipo: los documentos no salen de tu computador y la IA es local. Costo cero.

> Estado: **fase 0**. Ya está el esqueleto de la app, la identidad visual y las pruebas automáticas. La importación de documentos llega en la fase 1.

## Qué hay hoy

- Ventana de escritorio con Tauri 2, toda en tonos oscuros.
- El universo como pantalla principal, con un ejemplo de cuatro materias: cada planeta abre un panel con sus guías de estudio y sus módulos.
- Pestaña de lectura, que recibirá los documentos importados.
- Botón **Actualizar**: baja los cambios de GitHub en tu carpeta del proyecto, compila la versión nueva y abre el instalador.
- `Ctrl` `K` abre la paleta de comandos y `Ctrl` `\` cambia entre universo y lectura.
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

### Actualizar desde la app

El botón **Actualizar** usa tu propia copia del proyecto. La primera vez:

1. Clona el repositorio: `git clone https://github.com/samuelLicht/kaizu.git`.
2. En Kaizu, pulsa **Actualizar** y elige esa carpeta.
3. Kaizu hace `git pull`, instala dependencias si cambiaron, ejecuta `pnpm build` y abre el instalador nuevo.

Si la carpeta tiene cambios sin guardar en git, no actualiza encima de ellos. El registro completo queda en la carpeta de registros de la app, en `actualizacion.log`.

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
