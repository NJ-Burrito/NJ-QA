@echo off
rem Fallback launcher: same as NJ-QA.exe without the single-instance check.
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\launch.ps1"
