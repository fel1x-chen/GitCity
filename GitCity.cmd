@echo off
cd /d "%~dp0"
python -B server.py --open --port 0
if errorlevel 1 pause
