@echo off
setlocal EnableDelayedExpansion
title Deploy Local a GitHub - Bingo de Nochebuena
cd /d "%~dp0\.."

echo ============================================================
echo   DEPLOY LOCAL A GITHUB - BINGO DE NOCHEBUENA
echo ============================================================
echo Carpeta: %CD%
echo.

echo [1/4] Comprobando repositorio Git...
where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] No se encontro Git instalado en el sistema.
  goto :end
)
if not exist ".git" (
  echo [ERROR] No existe un repositorio .git en esta carpeta.
  goto :end
)

set "BRANCH="
for /f "delims=" %%b in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "BRANCH=%%b"
if not defined BRANCH set "BRANCH=main"
set "REMOTE_URL="
for /f "delims=" %%r in ('git remote get-url origin 2^>nul') do set "REMOTE_URL=%%r"
if not defined REMOTE_URL set "REMOTE_URL=sin_remoto_origin"

echo       Rama actual : %BRANCH%
echo       Repositorio : %REMOTE_URL%
echo.

echo [2/4] Revisando cambios pendientes...
git status -s
set "HAS_CHANGES="
for /f "delims=" %%i in ('git status --porcelain') do set "HAS_CHANGES=1"

if not defined HAS_CHANGES (
  echo.
  echo ------------------------------------------------------------
  echo   RESUMEN: No hay cambios pendientes por subir.
  echo   Tu repositorio local ya esta al dia.
  echo ------------------------------------------------------------
  goto :end
)

echo.
:ask_msg
set "COMMIT_MSG="
set /p "COMMIT_MSG=Escribe el comentario del commit (Ctrl+C para cancelar): "
if not defined COMMIT_MSG (
  echo [AVISO] El comentario no puede estar vacio.
  goto ask_msg
)

echo.
echo [3/4] Preparando archivos (git add .) y creando commit...
git add .
if errorlevel 1 (
  echo [ERROR] Fallo al ejecutar: git add .
  goto :end
)

git commit -m "!COMMIT_MSG!"
if errorlevel 1 (
  echo [ERROR] Fallo al ejecutar: git commit.
  goto :end
)

set "COMMIT_HASH="
for /f "delims=" %%h in ('git rev-parse --short HEAD 2^>nul') do set "COMMIT_HASH=%%h"

echo.
echo [4/4] Subiendo cambios a GitHub (origin/%BRANCH%)...
git rev-parse --abbrev-ref --symbolic-full-name @{u} >nul 2>&1
if errorlevel 1 (
  git push -u origin %BRANCH%
) else (
  git push
)

if errorlevel 1 (
  echo.
  echo ------------------------------------------------------------
  echo   RESUMEN: Se creo el commit %COMMIT_HASH%, pero fallo git push.
  echo   Revisa tu conexion o credenciales de GitHub.
  echo ------------------------------------------------------------
  goto :end
)

echo.
echo ============================================================
echo   RESUMEN DEL DEPLOY COMPLETADO
echo ============================================================
echo   Estado     : Subido correctamente a GitHub
echo   Rama       : %BRANCH%
echo   Commit     : %COMMIT_HASH%
echo   Comentario : !COMMIT_MSG!
echo   Destino    : %REMOTE_URL%
echo   Detalle de archivos:
git show --stat --oneline -n 1 HEAD
echo ============================================================

:end
echo.
pause
endlocal
