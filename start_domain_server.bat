@echo off
chcp 65001 >nul
setlocal

REM Eco-loop Campus - server on your own domain, reachable from any network.
REM The domain must already be added to Cloudflare (the free plan is enough).
REM Usage:
REM   start_domain_server.bat                          ask once, later reuse the same addresses
REM   start_domain_server.bat example.com              web = eco.example.com, API = eco-api.example.com
REM   start_domain_server.bat example.com web api      web = web.example.com, API = api.example.com
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_domain_server.ps1" -Domain "%~1" -WebHost "%~2" -ApiHost "%~3"
set "EXIT_CODE=%ERRORLEVEL%"

echo.
pause
exit /b %EXIT_CODE%
