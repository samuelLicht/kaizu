# 03 · IA y búsqueda

## Modelos
| Uso | Modelo | Licencia |
|---|---|---|
| Respuestas, conceptos, tarjetas | Qwen3.5 (tamaño según el equipo) | Apache-2.0 [V] |
| Vectores | Qwen3-Embedding-0.6B (1024 dimensiones) | Apache-2.0 [V] |
| Reordenar resultados (opcional) | Qwen3-Reranker-0.6B, solo en equipos con margen | Apache-2.0 [V] |

Formato GGUF cuantizado. Se descargan de Hugging Face, sin cuenta, solo cuando pulsas el botón que muestra el tamaño total. Cada archivo tiene su SHA-256 fijo en el código; si no coincide, se borra.

## Motor
llama-server de llama.cpp (MIT), en su versión Vulkan si hay tarjeta de video o en la de solo procesador si no. Kaizu busca la compilación más reciente (las que llama.cpp publica como b12887, b12888…) en los lanzamientos de GitHub de ggml-org/llama.cpp, toma el zip de Windows que corresponde y lo acepta solo si GitHub publica su SHA-256 y el archivo coincide. Las descargas usan el curl que trae Windows y siguen donde quedaron si se cortan.

Corren dos procesos en 127.0.0.1, en puertos libres al azar y con una clave nueva en cada arranque: uno para vectores y otro para respuestas. Se apagan tras 10 minutos sin uso y al cerrar Kaizu. Sus registros quedan en la carpeta `ia/registros` de los datos de Kaizu.

## Perfiles de equipo (decisión 026)
| Perfil | Equipo | Modelo de respuestas | Descarga total |
|---|---|---|---|
| Alto | Tarjeta con 8 GB o más | Qwen3.5 9B (Q4_K_M) | 6,4 GB |
| Medio | Tarjeta de 4 a 8 GB | Qwen3.5 4B (Q4_K_M) | 3,4 GB |
| Liviano | Sin tarjeta compatible | Qwen3.5 2B (Q4_K_M), con contexto de 4096 | 1,9 GB |
Kaizu elige solo; no hay selector manual. Antes de descargar muestra el tamaño y pide permiso. El modelo se descarga de la memoria tras unos minutos sin uso.

## Preguntas con citas
1. Búsqueda híbrida: palabras (FTS5, BM25) y significado (vectores, comparados uno a uno en Rust, decisión 029), 20 candidatos de cada lado unidos con Reciprocal Rank Fusion (k = 60).
2. Reordenar los mejores resultados con el reranker si el perfil lo permite. [más adelante]
3. Al modelo van los 3 mejores fragmentos. No hay umbral: si no tienen la respuesta, el modelo responde "No lo encuentro en tus documentos" (decisión 021).
4. El modelo recibe solo los fragmentos numerados y responde citando sus números; Kaizu convierte cada número en "documento, página" con un enlace al lector.
5. Una cita que no corresponde a un fragmento entregado se descarta y se avisa.

## Propuesta de conceptos y tarjetas
- Por partes: cada capítulo principal, partido en trozos si no cabe en el contexto del modelo (unos 16 000 caracteres con 9B y 4B, 6 000 con 2B). Cada fragmento va numerado con su página.
- Tope de conceptos por parte (entre 2 y 6) para que un documento quede cerca de 48 estrellas y no se llene el universo de ruido.
- Cada parte devuelve también un resumen corto, que arma la guía Resumen.
- Se trabaja en segundo plano, un documento a la vez; el avance se guarda por parte, así que se puede pausar o cerrar Kaizu y seguir después.
- Salida en JSON validado contra un esquema (gramática del motor cuando esté disponible). Si no valida, se reintenta una vez y si no, se marca el error.
- Cada concepto lleva los fragmentos que lo respaldan. Nada entra al universo sin tu aprobación.

## Cola de trabajos
Un solo trabajo de IA a la vez, con prioridad: tu pregunta va antes que la importación en segundo plano. Se puede pausar y reanudar.
