# 04 · Aprendizaje

## Por qué tarjetas y no resúmenes
La evidencia (Dunlosky y otros, 2013) da utilidad alta a la práctica de recuperación y al repaso espaciado, y baja a resumir, subrayar y releer. Kaizu pone las tarjetas y su calendario en el centro. [V]

## FSRS
- Algoritmo FSRS para programar repasos. En una comparación con unos 350 millones de repasos de Anki, FSRS predijo mejor que SM-2 para el 99,6 % de los usuarios. [V]
- Biblioteca: ts-fsrs (MIT) [V] o el crate fsrs (BSD-3-Clause) [V]; se elige por peso en la fase 4.
- Cuatro respuestas: Otra vez, Difícil, Bien, Fácil.

## Brillo de las estrellas
- Brillo = probabilidad de recordar hoy (retrievability de FSRS), el promedio de las tarjetas del concepto.
- Concepto sin tarjetas: contorno sin relleno, "sin estudiar".
- El brillo nunca usa solo el color: también tamaño y un número en el detalle, por accesibilidad.

## Vista de repaso (la única estadística de la v1)
- Cuántas tarjetas tocan hoy, con un botón para empezar.
- Conceptos que estás olvidando (probabilidad bajo un umbral), con salto a su estrella.
- Diseño de las gráficas con una paleta accesible y validada, al construir la fase 4.
