# Appele par fabrique.cmd : attend que l'outil reponde, ouvre la page de suivi et la fabrique,
# puis garde le PC eveille (sans toucher aux reglages d'alimentation) tant que l'outil repond.
param([int]$Port = 8733, [string]$Graine = "1")
$base = "http://localhost:$Port"
function Repond { try { Invoke-WebRequest "$base/api/openems" -UseBasicParsing -TimeoutSec 5 | Out-Null; $true } catch { $false } }
# le premier lancement telecharge l'outil et mesure la vitesse du poste : jusqu'a 10 minutes
for ($i = 0; $i -lt 120 -and -not (Repond); $i++) { Start-Sleep -Seconds 5 }
if (-not (Repond)) { Write-Host "[!] L'outil ne repond pas sur $base : ouvrir a la main $base/?salve=fabrique&cartes=300"; exit 1 }
Start-Process "$base/suivi.html"
Start-Process "$base/?salve=fabrique&cartes=300&graine=$Graine"
Write-Host ""
Write-Host "  Fabrique lancee. Suivi : $base/suivi.html"
Write-Host "  Pour arreter : bouton Arreter de la page, puis fermer cette fenetre."
Write-Host ""
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED : pas de mise en veille tant que ce processus le demande
Add-Type -Namespace Fabrique -Name Veille -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[Fabrique.Veille]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null
while (Repond) { Start-Sleep -Seconds 60 }
