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
rem combien de simulations a la fois : A = le PC mesure et choisit (sans reponse, au bout de 15 s)
echo.
echo   Combien de simulations a la fois ?  A = automatique (le PC mesure), ou 1, 2, 3, 4
choice /C A1234 /T 15 /D A /M "  Votre choix"
set /a ENSEMBLE=%errorlevel%-1
if %ENSEMBLE% LSS 0 set ENSEMBLE=0
if %ENSEMBLE% GTR 4 set ENSEMBLE=0
rem le banc de vitesse du demarrage mesure alors aussi plusieurs calculs ensemble
set WEB_ANTENNA_FABRIQUE=1
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -File scripts\fabrique.ps1 -Port 8733 -Graine %GRAINE% -Ensemble %ENSEMBLE%
call demarrer_WEB_ANTENNA.cmd --port 8733 --sans-navigateur --projets "%~dp0donnees"
