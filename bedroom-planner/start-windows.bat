@echo off
REM Double-click to launch the Bedroom Planner on Windows.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
start "" http://localhost:8080
node server.js
