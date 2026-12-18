# 10 · Decisiones

| # | Decisión | Por qué | Estado |
|---|---|---|---|
| 001 | Tauri 2 + Rust + React | liviano, nativo en Windows, conocido por NOVA | tomada |
| 002 | SQLite con FTS5 y sqlite-vec | una sola base local para texto, palabras y vectores | cambiada por la 029 en lo de sqlite-vec |
| 003 | Motor de IA en proceso aparte: llama-server con Vulkan, y su versión solo CPU para equipos sin tarjeta | prueba 1: pesa 77 MB contra 2,3 GB de Ollama, arranca más rápido, escribe más rápido en CPU (14 contra 9,9 tok/s con 4B) y en tarjeta queda cerca (70 contra 76 tok/s con 9B); Vulkan sirve también en tarjetas AMD e Intel | tomada |
| 004 | Qwen3.5 por perfil + Qwen3-Embedding-0.6B | Apache-2.0, español, tamaños pequeños | tomada |
| 005 | PDF.js para ver y extraer; DOCX en Rust | sin AGPL y sin binarios extra | tomada |
| 006 | Sin Python | un instalador y menos memoria | tomada |
| 007 | FSRS para repasos; brillo = probabilidad de recordar | mejor evidencia disponible | tomada |
| 008 | Dirección visual Atlas abierto | elegida por ti | tomada |
| 009 | Kaizu copia cada documento | sigue funcionando si mueves el original | tomada |
| 010 | La IA propone conceptos y tarjetas; tú apruebas | calidad y control | tomada |
| 011 | Solo responde desde tus documentos | citas verificables | tomada |
| 012 | v1 en español, textos listos para inglés | alcance pequeño | tomada |
| 013 | Solo Windows en la v1 | equipo de referencia y público objetivo | tomada |
| 014 | Instalador sin firma en GitHub Releases; luego SignPath | costo cero | tomada |
| 015 | Demo web sin IA en GitHub Pages | probar sin instalar | tomada |
| 016 | Repo público con licencia MIT | portafolio y firma gratis | tomada |
| 017 | Todo en tonos oscuros, también la lectura | estudiar de noche sin cansar la vista | tomada |
| 018 | El universo es la pantalla principal; cada planeta abre sus guías de estudio | el mapa es lo primero que se ve | tomada |
| 019 | Botón Actualizar desde la carpeta del proyecto (git pull, compilar, instalar) | mismo flujo que NOVA, sin servicios externos | tomada |
| 020 | PDF: texto por página con PDF.js, sin las líneas que se repiten en la mitad de las páginas (encabezados y pies); una página sin texto se marca como escaneada. DOCX: títulos por nivel de esquema, nombre del estilo o estilo base, con tope de 64 MB por parte | prueba 3: 20 de 20 páginas y 3 de 3 documentos | tomada |
| 021 | Sin filtro por similitud: "No lo encuentro" lo decide el modelo con los 3 mejores fragmentos | prueba 4: las similitudes de las preguntas con y sin respuesta se cruzan (0,33 a 0,83 contra 0,15 a 0,63) y con 9B, 4B y 2B el mejor umbral fue 0 | tomada |
| 022 | La propuesta de conceptos siempre usa la gramática JSON del motor | prueba 5: con gramática 11 de 11 (9B y 2B) y 10 de 11 (4B); sin ella el 4B dio 1 de 11 | tomada |
| 023 | Las fórmulas de las respuestas se dibujan con KaTeX (MIT) | el modelo escribe en LaTeX | propuesta |
| 024 | Las posiciones del universo se calculan fuera de la interfaz (Web Worker) y se guardan | prueba 2: 6 a 7 s en un equipo lento y 3,5 s en el equipo de referencia, con la ventana congelada | tomada |
| 025 | Los vectores van en la tarjeta cuando la hay, en el mismo equipo que el chat, y se calculan de a 16 fragmentos en segundo plano | prueba 1b: 150 fragmentos/s en tarjeta contra 2,2 en procesador; con chat al mismo tiempo el chat baja de 75 a 48 tok/s, que sigue siendo cómodo. En equipos sin tarjeta la importación tarda minutos y debe mostrar su avance | tomada |
| 026 | Perfiles de modelo: 9B con tarjeta de 8 GB o más, 4B con menos memoria de video, 2B solo con procesador | pruebas 1, 4 y 5: con tarjeta, 9B y 4B responden igual de bien en 1 s, y el 9B propone conceptos sin fallos; el 2B en CPU sigue siendo usable (2,3 s por respuesta) | tomada |
| 027 | La propuesta de conceptos se valida al llegar (páginas del capítulo, sin repetidos) y se reintenta una vez si falla | prueba 5: aun con gramática, el 4B dio 1 salida inválida de 11 | tomada |
| 028 | El PDF se lee en la interfaz con PDF.js (líneas con su posición) y el núcleo en Rust arma párrafos, títulos e índice; el DOCX se lee entero en Rust. Kaizu guarda una copia con el nombre de su SHA-256 | un solo lector de PDF para ver y para extraer, sin binarios extra; la copia no depende de que el archivo original siga en su lugar | tomada |
| 029 | Los vectores se guardan en una tabla normal de SQLite y se comparan uno a uno en Rust, sin sqlite-vec | una biblioteca de estudio tiene miles de fragmentos (5 000 son unos 20 MB de vectores), que se comparan rápido sin índice, y así no hay que cargar una extensión nativa en Windows. Si una biblioteca crece a cientos de miles de fragmentos, se revisa | tomada |
| 030 | Los conceptos cuelgan del documento y su capítulo, sin disciplinas ni módulos aparte. Cada documento se lee por partes que caben en el contexto del modelo (un capítulo, o un trozo de él si es largo), con un tope de conceptos por parte para que un libro quede cerca de 48 estrellas | en la fase 1 cada documento ya es un planeta y sus secciones son sus lunas, así que una capa de disciplinas y módulos repetía lo mismo; partir por contexto deja leer libros de 200 páginas también con el modelo 2B | tomada |
| 031 | El universo se dibuja en 2D con SVG: planetas, lunas y conceptos como estrellas en espiral alrededor de su planeta, cada una siempre en el mismo sitio. La vista 3D queda para después | el SVG ya es accesible con teclado y lector de pantalla, no necesita WebGL y con unos cientos de estrellas va fluido; una estrella nueva no mueve a las demás porque su lugar depende solo de su orden | propuesta |
| 032 | FSRS con ts-fsrs 5.4.2 en la interfaz; el núcleo en Rust guarda el estado de cada tarjeta y cada repaso | sin dependencias y MIT; la 6.x pide Node 24 y trae una dependencia BSD-3, el crate fsrs arrastra burn y pesa demasiado. Calcular en la interfaz deja mostrar el intervalo de cada botón sin ir al núcleo | tomada |
| 033 | Las tarjetas las propone la IA en tandas de hasta 4 conceptos aprobados, con hasta 3 tarjetas por concepto y su fragmento de origen como apoyo; también se escriben a mano. Entran 20 nuevas por día y una fallada que vuelve en menos de 20 minutos se repite en la misma sesión | tandas pequeñas caben en el contexto del modelo 2B; el tope de nuevas evita un primer repaso de cientos de tarjetas | tomada |
| 034 | Las preguntas de práctica usan las mismas tarjetas pero no cambian su calendario | practicar antes de un examen no debe adelantar ni atrasar los repasos | tomada |
| 035 | El mapa 2D se acerca con la rueda, los botones o pellizcando y se mueve arrastrando; un arrastre no abre el planeta que queda debajo | con varios documentos las estrellas quedan pequeñas; acercar sin cambiar de pantalla mantiene el mapa fácil de leer | tomada |
| 036 | La vista 3D es opcional, con Three.js y React Three Fiber, y usa las mismas posiciones del mapa 2D llevadas al espacio (órbitas circulares y estrellas a distintas alturas). Solo dibuja cuando algo cambia y se descarga aparte, solo al activarla. El mapa 2D sigue siendo el predeterminado | completa la decisión 031: el 2D sigue siendo accesible con teclado y lector de pantalla, y quien quiera girar el universo lo activa con un botón | tomada |
