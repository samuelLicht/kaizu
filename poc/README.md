# Pruebas de concepto

Esta rama (`pruebas`) guarda las pruebas que se hacen antes de construir las fases con IA. Lo que mide cada una y cuándo pasa está en [docs/08-PRUEBAS_DE_CONCEPTO.md](../docs/08-PRUEBAS_DE_CONCEPTO.md), con los resultados que ya hay.

Todo es gratis y sin cuentas. Lo que se descarga queda en `C:\kaizu-pruebas` y se puede borrar entero al terminar.

## Antes de empezar

En la carpeta donde clonaste Kaizu, en PowerShell:

```powershell
git fetch
git switch pruebas
pnpm install
```

Necesitas lo mismo que para compilar Kaizu: Git, Node.js, pnpm y Rust. Deja unos 15 GB libres en el disco C.

## 1. Motor de IA

Compara llama.cpp con Ollama portable usando los mismos modelos, con la tarjeta de video y solo con CPU. Descarga cerca de 11 GB la primera vez (si se corta, vuelve a correrlo y sigue donde iba).

```powershell
powershell -ExecutionPolicy Bypass -File poc\1-motor\probar-motor.ps1
```

Para algo más rápido: `-Sin9B` salta el modelo grande y `-SinOllama` prueba solo llama.cpp.

Al final deja `poc\1-motor\resultados.txt`. Mándamelo.

## 2. Universo con 2.000 estrellas

```powershell
pnpm dev
```

Se abre Kaizu. Presiona Ctrl+K, escribe `prueba` y elige **Prueba: universo con 2.000 estrellas**. Dura unos 40 segundos:

1. Primero calcula las posiciones (la ventana dice qué está haciendo).
2. Gira el universo en 3D durante 15 s.
3. Lo deja quieto 10 s: mientras tanto abre el Administrador de tareas, pestaña Procesos, y mira la columna GPU de Kaizu. Debería quedar cerca de 0 %.
4. Gira la vista 2D durante 10 s.

Cuando diga "Listo", presiona **Copiar resultado** y pégamelo, junto con el porcentaje de GPU que viste en reposo.

## 3. Extracción de PDF y Word

Con los libros de muestra (deben salir 20 de 20 y 3 de 3):

```powershell
cd poc\3-extraccion\pdf
npm install
npm run muestras
cd ..\docx
cargo run --release
cd ..\..\..
```

Lo importante es probar con apuntes tuyos de verdad. Elige un PDF de un libro o de clase y un Word con títulos:

```powershell
cd poc\3-extraccion\pdf
node extraer.mjs "C:\ruta\a\tu\libro.pdf"
cd ..\docx
cargo run --release -- "C:\ruta\a\tus\apuntes.docx"
cd ..\..\..
```

El PDF deja un archivo `.paginas.txt` con 20 páginas al azar. Ábrelo al lado del PDF y mira si cada página dice lo mismo. El Word muestra la lista de títulos; revisa que coincida con el documento. Cuéntame cuántas páginas salieron bien y qué falló.

## 4 y 5. Respuestas con citas y propuesta de conceptos

Usa lo que dejó la prueba 1, así que va después. Corre las tres variantes, una por una:

```powershell
powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1
powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1 -Modelo 4b
powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1 -Modelo 2b -SoloCpu
```

Cada una tarda unos minutos y deja dos archivos `resultados-*.txt` en `poc\4-5-ia`. Mándamelos todos. Los que terminan en `-2b-contenedor` son los que ya medí yo, para comparar.

## 6. Instalador y descarga

Ya está comprobada: el instalador de CI se instaló en tu PC, y la descarga de modelos funciona sin cuenta, se reanuda y verifica el hash. No tienes que hacer nada.

## Al terminar

```powershell
git switch main
Remove-Item -Recurse -Force C:\kaizu-pruebas
```
