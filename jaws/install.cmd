@echo off
rem Installs JAWDE's JAWS scripts for the Claude desktop app. The work is in install.ps1, beside this file.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
exit /b %errorlevel%
