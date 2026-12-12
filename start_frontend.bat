@echo off
setlocal
echo ===================================================
echo Starting SignBridge Universal Frontend (React Vite)...
echo ===================================================
cd /d "%~dp0frontend"

netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo [INFO] Port 5173 is already listening. SignBridge Frontend is already active at http://127.0.0.1:5173/
    pause
    exit /b 0
)

npm run dev -- --host --port 5173
if errorlevel 1 (
    echo [ERROR] Failed to start SignBridge Frontend. Ensure dependencies are installed: npm install
)
pause
