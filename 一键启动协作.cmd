@echo off
setlocal
title AuditLens Review
chcp 65001 >nul
set "PATH=%USERPROFILE%\.local\bin;%PATH%"
powershell.exe -NoProfile -File "%~dp0scripts\start.ps1" -AskDeepSeek
if errorlevel 1 pause
