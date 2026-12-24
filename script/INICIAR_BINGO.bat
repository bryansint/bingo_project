@echo off
title Bingo de Nochebuena - Servidor Wi-Fi
cd /d "%~dp0\.."

if not exist "node_modules" (
  echo Instalando dependencias de React y Vite...
  call npm install
)

if not exist "dist\index.html" (
  echo Compilando interfaz React por primera vez...
  call npm run build
)

echo Iniciando servidor de Bingo de Nochebuena en tu red Wi-Fi...
node src\server\index.js --open
pause
