@echo off
setlocal
title My AI Agent - Windows Companion

echo ================================================
echo   My AI Agent v2.0 - Windows Companion Launcher
echo ================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    echo Download Python 3.11+ from https://www.python.org/downloads/
    echo IMPORTANT: Check "Add python.exe to PATH" during installation.
    pause
    exit /b 1
)

if not exist ".venv" (
    echo [1/3] Creating virtual environment (.venv)...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Could not create virtual environment.
        pause
        exit /b 1
    )
)

call ".venv\Scripts\activate.bat"

echo [2/3] Checking and installing dependencies...
python -m pip install --upgrade pip >nul
python -m pip install -r requirements.txt
if errorlevel 1 (
    echo.
    echo [NOTE] If PyAudio failed to install, run:
    echo   pip install pipwin ^&^& pipwin install pyaudio
    pause
    exit /b 1
)

echo [3/3] Starting My AI Agent Desktop Companion...
python desktop_app.py

pause
