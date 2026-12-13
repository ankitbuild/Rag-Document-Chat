<#
.SYNOPSIS
    Stops only the RAG Document Chat development processes started by start-dev.ps1.
#>

$ErrorActionPreference = "SilentlyContinue"
$ProjectRoot = $PSScriptRoot
$PidFile = Join-Path $ProjectRoot ".dev-pids.json"

if (-not (Test-Path $PidFile)) {
    Write-Host "No active .dev-pids.json file found. Nothing to stop." -ForegroundColor Yellow
    exit 0
}

$entries = Get-Content $PidFile -Raw | ConvertFrom-Json
if ($entries -isnot [System.Array]) {
    $entries = @($entries)
}

foreach ($entry in $entries) {
    if (-not $entry.pid) { continue }
    $proc = Get-Process -Id $entry.pid -ErrorAction SilentlyContinue
    if ($proc -and ($proc.ProcessName -match '^(node|python)$')) {
        & taskkill.exe /PID $entry.pid /T /F | Out-Null
        Write-Host "Stopped $($entry.name) (PID $($entry.pid))" -ForegroundColor Green
    } else {
        Write-Host "Process $($entry.name) (PID $($entry.pid)) is no longer running." -ForegroundColor Gray
    }
}

Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
Write-Host "All tracked development services stopped." -ForegroundColor Cyan
