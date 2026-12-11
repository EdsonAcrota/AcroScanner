@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js no esta instalado o no esta en PATH.
  echo Instala Node.js 20 o superior desde https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias por primera vez...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Fallo npm install.
    pause
    exit /b 1
  )
)

echo Iniciando AcroScanner en http://localhost:5173
echo Pulsa Ctrl+C para detener el servidor.
echo.

if not defined ACROSCANNER_NO_BROWSER (
  start "" cmd /c "timeout /t 4 >nul & start http://localhost:5173"
)

call npm run dev
pause
