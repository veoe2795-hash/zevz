@echo off
setlocal
title Build My AI Agent Windows EXE

echo ==================================================
echo   My AI Agent - PyInstaller Windows EXE Builder
echo ==================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    echo Download Python 3.11+ from https://www.python.org/downloads/
    echo IMPORTANT: Check "Add python.exe to PATH" during installation.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\activate.bat" (
    echo [1/4] Creating virtual environment...
    python -m venv .venv
)

call ".venv\Scripts\activate.bat"

echo [2/4] Installing dependencies and PyInstaller...
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install pyinstaller

echo [3/4] Compiling MyAIAgent.exe (standalone, bundles Python runtime)...
pyinstaller --noconfirm --clean ^
  --name "MyAIAgent" ^
  --windowed ^
  --onedir ^
  --collect-all customtkinter ^
  --collect-all speech_recognition ^
  --hidden-import keyring.backends.Windows ^
  --hidden-import pyttsx3.drivers ^
  --hidden-import pyttsx3.drivers.sapi5 ^
  --hidden-import pyautogui ^
  --hidden-import pystray ^
  --add-data "config.example.json;." ^
  --add-data "zeva_robot_spec.json;." ^
  --add-data "README-HINDI.md;." ^
  --add-data "assets;assets" ^
  desktop_app.py

if errorlevel 1 (
    echo [ERROR] Build failed. Review the error messages above.
    pause
    exit /b 1
)

if not exist "dist\MyAIAgent\MyAIAgent.exe" (
    echo [ERROR] Expected EXE was not produced at dist\MyAIAgent\MyAIAgent.exe
    pause
    exit /b 1
)

echo.
echo [4/4] Success! Your EXE is ready at: dist\MyAIAgent\MyAIAgent.exe
echo.
echo To build the Windows Installer (MyAIAgentSetup.exe):
echo   1. Install Inno Setup 6 from https://jrsoftware.org/isinfo.php
echo   2. Open installer.iss in Inno Setup and click Compile.
echo   3. Upload Output\MyAIAgentSetup.exe to your website public\downloads\ folder.
echo.
pause
