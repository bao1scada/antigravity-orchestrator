@echo off
setlocal
set "PYTHON_EXE=C:\Users\baom8\miniconda3\python.exe"
if not exist "%PYTHON_EXE%" (
    set "PYTHON_EXE=python"
)
set "PYTHONPATH=d:\Antigravitypj;%PYTHONPATH%"
"%PYTHON_EXE%" -m orchestrator.cli %*
exit /b %ERRORLEVEL%
