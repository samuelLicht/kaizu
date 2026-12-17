# 01 · Visión y alcance

## Para qué
Un proyecto de portafolio que muestre ingeniería real: app de escritorio nativa, IA local con citas verificables, ciencia del aprendizaje (FSRS) y una interfaz con identidad propia. Debe poder probarla cualquier persona sin pagar nada y sin un equipo potente.

## La v1 incluye
1. **Biblioteca:** importar PDF con texto y DOCX. Kaizu guarda una copia en su carpeta.
2. **Lector:** PDF con su página original; DOCX como texto con títulos.
3. **Conceptos:** la IA propone conceptos por capítulo (con un tope) y tú los apruebas o editas. Cada concepto aprobado es una estrella.
4. **Universo Atlas abierto:** universo a la izquierda, lectura a la derecha, enlazados. Vista 2D automática en equipos débiles.
5. **Preguntas con citas:** respuestas solo desde tus documentos, con salto a la página. Si no está, dice "No lo encuentro en tus documentos".
6. **Flashcards con FSRS:** la IA las propone, tú apruebas o editas. El brillo de cada estrella es qué tanto la recuerdas.
7. **Vista de repaso:** qué toca hoy y qué estás olvidando.
8. **Primera ejecución:** revisa tu equipo, muestra el tamaño del modelo y descarga solo con tu permiso.

## Fuera de la v1
Editor de apuntes, exámenes configurables, estadísticas avanzadas, OCR de escaneados, PPTX e imágenes, modos Socrático/Feynman/Inmersión, mapas conceptuales, copias de seguridad automáticas, inglés, Linux. Y lo excluido en tu especificación: gamificación RPG, playground de código, podcast, laboratorio de voz, GitHub como fuente, dependencia de NOVA, selector manual de modelo, barra lateral permanente, funciones sociales.

## Objetivos medibles (a confirmar en las pruebas)
- Funciona en una laptop de 8 GB de RAM sin tarjeta gráfica, en vista 2D y con IA más lenta. [PoC]
- Con la IA en reposo, la app no usa la GPU (el universo solo se dibuja cuando algo cambia). [PoC]
- En el equipo de referencia (Ryzen 5 7600X, RTX 4070 Super, 32 GB) el universo va a 60 cuadros por segundo o más con 2.000 estrellas. [PoC]
- En un juego de 30 preguntas de prueba, cada respuesta correcta cita la página correcta, y las preguntas sin respuesta en los documentos reciben "No lo encuentro". [PoC]
- Sin internet después de descargar el modelo.

## Lista para publicar cuando
Las 8 piezas funcionan de principio a fin con 3 libros de prueba de licencia abierta, las pruebas automáticas pasan en Windows, hay instalador en GitHub Releases y la demo web está en GitHub Pages.
