# Prueba 1b: vectores solos y chat con vectores al mismo tiempo, con los motores ya calientes.
#
# En la prueba 1, chat y vectores a la vez salió muy lento (9,5 tok/s y 1,5 vectores/s),
# pero esa medición no calentaba los motores antes: con Vulkan la primera petición
# prepara la tarjeta y tarda mucho más. Esta prueba lo mide bien y compara poner los
# vectores en la tarjeta o en el procesador.
#
# Usa los modelos y motores que dejó probar-motor.ps1 en C:\kaizu-pruebas, así que
# corre esa primero. Tarda unos 3 minutos.
#
# Uso, en PowerShell desde la raíz del repo:
#   powershell -ExecutionPolicy Bypass -File poc\1-motor\probar-vectores.ps1

param(
    [string]$Dir = (Join-Path $env:SystemDrive 'kaizu-pruebas'),
    [ValidateSet('9b', '4b')][string]$Modelo = '9b'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Net.Http

$archivos = @{ '9b' = 'Qwen3.5-9B-Q4_K_M.gguf'; '4b' = 'Qwen3.5-4B-Q4_K_M.gguf' }
$chatGguf = Join-Path $Dir "modelos\$($archivos[$Modelo])"
$vecGguf = Join-Path $Dir 'modelos\Qwen3-Embedding-0.6B-Q8_0.gguf'
foreach ($f in @($chatGguf, $vecGguf)) {
    if (-not (Test-Path $f)) { throw "No encuentro $f. Corre primero poc\1-motor\probar-motor.ps1" }
}
$exeVk = (Get-ChildItem -Path (Join-Path $Dir 'llama-vulkan') -Recurse -Filter 'llama-server.exe' | Select-Object -First 1).FullName
$exeCpu = (Get-ChildItem -Path (Join-Path $Dir 'llama-cpu') -Recurse -Filter 'llama-server.exe' | Select-Object -First 1).FullName
if (-not $exeVk -or -not $exeCpu) { throw 'No encuentro los motores. Corre primero poc\1-motor\probar-motor.ps1' }

$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromMinutes(10)

# Un fragmento del tamaño de los que Kaizu guarda al importar (unas 150 palabras).
$Fragmento = 'La normalización de bases de datos organiza las tablas para reducir la redundancia y evitar anomalías al insertar, actualizar o borrar datos. La primera forma normal exige valores atómicos y ningún grupo repetido. La segunda pide que todo atributo que no es clave dependa de la clave completa, algo que importa cuando la clave es compuesta. La tercera elimina las dependencias transitivas: ningún atributo que no sea clave debe depender de otro que tampoco lo sea. La forma normal de Boyce-Codd exige que todo determinante sea una clave candidata. En la práctica, muchos diseños se quedan en la tercera forma normal y luego desnormalizan de forma controlada para ganar velocidad en las consultas de lectura frecuentes, sobre todo en reportes y tableros.'
$Pregunta = "$Fragmento`n`nExplica con tus palabras, en dos párrafos, qué problema resuelve la tercera forma normal y da un ejemplo con una tabla de estudiantes y programas académicos."

function Write-Paso($Texto) { Write-Host "`n== $Texto" -ForegroundColor Cyan }

function Send-Json($Url, $Objeto) {
    $json = $Objeto | ConvertTo-Json -Depth 5 -Compress
    $c = New-Object System.Net.Http.StringContent($json, [Text.Encoding]::UTF8, 'application/json')
    return $http.PostAsync($Url, $c)
}

function Read-Json($Tarea) {
    $resp = $Tarea.GetAwaiter().GetResult()
    $texto = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if (-not $resp.IsSuccessStatusCode) { throw "El motor respondió $([int]$resp.StatusCode): $texto" }
    return $texto | ConvertFrom-Json
}

function Start-Motor($Exe, [string]$Argumentos, $Nombre, $Puerto) {
    $err = Join-Path $Dir "log-$Nombre-err.txt"
    $p = Start-Process -FilePath $Exe -ArgumentList $Argumentos -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $Dir "log-$Nombre.txt") -RedirectStandardError $err
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt 240) {
        try { $null = $http.GetAsync("http://127.0.0.1:$Puerto/health").GetAwaiter().GetResult().EnsureSuccessStatusCode(); return $p } catch { }
        if ($p.HasExited) { throw "El motor $Nombre se cerró al arrancar. Revisa $err" }
        Start-Sleep -Milliseconds 250
    }
    throw "El motor $Nombre no arrancó en 4 minutos. Revisa $err"
}

