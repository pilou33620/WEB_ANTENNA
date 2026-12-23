@echo off
rem L'openEMS de WEB_ANTENNA sous Windows, moteur rapide compris. A double-cliquer, outil ferme :
rem le demarrage ne l'appelle pas ("auto" = sans pause, pour la verification de GitHub).
rem Poste d'entreprise : demander d'abord l'accord du service informatique.
rem Si openEMS\version.txt n'est pas la version de scripts\openems_version.txt, il telecharge celle que
rem GitHub a compilee (publication "openems", .github/workflows/openems.yml) et la met dans openEMS\.
rem L'openEMS deja la n'est pas efface : il devient openEMS-ancien-1. Pour y revenir : supprimer
rem openEMS\, renommer openEMS-ancien-1 en openEMS et y creer un fichier garder.txt.
setlocal
cd /d "%~dp0.."
set AUTO=%~1
set SOURCE=https://github.com/pilou33620/WEB_ANTENNA/releases/download/openems
rem une autre adresse : la verification automatique installe ce qu'elle vient de compiler
if defined OPENEMS_SOURCE set SOURCE=%OPENEMS_SOURCE%
set NOM=openEMS-windows-x86_64.zip
set VOULU=
set /p VOULU=<scripts\openems_version.txt
set ICI=
if exist openEMS\version.txt set /p ICI=<openEMS\version.txt
if "%ICI%"=="%VOULU%" (
  if not defined AUTO echo   openEMS est deja a jour.
  goto fin
)
if defined AUTO if exist openEMS\garder.txt goto fin
echo   Mise a jour d'openEMS disponible.
if exist openEMS-neuf rmdir /s /q openEMS-neuf
mkdir openEMS-neuf || goto echec
curl -fsSL --connect-timeout 10 -o openEMS-neuf\version "%SOURCE%/%NOM%.version" || goto echec
set LA=
set /p LA=<openEMS-neuf\version
if not "%LA%"=="%VOULU%" (
  echo   GitHub la compile encore : elle s'installera a un prochain demarrage.
  rmdir /s /q openEMS-neuf
  goto fin
)
echo   Telechargement et installation...
curl -fsSL --connect-timeout 10 -o openEMS-neuf\archive.zip "%SOURCE%/%NOM%" || goto echec
curl -fsSL --connect-timeout 10 -o openEMS-neuf\empreinte "%SOURCE%/%NOM%.sha256" || goto echec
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
  echo   [!] openEMS est en cours d'usage : fermez WEB_ANTENNA, puis relancez.
  goto echec
)
echo   L'ancien openEMS est garde dans openEMS-ancien-%N%
:poser
move openEMS-neuf\openEMS openEMS >nul || goto echec
rmdir /s /q openEMS-neuf
echo   openEMS est a jour.
:fin
if not defined AUTO pause
exit /b 0
:echec
if exist openEMS-neuf rmdir /s /q openEMS-neuf
echo   [!] openEMS n'a pas ete mis a jour : celui du poste reste en place.
if not defined AUTO pause
exit /b 1
