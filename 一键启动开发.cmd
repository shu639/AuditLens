@echo off
setlocal
title AuditLens Dev
chcp 65001 >nul
set "PATH=%USERPROFILE%\.local\bin;%PATH%"
where node.exe >nul 2>&1
if errorlevel 1 (
    echo AuditLens requires Node.js 24. Please install it and retry.
    pause
    exit /b 1
)
node.exe "%~dp0scripts\dev.mjs" %*
if errorlevel 1 (
    echo.
    pause
    exit /b 1
)
