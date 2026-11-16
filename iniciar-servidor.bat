@echo off
setlocal
title Panaderia POS - Servidor
cd /d "%~dp0"

if not exist "backend\dist\index.js" (
  echo Compilando el sistema...
  call npm run build
  if errorlevel 1 (
    echo.
    echo ERROR: no se pudo compilar el sistema.
    pause
    exit /b 1
  )
)

echo Iniciando Panaderia POS...
echo No cierres esta ventana mientras la panaderia este abierta.
echo.
call npm start

echo.
echo El servidor se detuvo.
pause
