@echo off
setlocal
title Push MarcoCraft Render Server Update
cd /d "%~dp0"

set "MSG=%*"
if "%MSG%"=="" set "MSG=Update MarcoCraft realtime server"

git add -A
git diff --cached --quiet
if not errorlevel 1 (
  echo No file changes to commit.
  pause
  exit /b 0
)

git commit -m "%MSG%"
if errorlevel 1 (
  echo Commit failed.
  pause
  exit /b 1
)

git push
if errorlevel 1 (
  echo Push failed.
  pause
  exit /b 1
)

echo.
echo Pushed. Render should auto-deploy this commit.
pause
