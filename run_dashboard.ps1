# PowerShell Launcher for Antigravity Mission Control Dashboard
# Run with: powershell -ExecutionPolicy Bypass -File .\run_dashboard.ps1

Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host "     Antigravity Mission Control Dashboard Launcher (:8765)    " -ForegroundColor Cyan
Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host ""

Set-Location "d:\Antigravitypj"

$pythonExe = "C:\Users\baom8\miniconda3\python.exe"
if (-not (Test-Path $pythonExe)) {
    $pythonExe = "python"
}

Write-Host "[*] Starting Unified FastAPI Mission Control on http://localhost:8765..." -ForegroundColor Green
Start-Process "cmd.exe" -ArgumentList "/k `"$pythonExe -m uvicorn orchestrator.api_server:app --host 127.0.0.1 --port 8765`""

Start-Sleep -Seconds 2

Write-Host "[*] Launching browser to http://localhost:8765..." -ForegroundColor Yellow
Start-Process "http://localhost:8765"

Write-Host ""
Write-Host "===============================================================" -ForegroundColor Cyan
Write-Host " Mission Control is active!" -ForegroundColor Cyan
Write-Host " - Unified Web UI & API: http://localhost:8765" -ForegroundColor Gray
Write-Host " - Live WebSocket:       ws://localhost:8765/ws/stream" -ForegroundColor Gray
Write-Host "===============================================================" -ForegroundColor Cyan
