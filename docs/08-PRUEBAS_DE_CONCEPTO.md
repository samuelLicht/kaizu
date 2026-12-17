# 08 · Pruebas de concepto

Se hacen antes de construir, en una carpeta aparte, y se descartan después. Cada una termina en una decisión escrita en 10-DECISIONES.md.

| # | Prueba | Qué se mide | Pasa si |
|---|---|---|---|
| 1 | Motor de IA: llama-server contra Ollama portable en Windows | tamaño instalado, arranque, tokens por segundo en el equipo de referencia y en modo solo CPU, chat y vectores a la vez, liberar memoria | hay un ganador claro; desempate: el más liviano |
| 2 | Universo en WebView2 | cuadros por segundo con 2.000 estrellas, uso de GPU en reposo, vista 2D | 60 o más en el equipo de referencia y GPU en reposo cerca de cero |
| 3 | Extracción | texto por página con PDF.js y DOCX con títulos, en 3 libros de licencia abierta | páginas correctas en una muestra de 20 |
| 4 | Calidad de respuestas en español | 30 preguntas con respuesta conocida y 10 sin respuesta | citas correctas en la mayoría y "No lo encuentro" en las 10 sin respuesta; se fija el umbral |
| 5 | Propuesta de conceptos | JSON válido, respeto del tope, tiempo por capítulo en cada perfil | 95 % de salidas válidas y tiempo aceptable para ti |
| 6 | Instalador y descarga | instalador Tauri sin firma, descarga del modelo con hash y reanudación | instala, descarga y verifica sin cuenta ni pago |

Los equipos sin GPU se simulan en modo solo CPU en el equipo de referencia; si alguien puede probar en una laptop de 8 GB, mejor.

## Resultados

Las pruebas 3 a 6 se corrieron primero en el contenedor de desarrollo (Linux, 4 núcleos, sin tarjeta de video), con Qwen3.5-2B solo en CPU. Son un piso: en el equipo de referencia se repiten con 9B y 4B usando `poc/4-5-ia/probar-ia.ps1` (rama `pruebas`). Las pruebas 1 y 2 se miden solo en el equipo de referencia.

| # | Resultado en el contenedor | Falta |
|---|---|---|
| 1 | **Equipo de referencia:** llama.cpp escribe a 70,5 tok/s con 9B y 106 con 4B en tarjeta; 14 con 4B y 26,7 con 2B solo en CPU; arranca en 1,8 a 7,7 s y libera la memoria al cerrar. Ollama: 76 y 128 en tarjeta, 9,9 y 24,3 en CPU, arranque de 6,5 a 15,9 s, 2,3 GB instalado. Gana llama.cpp (decisión 003). Su lectura del prompt y su RAM no sirven para comparar: la segunda petición reusa el prompt guardado y la RAM se midió en el proceso que no carga el modelo. Con los motores calientes (`probar-vectores.ps1`, rama `pruebas`): vectores solos en tarjeta, 74 fragmentos/s de a uno y 150 de a 16; chat 9B solo, 75 tok/s; los dos a la vez en tarjeta, 48 tok/s y 92 fragmentos/s; vectores en procesador, 2,2 fragmentos/s (fragmentos de unas 150 palabras). Pasa | — |
| 2 | Funciona de punta a punta: 3D, reposo y 2D. Calcular las posiciones de 2.000 estrellas tomó 6 a 7 s y congela la ventana mientras tanto. **Equipo de referencia (RTX 4070 SUPER, D3D11 por ANGLE, 2048×1152 a escala 1,25):** 3D a 240 cuadros/s de promedio y 181 en el 1 % más lento; 2D a 240 y 215; 1 cuadro dibujado en 10 s de reposo; posiciones en 3,5 s. Pasa: 240 es el tope de la pantalla de 240 Hz | porcentaje de GPU en reposo en el Administrador de tareas |
| 3 | PDF.js: 20 de 20 páginas correctas en tres libros de muestra (una columna con encabezado y pie, dos columnas, símbolos matemáticos y una página escaneada). DOCX: 3 de 3, con 24 de 24 títulos en su nivel, viñetas y tablas | — |
| 4 | La búsqueda trajo la página correcta en 30 de 30. El modelo respondió con el dato y la cita correcta en 28 de 30 y dijo "No lo encuentro" en 9 de 10. Ninguna cita a un fragmento inexistente. 3,2 s por respuesta. **Equipo de referencia:** 9B y 4B en tarjeta, 29 de 30 con cita correcta, 10 de 10 "No lo encuentro" y ninguna negativa de más, en 1 s por respuesta; 2B solo en CPU, 29 de 30, 9 de 10 y una negativa de más, en 2,3 s. Ninguna cita inventada en ningún modelo | — |
| 5 | Con gramática JSON: 11 de 11 salidas válidas, 4,4 conceptos por capítulo, 21 s por capítulo. Sin gramática: 9 de 11 (cambió el nombre de un campo). **Equipo de referencia, con gramática:** 9B 11 de 11 en 2,9 s por capítulo; 4B 10 de 11 en 2,5 s; 2B solo en CPU 11 de 11 en 9,6 s. Sin gramática, el 4B solo dio 1 de 11 válidas | — |
| 6 | Hugging Face entrega los modelos sin cuenta, con reanudación (HTTP 206) y con el SHA-256 publicado en la cabecera X-Linked-ETag, igual al que fija Kaizu. El instalador sin firma de CI pesa 2,6 MB y ya se instaló en el equipo de referencia | — |

Prueba 3 con un libro real en el equipo de referencia (una edición en PDF de 1984, 254 páginas): se leyó en 406 ms (1,6 ms por página), sin páginas tomadas por escaneadas, y se quitaron solo el pie del sitio de origen y los números de página. Las 20 páginas de la muestra salieron completas y en orden. Dos cosas a corregir al importar: la regla que une palabras cortadas al final de línea también une palabras compuestas con guion ("bombas-cohete" quedó "bombascohete"), y el texto sale en un solo bloque por página, sin los párrafos. Las dos quedaron corregidas en la fase 1: el guion se decide con el vocabulario del propio documento y el texto se separa en párrafos por la posición de las líneas. Los errores de letras que se ven ("tenernos", "Ia tortura") vienen del PDF, que fue pasado por OCR.

Fallos que vale la pena recordar: con 2B, una pregunta sin respuesta (forma normal de Boyce-Codd) recibió una respuesta inventada a partir de las formas normales vecinas, y una respuesta citó el fragmento equivocado. Las fórmulas salen en LaTeX (`$8\pi$`).
