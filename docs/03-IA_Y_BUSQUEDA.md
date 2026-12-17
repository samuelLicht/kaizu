# 03 · IA y búsqueda

## Modelos
| Uso | Modelo | Licencia |
|---|---|---|
| Respuestas, conceptos, tarjetas | Qwen3.5 (tamaño según el equipo) | Apache-2.0 [V] |
| Vectores | Qwen3-Embedding-0.6B (1024 dimensiones) | Apache-2.0 [V] |
| Reordenar resultados (opcional) | Qwen3-Reranker-0.6B, solo en equipos con margen | Apache-2.0 [V] |

Formato GGUF cuantizado. Se descargan de Hugging Face en la primera ejecución, con su hash verificado. Que la descarga sea gratis y sin cuenta se confirma en la prueba 6. [H]

## Perfiles de equipo (tamaños y velocidades se miden en la prueba 1)
| Perfil | Equipo | Modelo de respuestas |
|---|---|---|
| Alto | GPU con 8 GB o más | Qwen3.5 de 4B a 9B |
| Medio | GPU de 4 a 8 GB, o 16 GB de RAM | Qwen3.5 de 2B |
| Liviano | 8 GB de RAM sin GPU | Qwen3.5 de 0.8B o 2B, y vista 2D |
Kaizu elige solo; no hay selector manual. Antes de descargar muestra el tamaño y pide permiso. El modelo se descarga de la memoria tras unos minutos sin uso.

## Preguntas con citas
1. Búsqueda híbrida: palabras (FTS5, BM25) y significado (vectores), unidas con Reciprocal Rank Fusion.
2. Reordenar los mejores resultados con el reranker si el perfil lo permite. [PoC]
3. Si el mejor resultado no pasa un umbral, no se llama al modelo: "No lo encuentro en tus documentos". El umbral se calibra en la prueba 4.
4. El modelo recibe solo los fragmentos numerados y responde citando sus números; Kaizu convierte cada número en "documento, página" con un enlace al lector.
5. Una cita que no corresponde a un fragmento entregado se descarta y se avisa.

## Propuesta de conceptos y tarjetas
- Por capítulo, con un tope (por ejemplo 12) para no llenar el universo de ruido.
- Salida en JSON validado contra un esquema (gramática del motor cuando esté disponible). Si no valida, se reintenta una vez y si no, se marca el error.
- Cada concepto lleva los fragmentos que lo respaldan. Nada entra al universo sin tu aprobación.

## Cola de trabajos
Un solo trabajo de IA a la vez, con prioridad: tu pregunta va antes que la importación en segundo plano. Se puede pausar y reanudar.
