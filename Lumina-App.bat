@echo off
title Lumina EPUB Reader
cd /d "%~dp0"

:: Check if server is responding on 8085
curl.exe -s -I "http://localhost:8085/index.html" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Starting Lumina local server...
    start /b python server.py >nul 2>&1
    timeout /t 2 /nobreak >nul
)

:: Try to launch in native standalone app mode via Edge or Chrome
start msedge --app=http://localhost:8085/index.html 2>nul
if %ERRORLEVEL% NEQ 0 (
    start chrome --app=http://localhost:8085/index.html 2>nul
    if %ERRORLEVEL% NEQ 0 (
        start http://localhost:8085/index.html
    )
)
exit
