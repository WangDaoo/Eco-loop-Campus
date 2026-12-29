@echo off
chcp 65001 >nul
setlocal

REM Eco-loop Campus - server for phones and computers on the same local network.
REM Usage:
REM   start_lan_server.bat                  find the LAN address automatically
REM   start_lan_server.bat 192.168.1.50     use this LAN address
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_lan_server.ps1" -ServerIp "%~1"
set "EXIT_CODE=%ERRORLEVEL%"

echo.
pause
exit /b %EXIT_CODE%
