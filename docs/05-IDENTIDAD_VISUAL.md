# 05 · Identidad visual: Atlas abierto

Elegida el 17 de diciembre de 2026 (dirección C de los bocetos). Ese mismo día se cambió la lectura clara por una oscura: estudiar de noche con una hoja blanca cansa la vista.

**En dos líneas:** el universo índigo es la pantalla principal; cada materia es un planeta y al abrirlo aparecen sus guías de estudio. Tipografía IBM Plex, un solo acento violeta, formas rectas con radios pequeños y movimiento corto que explica de dónde viene cada cosa.

## Tokens
| Token | Universo | Lectura y paneles |
|---|---|---|
| fondo | #0E0B1F | #14111E |
| superficie | #191433 | #1C1829 |
| borde | #2C2552 | #2E2940 |
| texto | #E6E1FA (15.2:1) | #E8E4EF (14.9:1) |
| texto secundario | #B5ADD6 (9.1:1) | #AEA8C0 (8.1:1) |
| texto tenue | #8A82AD (5.4:1) | — |
| acento | #B9A6FF | #C4B5FF (10.1:1) |
| resaltado de lectura | — | #261F42 |
| botón principal | — | #B9A6FF con texto #170F33 (8.6:1) |

Planetas: violeta #6F58D6, turquesa #2F8F86, ámbar #A8762A y coral #B0564B, cada uno con su tono claro para el brillo. Éxito #6FD3A4, aviso #F0C070 y error #FF9AA8, todos por encima de 4.5:1 sobre las superficies oscuras.

## Tipografía
IBM Plex Sans para la interfaz y IBM Plex Serif para leer (OFL-1.1 [V], empaquetadas con Fontsource, sin depender de internet). Escala 1.25: 12, 14, 16, 18 (lectura), 22, 28, 34. Lectura a 18 px, interlineado 1.7, líneas de 60 a 70 caracteres.

## Distribución
- El universo ocupa toda la ventana y es la vista de inicio. La lectura es la segunda pestaña de la barra superior.
- Clic, Enter o espacio sobre un planeta abre a la derecha su panel: resumen, guía de estudio, tarjetas de repaso, preguntas de práctica y sus módulos (las lunas). Escape lo cierra.
- Mientras no haya documentos, el universo vacío ofrece "Ver un ejemplo" con cuatro materias marcadas como ejemplo.
- Ctrl+\ cambia entre universo y lectura. Ctrl+K busca y ejecuta acciones.
- Barra superior mínima: se oculta tras unos segundos sin el puntero arriba y aparece con el foco del teclado. A la derecha está "Actualizar".

## Movimiento
150 a 300 ms; entrada con ease-out y salida con ease-in. La estrella del párrafo que lees se ilumina en 200 ms. Con "reducir movimiento" no hay vuelos de cámara: todo cambia al instante.

## Estados que se diseñan
Primera ejecución y cielo vacío ("Arrastra un PDF o Word para empezar"), progreso de importación por página, descarga del modelo con tamaño y avance, propuestas por revisar, error de importación en palabras simples, motor de IA no disponible, sin resultados ("No lo encuentro en tus documentos"), vista 2D activada y por qué.

## Revisión
Antes de cerrar cada fase visual se pasa esta lista de revisión: ¿parece Kaizu o una plantilla?, un foco por pantalla, todo desde tokens, contraste y teclado, estados diseñados, nada que se mueva sin razón.
