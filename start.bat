@echo off
chcp 65001 >nul
title StoryGen Studio
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js mangler. Installer det fra https://nodejs.org og start på nytt.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installerer StoryGen første gang – det tar et minutt ...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Installasjonen feilet. Se meldingene over.
    pause
    exit /b 1
  )
)

rem Nye pakker etter en oppdatering (stemmene trenger onnxruntime).
if not exist node_modules\onnxruntime-node (
  echo Henter nye pakker til de naturlige stemmene ...
  call npm install --no-audit --no-fund
)

echo Starter StoryGen Studio – nettleseren åpnes av seg selv.
echo Lukk dette vinduet eller trykk Ctrl+C for å stoppe.
node server\index.js --open
pause
