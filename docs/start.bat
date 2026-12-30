@echo off
rem Copies the program from the share to this PC, runs it, brings the report back.
setlocal
set "SRC=%~dp0Virtual Pinball"
if not defined PINBALL_ZIEL set "PINBALL_ZIEL=%USERPROFILE%\Virtual Pinball"
set "DST=%PINBALL_ZIEL%"
rem Up to 0.3.0 the program was called Bootsektor. Take buttons, players and high scores along, once.
set "ALT=%USERPROFILE%\Bootsektor"
title Virtual Pinball
echo Virtual Pinball wird auf diesen PC kopiert.
echo Beim ersten Mal dauert das etwa eine Minute. Bitte dieses Fenster offen lassen.
robocopy "%SRC%" "%DST%" /E /MT:16 /R:2 /W:2 /XD "%SRC%\daten" /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto copyfail
if exist "%DST%\daten\einstellungen.json" goto kept
if not exist "%ALT%\daten\einstellungen.json" goto kept
echo Tasten, Spieler und Bestenliste werden uebernommen.
robocopy "%ALT%\daten" "%DST%\daten" /E /XD "%ALT%\daten\browser" /R:2 /W:2 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto copyfail
if exist "%ALT%\tisch.json" copy /y "%ALT%\tisch.json" "%DST%\" >nul
:kept
if not exist "%DST%\Virtual Pinball.exe" goto copyfail
rem A start file on the desktop, so the share is only needed for updates.
if not defined PINBALL_DESKTOP for /f "usebackq delims=" %%d in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"`) do set "PINBALL_DESKTOP=%%d"
> "%PINBALL_DESKTOP%\Virtual Pinball.bat" echo @echo off
>> "%PINBALL_DESKTOP%\Virtual Pinball.bat" echo start "" /d "%DST%" "%DST%\Virtual Pinball.exe"
echo Auf dem Desktop liegt jetzt "Virtual Pinball.bat" zum Starten.
echo Programm laeuft. Beenden: COIN und Maennchen 3 Sekunden halten, oder F10.
start "" /wait /d "%DST%" "%DST%\Virtual Pinball.exe" %*
if not exist "%~dp0Berichte" mkdir "%~dp0Berichte"
if exist "%DST%\Pruefbericht.txt" copy /y "%DST%\Pruefbericht.txt" "%~dp0Berichte\" >nul
if exist "%DST%\daten\protokoll.txt" copy /y "%DST%\daten\protokoll.txt" "%~dp0Berichte\" >nul
exit /b 0
:copyfail
echo.
echo Kopieren fehlgeschlagen. Laeuft Virtual Pinball noch? Ist das Netzlaufwerk verbunden?
pause
exit /b 1
