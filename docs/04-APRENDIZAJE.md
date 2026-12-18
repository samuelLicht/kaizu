# 04 · Aprendizaje

## Por qué tarjetas y no resúmenes
La evidencia (Dunlosky y otros, 2013) da utilidad alta a la práctica de recuperación y al repaso espaciado, y baja a resumir, subrayar y releer. Kaizu pone las tarjetas y su calendario en el centro. [V]

## FSRS
- Algoritmo FSRS para programar repasos. En una comparación con unos 350 millones de repasos de Anki, FSRS predijo mejor que SM-2 para el 99,6 % de los usuarios. [V]
- Biblioteca: ts-fsrs 5.4.2 (MIT, sin dependencias) en la interfaz; el núcleo en Rust guarda el estado (decisión 032). Retención buscada: 90 %.
- Cuatro respuestas: Otra vez, Difícil, Bien, Fácil, con teclas 1 a 4. Cada botón muestra cuándo vuelve la tarjeta.
- Entran hasta 20 tarjetas nuevas por día. Una fallada que vuelve en menos de 20 minutos se repite al final de la misma sesión (decisión 033).

## Tarjetas
- La IA las propone a partir de los conceptos aprobados, en tandas de hasta 4 conceptos y hasta 3 tarjetas por concepto, con el fragmento de origen como apoyo. Usa la gramática JSON del motor y se valida y reintenta igual que los conceptos.
- Nada entra sin aprobación: en su pantalla se corrige la pregunta o la respuesta, se aprueba o se descarta.
- Desde el panel de una estrella se ven, editan, borran y escriben tarjetas a mano.
- Las preguntas de práctica usan las mismas tarjetas, en rondas de 10, y no cambian el calendario (decisión 034).

## Brillo de las estrellas
- Brillo = probabilidad de recordar hoy (retrievability de FSRS), el promedio de las tarjetas del concepto.
- Concepto sin tarjetas: contorno sin relleno, "sin estudiar".
- El brillo nunca usa solo el color: también tamaño y un número en el detalle, por accesibilidad.

## Vista de repaso (la única estadística de la v1)
- Cuántas tarjetas tocan hoy, con un botón para empezar.
- Conceptos que estás olvidando (probabilidad bajo un umbral), con salto a su estrella.
- Tarjetas que esperan revisión, por documento.
- Sin gráficas en la v1: los números van en texto.
