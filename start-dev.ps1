<#
.SYNOPSIS
    Starts the FastAPI AI service, Express backend, and React Vite frontend for local development.
#>

$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot
$AiDir = Join-Path $ProjectRoot "ai-service"
$BackendDir = Join-Path $ProjectRoot "backend"
$FrontendDir = Join-Path $ProjectRoot "frontend"
$LogsDir = Join-Path $ProjectRoot "logs"
$PidFile = Join-Path $ProjectRoot ".dev-pids.json"

function Resolve-NodeBin {
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd) { return (Split-Path $cmd.Source -Parent) }
    $localNode = Join-Path $env:LOCALAPPDATA "Programs\nodejs"
    if (Test-Path (Join-Path $localNode "node.exe")) {
        $env:PATH = "$localNode;$env:PATH"
        return $localNode
    }
    return $null
}

function Test-PortListening([int]$Port) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return $null -ne $conn
}

function Test-PlaceholderValue([string]$FilePath, [string]$KeyName) {
    if (-not (Test-Path $FilePath)) { return $true }
    foreach ($line in Get-Content $FilePath) {
        $t = $line.Trim()
        if ($t -match "^$KeyName=(.*)$") {
            $val = $Matches[1].Trim()
            if (-not $val -or $val -match '(?i)(replace-with|YOUR_|your-|changeme|<username>|<password>|<cluster>)') {
                return $true
            }
            return $false
        }
    }
    return $true
}

Write-Host "=== DocuMind RAG Local Development Launcher ===" -ForegroundColor Cyan

# Check prerequisites
$NodeBin = Resolve-NodeBin
if (-not $NodeBin) {
    Write-Error "Node.js was not found. Install Node.js v20+ LTS or add it to PATH."
    exit 1
}

$PythonExe = Join-Path $AiDir ".venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    Write-Error "Python virtual environment not found at ai-service\.venv. Run setup first."
    exit 1
}

foreach ($reqPath in @(
    (Join-Path $BackendDir "node_modules"),
    (Join-Path $FrontendDir "node_modules"),
    (Join-Path $BackendDir ".env"),
    (Join-Path $AiDir ".env"),
    (Join-Path $FrontendDir ".env")
)) {
    if (-not (Test-Path $reqPath)) {
        Write-Error "Missing required path: $reqPath"
        exit 1
    }
}

$mongoMissing = Test-PlaceholderValue (Join-Path $BackendDir ".env") "MONGODB_URI"
$geminiMissing = Test-PlaceholderValue (Join-Path $AiDir ".env") "GEMINI_API_KEY"

if ($mongoMissing) {
    Write-Warning "MONGODB_URI in backend/.env and ai-service/.env still uses a placeholder. Express will exit until a real Atlas URI is configured."
}
if ($geminiMissing) {
    Write-Warning "GEMINI_API_KEY in ai-service/.env still uses a placeholder. Embeddings and AI answers will return 503 until configured."
}

New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
$started = @()
if (Test-Path $PidFile) {
    try {
        $existing = Get-Content $PidFile -Raw | ConvertFrom-Json
        foreach ($entry in $existing) {
            if (Get-Process -Id $entry.pid -ErrorAction SilentlyContinue) {
                $started += $entry
            }
        }
    } catch {}
}

# 1. Start FastAPI AI Service (port 8000)
if (Test-PortListening 8000) {
    Write-Host "[FastAPI] Port 8000 is already listening; skipping duplicate launch." -ForegroundColor Yellow
} else {
    $aiOut = Join-Path $LogsDir "ai-service.out.log"
    $aiErr = Join-Path $LogsDir "ai-service.err.log"
    $aiProc = Start-Process -FilePath $PythonExe `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
        -WorkingDirectory $AiDir `
        -RedirectStandardOutput $aiOut `
        -RedirectStandardError $aiErr `
        -PassThru -WindowStyle Hidden
    $started += [PSCustomObject]@{ name = "ai-service"; pid = $aiProc.Id; port = 8000 }
    Write-Host "[FastAPI] Started on http://127.0.0.1:8000 (PID $($aiProc.Id))" -ForegroundColor Green
}

# 2. Start Express Backend (port 5000)
if (Test-PortListening 5000) {
    Write-Host "[Express] Port 5000 is already listening; skipping duplicate launch." -ForegroundColor Yellow
} elseif ($mongoMissing) {
    Write-Host "[Express] Skipped starting Express on port 5000 because MONGODB_URI is not configured yet." -ForegroundColor Yellow
} else {
    $exOut = Join-Path $LogsDir "backend.out.log"
    $exErr = Join-Path $LogsDir "backend.err.log"
    $exProc = Start-Process -FilePath (Join-Path $NodeBin "node.exe") `
        -ArgumentList "src/server.js" `
        -WorkingDirectory $BackendDir `
        -RedirectStandardOutput $exOut `
        -RedirectStandardError $exErr `
        -PassThru -WindowStyle Hidden
    $started += [PSCustomObject]@{ name = "backend"; pid = $exProc.Id; port = 5000 }
    Write-Host "[Express] Started on http://localhost:5000 (PID $($exProc.Id))" -ForegroundColor Green
}

# 3. Start React Vite Frontend (port 5173)
if (Test-PortListening 5173) {
    Write-Host "[Frontend] Port 5173 is already listening; skipping duplicate launch." -ForegroundColor Yellow
} else {
    $feOut = Join-Path $LogsDir "frontend.out.log"
    $feErr = Join-Path $LogsDir "frontend.err.log"
    $feProc = Start-Process -FilePath (Join-Path $NodeBin "node.exe") `
        -ArgumentList "node_modules/vite/bin/vite.js", "--host", "localhost", "--port", "5173" `
        -WorkingDirectory $FrontendDir `
        -RedirectStandardOutput $feOut `
        -RedirectStandardError $feErr `
        -PassThru -WindowStyle Hidden
    $started += [PSCustomObject]@{ name = "frontend"; pid = $feProc.Id; port = 5173 }
    Write-Host "[Frontend] Started on http://localhost:5173 (PID $($feProc.Id))" -ForegroundColor Green
}

$started | ConvertTo-Json | Set-Content -Path $PidFile -Encoding UTF8

Start-Sleep -Seconds 2
Write-Host ""
Write-Host "Application URL : http://localhost:5173" -ForegroundColor Cyan
Write-Host "Service logs    : $LogsDir" -ForegroundColor Gray
Write-Host "To stop         : .\stop-dev.ps1" -ForegroundColor Gray
