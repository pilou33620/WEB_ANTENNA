@echo off
rem openEMS avec le moteur rapide, pour WEB_ANTENNA sous Windows : a double-cliquer, outil ferme.
rem Le telecharge depuis GitHub (publication "openems", compilee par .github/workflows/openems.yml)
rem et le met dans openEMS\. L'openEMS deja la n'est pas efface : il devient openEMS-ancien-1.
rem Pour y revenir : supprimer openEMS\ et renommer openEMS-ancien-1 en openEMS.
setlocal
cd /d "%~dp0.."
set SOURCE=https://github.com/pilou33620/WEB_ANTENNA/releases/download/openems
rem une autre adresse en argument : la verification automatique installe ce qu'elle vient de compiler
if not "%~1"=="" set SOURCE=%~1
set NOM=openEMS-windows-x86_64.zip
if exist openEMS-neuf rmdir /s /q openEMS-neuf
mkdir openEMS-neuf || goto echec
echo   Telechargement d'openEMS (moteur rapide)...
curl -fsSL -o openEMS-neuf\archive.zip "%SOURCE%/%NOM%" || goto echec
curl -fsSL -o openEMS-neuf\empreinte "%SOURCE%/%NOM%.sha256" || goto echec
rem l'archive doit avoir l'empreinte SHA-256 publiee avec elle : tronquee ou alteree en route, elle est refusee
set ATTENDU=
set /p ATTENDU=<openEMS-neuf\empreinte
set RECU=
for /f "skip=1 delims=" %%h in ('certutil -hashfile openEMS-neuf\archive.zip SHA256') do if not defined RECU set RECU=%%h
set RECU=%RECU: =%
if /i not "%RECU%"=="%ATTENDU%" (
  echo   [!] Empreinte de l'archive incorrecte : archive refusee.
  goto echec
)
tar -xf openEMS-neuf\archive.zip -C openEMS-neuf || goto echec
rem il doit demarrer sur CE poste avant de prendre la place de l'autre
openEMS-neuf\openEMS\openEMS.exe 2>&1 | findstr /c:"cpu:" >nul || (
  echo   [!] Le nouvel openEMS ne demarre pas sur ce poste.
  goto echec
)
if not exist openEMS goto poser
set N=1
:libre
if exist openEMS-ancien-%N% (
  set /a N+=1
  goto libre
)
ren openEMS openEMS-ancien-%N% || (
  echo   [!] openEMS est en cours d'usage : fermez WEB_ANTENNA, puis relancez ce script.
  goto echec
)
echo   L'ancien openEMS est garde dans openEMS-ancien-%N%
:poser
move openEMS-neuf\openEMS openEMS >nul || goto echec
rmdir /s /q openEMS-neuf
echo.
echo   openEMS est installe. Relancez WEB_ANTENNA, puis cochez "Moteur rapide d'openEMS"
echo   sous "Fils de calcul".
echo.
if "%~1"=="" pause
exit /b 0
:echec
if exist openEMS-neuf rmdir /s /q openEMS-neuf
echo [X] Installation impossible : l'openEMS du poste n'a pas change.
if "%~1"=="" pause
exit /b 1
