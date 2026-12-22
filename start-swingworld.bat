@echo off
title Swingworld
cd /d "%~dp0"
echo Startar Swingworld (observer + spel)...
call npm start -- --open
if errorlevel 1 (
  echo.
  echo Swingworld avslutades med ett fel.
  pause
)
