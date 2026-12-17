# Prueba de concepto 1: motor de IA para Kaizu.
#
# Compara llama.cpp (llama-server) contra Ollama portable con los mismos modelos GGUF:
# tamaño instalado, arranque, velocidad con GPU y solo CPU, chat y vectores a la vez,
# y memoria antes y después de cerrar el motor.
#
# Todo se guarda en C:\kaizu-pruebas (sin tildes ni espacios, para que ningún motor
# tropiece con la ruta). Al terminar puedes borrar esa carpeta completa.
#
# Uso, en PowerShell desde la raíz del repo:
#   powershell -ExecutionPolicy Bypass -File poc\1-motor\probar-motor.ps1

param(
    [string]$Dir = (Join-Path $env:SystemDrive 'kaizu-pruebas'),
    [switch]$SinOllama,
    [switch]$Sin9B
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Modelos = @{
    '9b'    = @{ Archivo = 'Qwen3.5-9B-Q4_K_M.gguf'; Url = 'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/main/Qwen3.5-9B-Q4_K_M.gguf'; Sha = '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8' }
    '4b'    = @{ Archivo = 'Qwen3.5-4B-Q4_K_M.gguf'; Url = 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf'; Sha = '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4' }
    '2b'    = @{ Archivo = 'Qwen3.5-2B-Q4_K_M.gguf'; Url = 'https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf'; Sha = 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223' }
    'embed' = @{ Archivo = 'Qwen3-Embedding-0.6B-Q8_0.gguf'; Url = 'https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/main/Qwen3-Embedding-0.6B-Q8_0.gguf'; Sha = '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439' }
}

# Texto fijo en español para medir la lectura del prompt y la escritura.
$Prompt = @'
La normalización de bases de datos es un proceso que organiza las tablas para reducir la redundancia y evitar anomalías al insertar, actualizar o borrar datos. La primera forma normal exige que cada columna tenga valores atómicos y que no haya grupos repetidos. La segunda forma normal pide que, además, todos los atributos que no forman parte de la clave dependan de la clave completa y no solo de una parte de ella, algo que importa cuando la clave es compuesta. La tercera forma normal elimina las dependencias transitivas: ningún atributo que no sea clave debe depender de otro atributo que tampoco lo sea. Existen formas más estrictas, como la forma normal de Boyce-Codd, que exige que todo determinante sea una clave candidata. En la práctica, muchos diseños se detienen en la tercera forma normal y luego desnormalizan de forma controlada para ganar velocidad en consultas de lectura frecuentes.

Explica con tus palabras, en un párrafo, qué problema resuelve la tercera forma normal y da un ejemplo con una tabla de estudiantes y programas académicos.
'@

$Resultados = New-Object System.Collections.Generic.List[object]

function Write-Paso($Texto) { Write-Host "`n== $Texto" -ForegroundColor Cyan }

function Get-Tamano($Ruta) {
    $s = (Get-ChildItem -Path $Ruta -Recurse -File | Measure-Object -Property Length -Sum).Sum
    if (-not $s) { return 0 }
    return [math]::Round($s / 1MB, 1)
}

function Get-Vram {
    $smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
    if (-not $smi) { return $null }
    $v = & $smi.Source --query-gpu=memory.used --format=csv,noheader,nounits 2>$null | Select-Object -First 1
    if ($v) { return [int]$v.Trim() }
    return $null
}

# Descarga con reanudación (curl.exe viene con Windows) y verificación SHA-256.
function Get-Archivo($Url, $Destino, $Sha) {
    if (Test-Path $Destino) {
        if (-not $Sha) { return }
        if ((Get-FileHash $Destino -Algorithm SHA256).Hash -eq $Sha) { return }
        Remove-Item $Destino
    }
    $parcial = "$Destino.parcial"
    & curl.exe -L --fail --retry 3 --retry-delay 5 -C - -o $parcial $Url
    if ($LASTEXITCODE -ne 0) { throw "Falló la descarga de $Url (curl salió con $LASTEXITCODE)" }
    if ($Sha) {
        $h = (Get-FileHash $parcial -Algorithm SHA256).Hash
        if ($h -ne $Sha) {
            Remove-Item $parcial
            throw "El hash de $(Split-Path $Destino -Leaf) no coincide: esperaba $Sha y llegó $h"
        }
    }
    Move-Item -Force $parcial $Destino
}

function Get-Lanzamiento($Repo, $Patron) {
    $h = @{ 'User-Agent' = 'kaizu-pruebas' }
    $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers $h
    $a = $rel.assets | Where-Object { $_.name -match $Patron } | Select-Object -First 1
    # Algunos proyectos publican un "latest" que solo apunta a la versión nocturna
    # (nightly-tag.txt). En ese caso se busca el archivo en los lanzamientos recientes.
    if (-not $a) {
        $lista = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases?per_page=30" -Headers $h
        foreach ($r in $lista) {
            if ($r.draft) { continue }
            $x = $r.assets | Where-Object { $_.name -match $Patron } | Select-Object -First 1
            if ($x) { $rel = $r; $a = $x; break }
        }
    }
    if (-not $a) {
        Write-Host "Archivos de $Repo $($rel.tag_name):"
        $rel.assets | ForEach-Object { Write-Host "  $($_.name)" }
        throw "No encontré un archivo que coincida con '$Patron'. Mándame la lista de arriba."
    }
    $sha = $null
    if ($a.digest -and $a.digest -match '^sha256:(.+)$') { $sha = $Matches[1] }
    return [pscustomobject]@{ Tag = $rel.tag_name; Nombre = $a.name; Url = $a.browser_download_url; Sha = $sha }
}

function Install-Zip($Repo, $Patron, $Carpeta) {
    $destino = Join-Path $Dir $Carpeta
    if (-not (Test-Path $destino)) {
        $l = Get-Lanzamiento $Repo $Patron
        Write-Host "Descargando $($l.Nombre) ($($l.Tag))"
        $zip = Join-Path $Dir $l.Nombre
        Get-Archivo $l.Url $zip $l.Sha
        Expand-Archive -Path $zip -DestinationPath $destino -Force
        Remove-Item $zip
        Set-Content -Path (Join-Path $destino 'VERSION.txt') -Value $l.Tag
    }
    return $destino
}

function Wait-Url($Url, $Proceso, $Log, $Segundos = 240) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $Segundos) {
        try {
            Invoke-RestMethod -Uri $Url -TimeoutSec 2 | Out-Null
            return [math]::Round($sw.Elapsed.TotalSeconds, 1)
        } catch { }
        if ($Proceso.HasExited) { throw "El motor se cerró al arrancar. Revisa $Log" }
        Start-Sleep -Milliseconds 250
    }
    throw "El motor no respondió en $Segundos s. Revisa $Log"
}

function Start-Motor($Exe, [string]$Argumentos, $Nombre) {
    $log = Join-Path $Dir "log-$Nombre.txt"
    $err = Join-Path $Dir "log-$Nombre-err.txt"
    return @{
        Proceso = Start-Process -FilePath $Exe -ArgumentList $Argumentos -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $err
        Log     = $err
    }
}

function Stop-Motor($Motor) {
    $p = $Motor.Proceso
    $pico = 0
    try { $p.Refresh(); $pico = [math]::Round($p.PeakWorkingSet64 / 1MB) } catch { }
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force; $p.WaitForExit(15000) | Out-Null }
    Start-Sleep -Seconds 2
    return $pico
}

