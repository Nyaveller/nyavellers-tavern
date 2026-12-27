@echo off
cd /d "%~dp0"
node tools\helper.mjs remove %1
pause
