@echo off
rem Copies the program from the share to this PC, runs it, brings the report back.
setlocal
set "SRC=%~dp0Bootsektor"
if not defined BOOTSEKTOR_ZIEL set "BOOTSEKTOR_ZIEL=%USERPROFILE%\Bootsektor"
set "DST=%BOOTSEKTOR_ZIEL%"
title Bootsektor
echo Bootsektor wird auf diesen PC kopiert.
echo Beim ersten Mal dauert das etwa eine Minute. Bitte dieses Fenster offen lassen.
robocopy "%SRC%" "%DST%" /E /MT:16 /R:2 /W:2 /XD "%SRC%\daten" /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto copyfail
if not exist "%DST%\Bootsektor.exe" goto copyfail
echo Programm laeuft. Beenden: COIN und Maennchen 3 Sekunden halten, oder F10.
start "" /wait /d "%DST%" "%DST%\Bootsektor.exe" %*
if not exist "%~dp0Berichte" mkdir "%~dp0Berichte"
if exist "%DST%\Pruefbericht.txt" copy /y "%DST%\Pruefbericht.txt" "%~dp0Berichte\" >nul
if exist "%DST%\daten\protokoll.txt" copy /y "%DST%\daten\protokoll.txt" "%~dp0Berichte\" >nul
exit /b 0
:copyfail
echo.
echo Kopieren fehlgeschlagen. Laeuft Bootsektor noch? Ist das Netzlaufwerk verbunden?
pause
exit /b 1
