@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js was not found. SillyTavern needs it too: https://nodejs.org & pause & exit /b 1)
node tools\helper.mjs install %1
pause
