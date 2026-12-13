@echo off
setlocal enabledelayedexpansion

echo ===============================================================
echo     Antigravity Mission Control Dashboard Launcher (:8765)
echo ===============================================================
echo.

cd /d d:\Antigravitypj

set PYTHON_EXE=C:\Users\baom8\miniconda3\python.exe
if not exist "%PYTHON_EXE%" (
    set PYTHON_EXE=python
)

echo [*] Starting Unified FastAPI Mission Control on http://localhost:8765 ...
start "Antigravity Mission Control Daemon (:8765)" cmd /k "%PYTHON_EXE% -m uvicorn orchestrator.api_server:app --host 127.0.0.1 --port 8765"

timeout /t 2 /nobreak >nul

echo [*] Launching browser to Mission Control UI...
start http://localhost:8765

echo.
echo ===============================================================
echo  Mission Control is active!
echo  - Unified Web UI & API: http://localhost:8765
echo  - Live WebSocket:       ws://localhost:8765/ws/stream
echo  Press any key to close this launcher window...
echo ===============================================================
pause >nul