function Add-Resultado($Motor, $Modelo, $Modo, $Arranque, $LecturaTs, $EscrituraTs, $RamMb, $VramAntes, $VramDurante, $VramDespues) {
    $Resultados.Add([pscustomobject]@{
        Motor          = $Motor
        Modelo         = $Modelo
        Modo           = $Modo
        Arranque_s     = $Arranque
        Lectura_tok_s  = $LecturaTs
        Escritura_tok_s = $EscrituraTs
        RAM_pico_MB    = $RamMb
        VRAM_antes_MB  = $VramAntes
        VRAM_usada_MB  = $(if ($null -ne $VramDurante -and $null -ne $VramAntes) { $VramDurante - $VramAntes } else { $null })
        VRAM_liberada  = $(if ($null -ne $VramDespues -and $null -ne $VramAntes) { [math]::Abs($VramDespues - $VramAntes) -lt 200 } else { $null })
    }) | Out-Null
}

function Test-Llama($Exe, $Clave, $Modo, [string]$Extra) {
    $m = Join-Path $Dir "modelos\$($Modelos[$Clave].Archivo)"
    $vAntes = Get-Vram
    $motor = Start-Motor $Exe "-m `"$m`" --host 127.0.0.1 --port 8090 -c 4096 $Extra" "llama-$Clave-$Modo"
    $arranque = Wait-Url 'http://127.0.0.1:8090/health' $motor.Proceso $motor.Log
    $cuerpo = @{ prompt = $Prompt; n_predict = 256; cache_prompt = $false; temperature = 0.2 } | ConvertTo-Json
    $null = Invoke-RestMethod -Uri 'http://127.0.0.1:8090/completion' -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) -ContentType 'application/json; charset=utf-8'
    $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8090/completion' -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) -ContentType 'application/json; charset=utf-8'
    $vDurante = Get-Vram
    $ram = Stop-Motor $motor
    Add-Resultado 'llama.cpp' $Clave $Modo $arranque ([math]::Round($r.timings.prompt_per_second, 1)) ([math]::Round($r.timings.predicted_per_second, 1)) $ram $vAntes $vDurante (Get-Vram)
}

function Test-ChatYVectores($Exe, $Clave) {
    Write-Paso "llama.cpp: chat ($Clave) y vectores al mismo tiempo"
    $m = Join-Path $Dir "modelos\$($Modelos[$Clave].Archivo)"
    $e = Join-Path $Dir "modelos\$($Modelos['embed'].Archivo)"
    $chat = Start-Motor $Exe "-m `"$m`" --host 127.0.0.1 --port 8090 -c 4096 -ngl 99" 'llama-chat'
    $vec = Start-Motor $Exe "-m `"$e`" --host 127.0.0.1 --port 8091 --embedding --pooling last -ngl 99" 'llama-vectores'
    Wait-Url 'http://127.0.0.1:8090/health' $chat.Proceso $chat.Log | Out-Null
    Wait-Url 'http://127.0.0.1:8091/health' $vec.Proceso $vec.Log | Out-Null
    $cuerpo = @{ prompt = $Prompt; n_predict = 256; cache_prompt = $false } | ConvertTo-Json
    $job = Start-Job -ScriptBlock {
        param($b)
        Invoke-RestMethod -Uri 'http://127.0.0.1:8090/completion' -Method Post -Body $b -ContentType 'application/json; charset=utf-8'
    } -ArgumentList (, [Text.Encoding]::UTF8.GetBytes($cuerpo))
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $n = 0
    while ($job.State -eq 'Running' -and $n -lt 50) {
        $b = @{ input = "Fragmento de prueba número $n sobre normalización de bases de datos." } | ConvertTo-Json
        $null = Invoke-RestMethod -Uri 'http://127.0.0.1:8091/v1/embeddings' -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($b)) -ContentType 'application/json; charset=utf-8'
        $n++
    }
    $r = Receive-Job -Job $job -Wait
    Remove-Job $job
    $vDurante = Get-Vram
    Stop-Motor $chat | Out-Null
    Stop-Motor $vec | Out-Null
    $script:Concurrencia = [pscustomobject]@{
        Vectores_hechos      = $n
        Vectores_por_segundo = [math]::Round($n / [math]::Max($sw.Elapsed.TotalSeconds, 0.1), 1)
        Escritura_tok_s      = [math]::Round($r.timings.predicted_per_second, 1)
        VRAM_total_MB        = $vDurante
    }
}

function Test-Ollama($Exe, $Clave, $Modo, $NumGpu) {
    $env:OLLAMA_HOST = '127.0.0.1:11500'
    $env:OLLAMA_MODELS = Join-Path $Dir 'ollama-modelos'
    $nombre = "kaizu-$Clave"
    $vAntes = Get-Vram
    $motor = Start-Motor $Exe 'serve' "ollama-$Clave-$Modo"
    $arranque = Wait-Url 'http://127.0.0.1:11500/api/version' $motor.Proceso $motor.Log
    $lista = Invoke-RestMethod -Uri 'http://127.0.0.1:11500/api/tags'
    if (-not ($lista.models | Where-Object { $_.name -like "$nombre*" })) {
        $mf = Join-Path $Dir "Modelfile-$Clave"
        Set-Content -Path $mf -Value "FROM $(Join-Path $Dir "modelos\$($Modelos[$Clave].Archivo)")" -Encoding ASCII
        & $Exe create $nombre -f $mf
        if ($LASTEXITCODE -ne 0) { throw "Ollama no pudo importar $($Modelos[$Clave].Archivo)" }
    }
    $opciones = @{ num_predict = 256; temperature = 0.2; num_ctx = 4096 }
    if ($null -ne $NumGpu) { $opciones.num_gpu = $NumGpu }
    $cuerpo = @{ model = $nombre; prompt = $Prompt; raw = $true; stream = $false; options = $opciones } | ConvertTo-Json -Depth 4
    $r1 = Invoke-RestMethod -Uri 'http://127.0.0.1:11500/api/generate' -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) -ContentType 'application/json; charset=utf-8'
    $r = Invoke-RestMethod -Uri 'http://127.0.0.1:11500/api/generate' -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) -ContentType 'application/json; charset=utf-8'
    $vDurante = Get-Vram
    # Ollama corre el modelo en un proceso hijo: se cierra el servidor y se mide la RAM del sistema.
    $ram = Stop-Motor $motor
    Get-Process -Name 'ollama*' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$Dir*" } | Stop-Process -Force
    Start-Sleep -Seconds 2
    $arranqueTotal = [math]::Round($arranque + ($r1.load_duration / 1e9), 1)
    $lectura = $null
    if ($r.prompt_eval_duration -gt 0) { $lectura = [math]::Round($r.prompt_eval_count / ($r.prompt_eval_duration / 1e9), 1) }
    Add-Resultado 'Ollama' $Clave $Modo $arranqueTotal $lectura ([math]::Round($r.eval_count / ($r.eval_duration / 1e9), 1)) $ram $vAntes $vDurante (Get-Vram)
}

# ---------------------------------------------------------------------------

New-Item -ItemType Directory -Force -Path $Dir, (Join-Path $Dir 'modelos') | Out-Null
Write-Host "Carpeta de la prueba: $Dir"

$claves = @('4b', '2b', 'embed')
if (-not $Sin9B) { $claves = @('9b') + $claves }

Write-Paso 'Descarga de modelos con verificación de hash'
# Prueba de reanudación: baja 20 MB del modelo de vectores, corta y sigue desde ahí.
$embedDestino = Join-Path $Dir "modelos\$($Modelos['embed'].Archivo)"
$Reanudacion = 'ya estaba descargado'
if (-not (Test-Path $embedDestino)) {
    & curl.exe -L --fail -r 0-20971519 -o "$embedDestino.parcial" $Modelos['embed'].Url
    if ($LASTEXITCODE -ne 0) { throw 'No pude bajar el primer tramo del modelo de vectores' }
    Get-Archivo $Modelos['embed'].Url $embedDestino $Modelos['embed'].Sha
    $Reanudacion = 'ok: cortada a los 20 MB, reanudada y con hash correcto'
}
foreach ($c in $claves) {
    $d = Join-Path $Dir "modelos\$($Modelos[$c].Archivo)"
    Write-Host "Modelo $($Modelos[$c].Archivo)"
    Get-Archivo $Modelos[$c].Url $d $Modelos[$c].Sha
}

Write-Paso 'Descarga de motores'
$llamaVk = Install-Zip 'ggml-org/llama.cpp' 'bin-win-vulkan-x64\.zip$' 'llama-vulkan'
$llamaCpu = Install-Zip 'ggml-org/llama.cpp' 'bin-win-cpu-x64\.zip$' 'llama-cpu'
$exeVk = (Get-ChildItem -Path $llamaVk -Recurse -Filter 'llama-server.exe' | Select-Object -First 1).FullName
$exeCpu = (Get-ChildItem -Path $llamaCpu -Recurse -Filter 'llama-server.exe' | Select-Object -First 1).FullName
$Tamanos = [ordered]@{
    'llama.cpp Vulkan (MB)' = Get-Tamano $llamaVk
    'llama.cpp CPU (MB)'    = Get-Tamano $llamaCpu
}
$exeOllama = $null
if (-not $SinOllama) {
    $ollama = Install-Zip 'ollama/ollama' '^ollama-windows-amd64\.zip$' 'ollama'
    $exeOllama = (Get-ChildItem -Path $ollama -Recurse -Filter 'ollama.exe' | Select-Object -First 1).FullName
    $Tamanos['Ollama portable (MB)'] = Get-Tamano $ollama
}

$grandes = @('4b')
if (-not $Sin9B) { $grandes = @('9b') + $grandes }

foreach ($c in $grandes) {
    Write-Paso "llama.cpp con GPU (Vulkan): $c"
    Test-Llama $exeVk $c 'GPU' '-ngl 99'
}
foreach ($c in @('4b', '2b')) {
    Write-Paso "llama.cpp solo CPU: $c"
    Test-Llama $exeCpu $c 'CPU' ''
}
$script:Concurrencia = $null
Test-ChatYVectores $exeVk $grandes[0]

if ($exeOllama) {
    foreach ($c in $grandes) {
        Write-Paso "Ollama con GPU: $c"
        Test-Ollama $exeOllama $c 'GPU' $null
    }
    foreach ($c in @('4b', '2b')) {
        Write-Paso "Ollama solo CPU: $c"
        Test-Ollama $exeOllama $c 'CPU' 0
    }
}

# ---------------------------------------------------------------------------

$equipo = [pscustomobject]@{
    CPU     = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
    RAM_GB  = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
    GPU     = ((Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join ', ')
    Windows = (Get-CimInstance Win32_OperatingSystem).Caption
}

$salida = Join-Path $PSScriptRoot 'resultados.txt'
$texto = @()
$texto += 'Kaizu, prueba 1: motor de IA'
$texto += "Fecha: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
$texto += ($equipo | Format-List | Out-String).Trim()
$texto += ''
$texto += 'Tamaño instalado'
$texto += ($Tamanos.GetEnumerator() | ForEach-Object { "  $($_.Key): $($_.Value)" })
$texto += ''
$texto += "Descarga reanudable con hash: $Reanudacion"
$texto += ''
$texto += ($Resultados | Format-Table -AutoSize | Out-String -Width 200).Trim()
$texto += ''
if ($script:Concurrencia) {
    $texto += 'Chat y vectores a la vez (llama.cpp)'
    $texto += ($script:Concurrencia | Format-List | Out-String).Trim()
}
$texto | Set-Content -Path $salida -Encoding UTF8
$Resultados | ConvertTo-Json | Set-Content -Path (Join-Path $PSScriptRoot 'resultados.json') -Encoding UTF8

Write-Paso 'Listo'
Get-Content $salida
Write-Host "`nResultados guardados en $salida" -ForegroundColor Green
Write-Host "Cuando termines, puedes borrar $Dir para liberar espacio." -ForegroundColor Green
