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
echo.

rem Sirve la version compilada y abre el navegador apenas responde.
rem Si el codigo cambio, la compila una sola vez antes de abrir.
node scripts\serve.mjs
pause