function Stop-Motor($p) {
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force; $p.WaitForExit(15000) | Out-Null }
    Start-Sleep -Seconds 2
}

# Manda $Lote fragmentos por petición hasta $Total, o hasta que termine $Mientras.
function Invoke-Vectores($Lote, $Total, $Mientras) {
    $entrada = @(1..$Lote | ForEach-Object { "$_. $Fragmento" })
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $n = 0
    while ($n -lt $Total) {
        if ($Mientras -and $Mientras.IsCompleted) { break }
        $null = Read-Json (Send-Json 'http://127.0.0.1:8091/v1/embeddings' @{ input = $entrada })
        $n += $Lote
    }
    return [pscustomobject]@{ Hechos = $n; PorSegundo = [math]::Round($n / [math]::Max($sw.Elapsed.TotalSeconds, 0.01), 1) }
}

function Invoke-Chat {
    return Send-Json 'http://127.0.0.1:8090/completion' @{ prompt = $Pregunta; n_predict = 400; cache_prompt = $false; temperature = 0.2 }
}

function Get-Escritura($Tarea) {
    $r = Read-Json $Tarea
    return [math]::Round($r.timings.predicted_per_second, 1)
}

$filas = New-Object System.Collections.Generic.List[object]
function Add-Fila($Caso, $Chat, $Vectores) {
    $filas.Add([pscustomobject]@{ Caso = $Caso; Chat_tok_s = $Chat; Vectores_por_s = $Vectores })
}

$vecArgs = "-m `"$vecGguf`" --host 127.0.0.1 --port 8091 --embedding --pooling last -c 8192 -b 8192 -ub 8192"
$chatArgs = "-m `"$chatGguf`" --host 127.0.0.1 --port 8090 -c 4096 -ngl 99"

Write-Paso 'Vectores solos en la tarjeta'
$vec = Start-Motor $exeVk "$vecArgs -ngl 99" 'vec-gpu' 8091
$null = Invoke-Vectores 4 8 $null
$v1 = Invoke-Vectores 1 40 $null
$v16 = Invoke-Vectores 16 160 $null
Add-Fila 'Vectores solos en tarjeta, de a 1' $null $v1.PorSegundo
Add-Fila 'Vectores solos en tarjeta, de a 16' $null $v16.PorSegundo

Write-Paso "Chat ($Modelo) en la tarjeta con vectores en la tarjeta"
$chat = Start-Motor $exeVk $chatArgs 'chat-gpu' 8090
$null = Read-Json (Invoke-Chat)
$solo = Get-Escritura (Invoke-Chat)
Add-Fila "Chat $Modelo solo (tarjeta)" $solo $null
$t = Invoke-Chat
$v = Invoke-Vectores 16 100000 $t
Add-Fila 'Chat y vectores, los dos en tarjeta' (Get-Escritura $t) $v.PorSegundo
Stop-Motor $vec

Write-Paso 'Vectores en el procesador'
$vec = Start-Motor $exeCpu $vecArgs 'vec-cpu' 8091
$null = Invoke-Vectores 4 8 $null
$vc = Invoke-Vectores 16 64 $null
Add-Fila 'Vectores solos en procesador, de a 16' $null $vc.PorSegundo
$t = Invoke-Chat
$v = Invoke-Vectores 16 100000 $t
Add-Fila 'Chat en tarjeta y vectores en procesador' (Get-Escritura $t) $v.PorSegundo
Stop-Motor $vec
Stop-Motor $chat

$salida = Join-Path $PSScriptRoot 'resultados-vectores.txt'
$texto = @()
$texto += 'Kaizu, prueba 1b: vectores y chat a la vez, con motores calientes'
$texto += "Fecha: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
$texto += "Fragmento: unas 150 palabras. Modelo de chat: $Modelo"
$texto += ''
$texto += ($filas | Format-Table -AutoSize | Out-String -Width 200).Trim()
$texto | Set-Content -Path $salida -Encoding UTF8

Write-Paso 'Listo'
Get-Content $salida
Write-Host "`nResultados guardados en $salida" -ForegroundColor Green
