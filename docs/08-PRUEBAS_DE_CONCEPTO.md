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
