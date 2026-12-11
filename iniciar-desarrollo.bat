@echo off
setlocal
cd /d "%~dp0"

rem Modo desarrollo: recarga en vivo al editar el codigo (arranca mas lento).
echo Iniciando AcroScanner en modo desarrollo en http://localhost:5173
echo Pulsa Ctrl+C para detener el servidor.
echo.

call npm run dev -- --open
pause
