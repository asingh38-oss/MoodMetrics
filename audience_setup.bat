@echo off
setlocal EnableDelayedExpansion
title MoodMetrics Setup

echo.
echo  ============================================
echo   MoodMetrics -- Audience Setup
echo  ============================================
echo.

:: ---- check python ----
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  Python not found.
    echo  Install Python 3.10+ from https://python.org/downloads
    echo  Make sure to check "Add Python to PATH" during install.
    echo.
    pause
    exit /b 1
)

:: ---- check git ----
git --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  Git not found.
    echo  Install Git from https://git-scm.com/download/win
    echo.
    pause
    exit /b 1
)

:: ---- clone or update the repo ----
set REPO_URL=https://github.com/asingh38-oss/MoodMetrics.git
set REPO_DIR=%USERPROFILE%\MoodMetrics

if exist "%REPO_DIR%\.git" (
    echo  Updating MoodMetrics...
    cd /d "%REPO_DIR%"
    git pull origin main --quiet
) else (
    echo  Downloading MoodMetrics...
    git clone %REPO_URL% "%REPO_DIR%" --quiet
    cd /d "%REPO_DIR%"
)

:: ---- write .env if it doesn't exist ----
:: fill in the token below before distributing this file to your audience
if not exist ".env" (
    echo  Creating .env...
    (
        echo GITHUB_TOKEN=FILL_IN_BEFORE_DISTRIBUTING
        echo GITHUB_USER=asingh38-oss
        echo GITHUB_REPO=MoodMetrics
    ) > .env
)

:: ---- install python deps ----
echo.
echo  Installing Python dependencies (this may take a minute on first run)...
pip install -r requirements_client.txt --quiet --exists-action i

if %errorlevel% neq 0 (
    echo.
    echo  Dependency install failed. Try running this as Administrator.
    pause
    exit /b 1
)

:: ---- launch the GUI ----
echo.
echo  Launching MoodMetrics...
python audience_gui.py

pause
