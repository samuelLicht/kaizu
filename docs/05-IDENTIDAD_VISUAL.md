# 05 · Identidad visual: Atlas abierto

Elegida por ti el 17 de diciembre de 2026. Bocetos en el lienzo "Kaizu: tres direcciones visuales" (dirección C).

**En dos líneas:** un libro abierto: el universo índigo a la izquierda y el papel cálido a la derecha, unidos por lo que lees. Tipografía IBM Plex, un solo acento violeta, formas rectas con radios pequeños y movimiento corto que explica de dónde viene cada cosa.

## Tokens
| Token | Universo (oscuro) | Papel (claro) |
|---|---|---|
| fondo | #0E0B1F | #FAF8F3 |
| superficie | #191433 | #FFFFFF |
| borde | rgba(185,166,255,0.18) | #E2DDD0 |
| texto | #E6E1FA | #1E1A2E |
| texto secundario | #B5ADD6 | #5E5872 |
| acento | #B9A6FF | #5B3FD1 |
| resaltado de lectura | — | #ECE6FB con subrayado #5B3FD1 |
| botón principal | — | #2B2150 con texto #FAF8F3 |
Éxito, aviso y error se definen en la fase 0 y se comprueban con 4.5:1 de contraste para texto y 3:1 para controles.

## Tipografía
IBM Plex Sans para la interfaz y IBM Plex Serif para leer (OFL-1.1 [V], empaquetadas con Fontsource, sin depender de internet). Escala 1.25: 12, 14, 16, 18 (lectura), 22, 28, 34. Lectura a 18 px, interlineado 1.7, líneas de 60 a 70 caracteres.

## Distribución
- Separador movible; por defecto 48 % universo y 52 % lectura. La lectura nunca baja de 560 px.
- Ctrl+\ oculta o muestra el universo (modo concentración). En ventanas de menos de 1280 px el universo empieza oculto.
- Barra superior mínima: se oculta tras unos segundos sin el puntero arriba y aparece con el foco del teclado.
- Ctrl+K: buscar documentos y conceptos, y ejecutar acciones.
- Biblioteca y Repaso abren sobre el lado de papel; el universo sigue a la izquierda.

## Movimiento
150 a 300 ms; entrada con ease-out y salida con ease-in. La estrella del párrafo que lees se ilumina en 200 ms. Con "reducir movimiento" no hay vuelos de cámara: todo cambia al instante.

## Estados que se diseñan
Primera ejecución y cielo vacío ("Arrastra un PDF o Word para empezar"), progreso de importación por página, descarga del modelo con tamaño y avance, propuestas por revisar, error de importación en palabras simples, motor de IA no disponible, sin resultados ("No lo encuentro en tus documentos"), vista 2D activada y por qué.

## Revisión
Antes de cerrar cada fase visual se pasa esta lista de revisión: ¿parece Kaizu o una plantilla?, un foco por pantalla, todo desde tokens, contraste y teclado, estados diseñados, nada que se mueva sin razón.
