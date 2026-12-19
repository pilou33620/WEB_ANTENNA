@echo off
rem FABRIQUE DE DONNEES, a double-cliquer (Windows) : demarre l'outil, ouvre la page de suivi
rem et la fabrique, et garde le PC eveille tant que l'outil tourne.
rem Le journal est ecrit dans donnees\ de ce depot : pour rapporter les resultats, il suffit
rem de committer et pousser donnees\journal-simulations.jsonl (voir donnees\LISEZMOI.md).
cd /d "%~dp0"
rem openEMS : le dossier openEMS\ du depot, C:\openEMS, ou le PATH (le serveur cherche dans cet ordre)
set SOLVEUR=
if exist openEMS\openEMS.exe set SOLVEUR=1
if exist C:\openEMS\openEMS.exe set SOLVEUR=1
where openEMS >nul 2>nul && set SOLVEUR=1
if not defined SOLVEUR (
  echo.
  echo [!] openEMS introuvable : ni openEMS\openEMS.exe dans ce depot, ni C:\openEMS, ni le PATH.
  echo     Telecharger l'archive Windows 64 bits sur https://github.com/thliebig/openEMS-project/releases
  echo     et l'extraire dans un dossier openEMS\ a cote de index.html ^(voir README, "Installation d'openEMS"^).
  echo.
  pause
  exit /b 1
)
if not exist donnees mkdir donnees
rem une graine differente a chaque lancement : jamais deux fois les memes cartes
set GRAINE=%RANDOM%%RANDOM%
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -File scripts\fabrique.ps1 -Port 8733 -Graine %GRAINE%
call demarrer_WEB_ANTENNA.cmd --port 8733 --sans-navigateur --projets "%~dp0donnees"
