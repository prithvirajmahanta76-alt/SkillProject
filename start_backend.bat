@echo off
setlocal
echo ===================================================
echo Starting SignBridge Universal Backend (FastAPI)...
echo ===================================================
cd /d "%~dp0backend"

set "PYTHON_BIN=python"
if exist ".venv\Scripts\python.exe" (
    set "PYTHON_BIN=.venv\Scripts\python.exe"
)

netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo [INFO] Port 8000 is already listening. SignBridge Backend is already active at http://127.0.0.1:8000
    echo [INFO] Open http://127.0.0.1:8000/docs to inspect API endpoints, or stop the existing process first to restart.
    pause
    exit /b 0
)

"%PYTHON_BIN%" -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir app --reload-exclude "*.db*" --reload-exclude "*.pkl" --reload-exclude "*.json"
if errorlevel 1 (
    echo [ERROR] Failed to start SignBridge Backend. Ensure Python dependencies are installed: pip install -r requirements.txt
)
pause
