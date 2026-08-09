@echo off
setlocal EnableExtensions EnableDelayedExpansion
title MarcoCraft Render Server - GitHub Setup

cd /d "%~dp0"

echo.
echo =====================================================
echo  MarcoCraft Render.com Realtime Server - GitHub Setup
echo =====================================================
echo.
echo This will create/push:
echo   marcocraft-render-server
echo.
echo It will NOT deploy anything until you approve it in Render.
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed.
  echo Installing Git with winget...
  winget install --id Git.Git -e --source winget
  echo.
  echo Git was installed. Close this window, then run this file again.
  pause
  exit /b 1
)

where gh >nul 2>nul
if errorlevel 1 (
  echo GitHub CLI is not installed.
  echo Installing GitHub CLI with winget...
  winget install --id GitHub.cli -e --source winget
  echo.
  echo GitHub CLI was installed. Close this window, then run this file again.
  pause
  exit /b 1
)

gh auth status >nul 2>nul
if errorlevel 1 (
  echo.
  echo GitHub needs you to sign in once.
  echo A browser sign-in will open.
  gh auth login --web --git-protocol https
  if errorlevel 1 (
    echo GitHub login failed.
    pause
    exit /b 1
  )
)

for /f "delims=" %%U in ('gh api user --jq .login') do set "GHUSER=%%U"

if "%GHUSER%"=="" (
  echo Could not determine your GitHub username.
  pause
  exit /b 1
)

echo.
echo GitHub account: %GHUSER%

if not exist ".git" (
  git init -b main
)

git config user.name "%GHUSER%"
git config user.email "%GHUSER%@users.noreply.github.com"

git add -A

git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Initial MarcoCraft realtime server"
)

gh repo view "%GHUSER%/marcocraft-render-server" >nul 2>nul
if errorlevel 1 (
  echo.
  echo Creating GitHub repository...
  gh repo create "%GHUSER%/marcocraft-render-server" --public --source . --remote origin --push
  if errorlevel 1 (
    echo Failed to create/push the GitHub repository.
    pause
    exit /b 1
  )
) else (
  echo.
  echo Repository already exists. Updating it...
  git remote get-url origin >nul 2>nul
  if errorlevel 1 (
    git remote add origin "https://github.com/%GHUSER%/marcocraft-render-server.git"
  )
  git branch -M main
  git push -u origin main
  if errorlevel 1 (
    echo Push failed.
    pause
    exit /b 1
  )
)

echo.
echo GitHub repo is ready:
echo https://github.com/%GHUSER%/marcocraft-render-server
echo.
echo Opening Render's deploy page.
echo IMPORTANT: Make sure the browser is signed into the DIFFERENT Render account you want.
echo.

start "" "https://render.com/deploy?repo=https://github.com/%GHUSER%/marcocraft-render-server"

echo When Render opens, review the Blueprint and approve/deploy it.
echo.
pause
