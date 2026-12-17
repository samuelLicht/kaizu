# Pruebas de concepto 4 y 5: respuestas con citas y propuesta de conceptos.
#
# Usa lo que dejó la prueba 1 en C:\kaizu-pruebas (llama.cpp y los modelos), así que
# corre primero poc\1-motor\probar-motor.ps1. Necesita Node.js (el mismo que usa Kaizu).
#
# Uso, en PowerShell desde la raíz del repo:
#   powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1
#   powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1 -Modelo 4b
#   powershell -ExecutionPolicy Bypass -File poc\4-5-ia\probar-ia.ps1 -Modelo 2b -SoloCpu

param(
    [string]$Dir = (Join-Path $env:SystemDrive 'kaizu-pruebas'),
    [ValidateSet('9b', '4b', '2b')]
    [string]$Modelo = '9b',
    [switch]$SoloCpu
)

$ErrorActionPreference = 'Stop'
$Aqui = Split-Path -Parent $MyInvocation.MyCommand.Path

$Archivos = @{
    '9b' = 'Qwen3.5-9B-Q4_K_M.gguf'
    '4b' = 'Qwen3.5-4B-Q4_K_M.gguf'
    '2b' = 'Qwen3.5-2B-Q4_K_M.gguf'
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'No encontré Node.js. Es el mismo que usas para compilar Kaizu; ábrelo desde esa terminal.'
}
$carpeta = if ($SoloCpu) { 'llama-cpu' } else { 'llama-vulkan' }
$exe = Get-ChildItem -Path (Join-Path $Dir $carpeta) -Recurse -Filter 'llama-server.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { throw "No encontré llama.cpp en $Dir\$carpeta. Corre primero la prueba 1." }
$chatModelo = Join-Path $Dir "modelos\$($Archivos[$Modelo])"
$vecModelo = Join-Path $Dir 'modelos\Qwen3-Embedding-0.6B-Q8_0.gguf'
foreach ($m in $chatModelo, $vecModelo) {
    if (-not (Test-Path $m)) { throw "Falta $m. Corre primero la prueba 1 (sin -Sin9B si quieres el de 9B)." }
}

$gpu = if ($SoloCpu) { '-ngl 0' } else { '-ngl 99' }
function Start-Motor([string]$Argumentos, $Nombre) {
    $log = Join-Path $Dir "log-ia-$Nombre.txt"
    Start-Process -FilePath $exe.FullName -ArgumentList $Argumentos -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError "$log.err"
}
function Wait-Motor($Url, $Proceso) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt 300) {
        try { Invoke-RestMethod -Uri $Url -TimeoutSec 2 | Out-Null; return } catch { }
        if ($Proceso.HasExited) { throw "El motor se cerró al arrancar. Revisa los log-ia-*.txt en $Dir" }
        Start-Sleep -Milliseconds 300
    }
    throw "El motor no respondió en 5 minutos. Revisa los log-ia-*.txt en $Dir"
}

Write-Host "Arrancando el motor con Qwen3.5 $Modelo $(if ($SoloCpu) { 'solo con CPU' } else { 'con la tarjeta de video' })..." -ForegroundColor Cyan
$chat = Start-Motor "-m `"$chatModelo`" --host 127.0.0.1 --port 8090 -c 8192 $gpu" 'chat'
$vec = Start-Motor "-m `"$vecModelo`" --host 127.0.0.1 --port 8091 --embedding --pooling last -c 8192 -ub 8192 $gpu" 'vectores'
try {
    Wait-Motor 'http://127.0.0.1:8090/health' $chat
    Wait-Motor 'http://127.0.0.1:8091/health' $vec
    Push-Location $Aqui
    try {
        Write-Host "`n== Prueba 4: respuestas con citas" -ForegroundColor Cyan
        node respuestas.mjs
        if ($LASTEXITCODE -ne 0) { throw 'La prueba 4 falló.' }
        Write-Host "`n== Prueba 5: propuesta de conceptos" -ForegroundColor Cyan
        node conceptos.mjs
        if ($LASTEXITCODE -ne 0) { throw 'La prueba 5 falló.' }
    } finally {
        Pop-Location
    }
} finally {
    foreach ($p in $chat, $vec) { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } }
}

$sufijo = "$Modelo$(if ($SoloCpu) { '-cpu' } else { '' })"
foreach ($n in 'respuestas', 'conceptos') {
    $origen = Join-Path $Aqui "resultados-$n.txt"
    if (Test-Path $origen) { Move-Item -Force $origen (Join-Path $Aqui "resultados-$n-$sufijo.txt") }
}
Write-Host "`nListo. Mándame los archivos resultados-*-$sufijo.txt de la carpeta poc\4-5-ia." -ForegroundColor Green
