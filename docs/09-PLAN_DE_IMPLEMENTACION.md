# 09 · Plan de implementación

Fases cortas, cada una usable sola y sin fechas. Al final de cada fase: pruebas en verde, una versión que puedes abrir y tu visto bueno antes de seguir. Si se acaba el crédito diario, se pausa en el punto guardado y se sigue cuando se renueve.

| Fase | Entrega | Usable para |
|---|---|---|
| 0 | Repo, CI en Windows, esqueleto Tauri, tokens y tipografía, pruebas de concepto 1 a 6 | ver la ventana con la identidad |
| 1 | Biblioteca, importación con copia, lector PDF y DOCX, búsqueda por palabras | leer y buscar tus documentos sin IA |
| 2 | Detección de equipo, descarga del modelo con permiso, motor, preguntas con citas | preguntar a tus documentos |
| 3 | Propuesta y revisión de conceptos, universo Atlas abierto, vista 2D, enlace párrafo y estrella | ver y explorar tu mapa |
| 4 | Tarjetas propuestas, repasos FSRS, brillo, vista de repaso | estudiar |
| 5 | Estados, accesibilidad, rendimiento, instalador, demo web, README con capturas y video | publicar |
| 6 | Solicitud de firma a SignPath Foundation, solo con tu permiso | quitar el aviso de Windows |

## Estado
- Fase 0: lista.
- Fase 1: lista y probada en el equipo de referencia. Importa PDF y DOCX desde el botón o arrastrando archivos, guarda una copia por su huella SHA-256 (un archivo repetido no se importa dos veces), lee el PDF por páginas con modo noche o como texto corrido, muestra el índice, busca por palabras en todo (Ctrl+K) y dentro del documento (Ctrl+F), y pinta cada documento como un planeta con sus secciones como lunas.
- Fase 2: lista y probada en el equipo de referencia (versión 0.3.1). La pestaña Preguntar muestra la tarjeta de video, el modelo elegido y el tamaño, y descarga el motor y los modelos solo al pulsar el botón, con avance por paso, pausa y verificación de huella. Después calcula los vectores en segundo plano y responde con citas que abren el lector en la página. También se puede preguntar a un solo documento desde su planeta. El flujo del motor (vectores, clave, respuesta por partes, citas y "No lo encuentro") se probó con el modelo 2B en procesador.
- Fase 3: lista, falta probarla en el equipo de referencia (versión 0.4.0). En el panel de un planeta, "Proponer conceptos" lee el documento por partes en segundo plano, con avance y pausa. Las propuestas se revisan en su propia pantalla, donde se puede corregir el nombre y la definición, aprobar, descartar o aprobar un capítulo entero. Cada concepto aprobado aparece como estrella alrededor de su planeta; al darle clic muestra su definición y abre el lector en el párrafo de donde sale. En el lector, la pestaña Estrellas lista los conceptos del documento y marca los de la página abierta, y el texto corrido señala dónde nace cada uno. Se abren las guías Resumen (lo que dice cada parte) y Guía de estudio (los conceptos por capítulo). El universo sigue en 2D (decisión 031). La propuesta con el motor real se probó con el modelo 2B en procesador.
- Fase 4: lista, falta probarla en el equipo de referencia (versión 0.5.0). Con conceptos aprobados, el panel del planeta ofrece "Proponer tarjetas", que escribe preguntas y respuestas por tandas en segundo plano, con avance y pausa, y se revisan en su propia pantalla. La pestaña Repasar muestra cuántas tocan hoy, repasa con FSRS (Espacio muestra la respuesta, 1 a 4 la califican, cada botón dice cuándo vuelve), lista los conceptos que se están olvidando y las tarjetas por revisar. El brillo de cada estrella es la probabilidad de recordar sus tarjetas hoy. Se abren las guías Tarjetas y Preguntas de práctica, y desde una estrella se escriben, editan y borran tarjetas. La propuesta de tarjetas con el motor real se probó con el modelo 2B en procesador.
- Fase 5: lista (versión 0.6.0). Hay una demo web con tres documentos de ejemplo escritos para Kaizu, sus conceptos y tarjetas ya estudiados, sin IA y sin guardar nada; se publica en GitHub Pages con el flujo "Demo web". Las capturas del README salen de esa demo con el flujo "Capturas". Al subir una etiqueta `v*`, el flujo "Versión" compila el instalador de Windows y publica la versión en GitHub con sus notas (docs/versiones). Se revisaron los nombres de los planetas (ahora en dos líneas, debajo de sus estrellas), el contraste del enlace de la demo y los espacios del repaso.
- Fase 6: pendiente de tu permiso. La solicitud a SignPath Foundation la haces tú, porque abre una cuenta a tu nombre.

## Repositorio y commits
- Repositorio: samuelLicht/kaizu, público, con licencia MIT.
- Conventional Commits, con tu correo noreply, sin rastros de IA en archivos, commits ni carpetas.
- Push según tu regla de commits y push en tus repositorios.

## CI (GitHub Actions)
Formato y lint (Rust y TypeScript), pruebas del núcleo, pruebas de la interfaz y build de Windows en cada push. Las pruebas de IA usan un motor falso para no descargar modelos en CI.

## Demo web
La misma interfaz con un adaptador de datos de ejemplo (tres documentos cortos escritos para Kaizu, con conceptos y tarjetas ya listos), sin IA, publicada en GitHub Pages. Se compila con `VITE_DEMO=1`; en ese modo las llamadas al núcleo van a `src/demo/backend.ts`, que guarda todo en memoria.
