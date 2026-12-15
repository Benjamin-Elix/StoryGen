@echo off
chcp 65001 >nul
title StoryGen – installer bildegenerator for skjermkortet
cd /d "%~dp0gpu"

echo.
echo  Dette installerer en lokal bildegenerator (Stable Diffusion XL) som bruker NVIDIA-skjermkortet ditt.
echo  Den laster ned ca. 7 GB én gang (PyTorch + bildemodell) til mappen gpu\.
echo  Til slutt kan du også installere lyd-AI-en (stemningslyd og lydeffekter, ca. 11 GB til).
echo  Krever et NVIDIA-skjermkort med minst 8 GB minne.
echo.
pause

set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo Python mangler. Installer Python 3.10 eller nyere fra https://www.python.org/downloads/
  echo Husk å krysse av for "Add python.exe to PATH" under installasjonen.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Lager eget Python-miljø i gpu\.venv ...
  %PY% -m venv .venv
  if errorlevel 1 goto fail
)
set "VPY=.venv\Scripts\python.exe"

echo.
echo [1/4] Installerer PyTorch med CUDA ...
"%VPY%" -m pip install --upgrade pip
"%VPY%" -m pip install torch --index-url https://download.pytorch.org/whl/cu128
if errorlevel 1 goto fail

echo.
echo [2/4] Installerer diffusers og resten ...
"%VPY%" -m pip install -r requirements.txt
if errorlevel 1 goto fail

echo.
echo [3/4] Laster ned bildemodellen og lager to testbilder (tar noen minutter første gang) ...
"%VPY%" server.py --selftest
if errorlevel 1 goto fail

echo.
echo [4/4] Lyd-AI (MOSS-SoundEffect, lisens Apache-2.0): bakgrunnslyd og lydeffekter som passer til scenene.
echo  Laster ned ca. 11 GB. Kan hoppes over – da får videoene bare musikk.
choice /C JN /M "Installere lyd-AI-en nå"
if errorlevel 2 goto done
"%VPY%" server.py --soundtest
if errorlevel 1 (
  echo  Lyd-AI-en virket ikke. Bildene virker likevel – videoene får bare musikk.
) else (
  echo  Testlydene ligger i gpu\soundtest.wav og gpu\soundtest-sfx.wav.
)

:done
echo.
echo  Ferdig! Testbildene ligger i gpu\selftest-0.jpg og gpu\selftest-1.jpg.
echo  Start StoryGen med start.bat – bildene (og lyden) lages nå på skjermkortet.
pause
exit /b 0

:fail
echo.
echo  Noe gikk galt under installasjonen. Se meldingene over.
echo  StoryGen fungerer fortsatt, men bruker da gratis nett-AI til bildene.
pause
exit /b 1
