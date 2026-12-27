@echo off
rem One-time setup on a new machine; safe to run again.  setup.cmd [/uninstall] [/purge] [/check]
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup.ps1" %*
echo.
pause
