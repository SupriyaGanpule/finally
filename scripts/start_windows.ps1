# Start FinAlly in Docker (Windows PowerShell). Idempotent.
# Usage: .\scripts\start_windows.ps1 [-Build] [-NoOpen]
param(
    [switch]$Build,
    [switch]$NoOpen,
    [int]$Port = 8000
)
$ErrorActionPreference = 'Stop'

$Image = 'finally'
$Container = 'finally'
$Volume = 'finally-data'
$Url = "http://localhost:$Port"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Error 'Docker is not running. Start Docker Desktop and try again.'
    exit 1
}

if (-not (Test-Path '.env')) {
    Write-Host 'No .env found; copying .env.example (add your OPENROUTER_API_KEY to .env for AI chat).'
    Copy-Item '.env.example' '.env'
}

docker image inspect $Image *> $null
if ($Build -or $LASTEXITCODE -ne 0) {
    Write-Host "Building image '$Image'..."
    docker build -t $Image .
    if ($LASTEXITCODE -ne 0) { Write-Error 'docker build failed'; exit 1 }
}

docker container inspect $Container *> $null
if ($LASTEXITCODE -eq 0) {
    $running = docker container inspect -f '{{.State.Running}}' $Container
    if (-not $Build -and $running -eq 'true') {
        Write-Host "FinAlly is already running at $Url"
        exit 0
    }
    docker rm -f $Container *> $null
}

docker volume create $Volume *> $null
$runOutput = docker run -d --name $Container -p "${Port}:8000" -v "${Volume}:/app/db" --env-file .env --restart unless-stopped $Image 2>&1
if ($LASTEXITCODE -ne 0) {
    docker rm -f $Container *> $null
    Write-Host "docker run failed: $runOutput"
    if ("$runOutput" -match 'port is already allocated') {
        Write-Host "Port $Port is in use by another program. Free it, or pick another port: .\scripts\start_windows.ps1 -Port 8001"
    }
    exit 1
}

Write-Host -NoNewline 'Waiting for FinAlly to become healthy'
for ($i = 0; $i -lt 60; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "$Url/api/health" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) {
            Write-Host ''
            Write-Host "FinAlly is running at $Url"
            if (-not $NoOpen) { Start-Process $Url }
            exit 0
        }
    } catch { }
    Write-Host -NoNewline '.'
    Start-Sleep -Seconds 1
}
Write-Host ''
Write-Error "FinAlly started but did not answer $Url/api/health within 60s. Check: docker logs $Container"
exit 1
