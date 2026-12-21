# Appele par fabrique.cmd : attend que l'outil reponde, ouvre la page de suivi et la fabrique,
# puis garde le PC eveille (sans toucher aux reglages d'alimentation) tant que l'outil repond.
# -Ensemble : combien de fabriques a la fois (1 a 4) ; 0 = le nombre mesure par le banc de vitesse.
param([int]$Port = 8733, [string]$Graine = "1", [int]$Ensemble = 0)
$base = "http://localhost:$Port"
function Repond { try { Invoke-WebRequest "$base/api/openems" -UseBasicParsing -TimeoutSec 5 | Out-Null; $true } catch { $false } }
# le premier lancement telecharge l'outil et mesure la vitesse du poste : jusqu'a 10 minutes
for ($i = 0; $i -lt 120 -and -not (Repond); $i++) { Start-Sleep -Seconds 5 }
if (-not (Repond)) { Write-Host "[!] L'outil ne repond pas sur $base : ouvrir a la main $base/?salve=fabrique&cartes=300"; exit 1 }
Start-Process "$base/suivi.html"
# Attendre la fin du banc : une simulation lancee pendant qu'il mesure l'interromprait.
Write-Host "  Mesure de la vitesse du PC (2 a 4 minutes), puis la fabrique demarre..."
$fils = $null
for ($i = 0; $i -lt 120; $i++) {
  Start-Sleep -Seconds 5
  try { $fils = (Invoke-RestMethod "$base/api/openems" -TimeoutSec 5).fils } catch { continue }
  if (-not $fils.banc_tache) { break }
}
if ($Ensemble -lt 1) { $Ensemble = [Math]::Max(1, [int]$fils.ensemble_meilleur) }
# une page par simulation, chacune sa graine : jamais les memes cartes
for ($i = 1; $i -le $Ensemble; $i++) { Start-Process "$base/?salve=fabrique&cartes=300&graine=$Graine$i"; Start-Sleep -Seconds 3 }
Write-Host ""
Write-Host "  Fabrique lancee, $Ensemble simulation(s) a la fois. Suivi : $base/suivi.html"
Write-Host "  Pour arreter : bouton Arreter de chaque page de fabrique, puis fermer cette fenetre."
Write-Host ""
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED : pas de mise en veille tant que ce processus le demande
Add-Type -Namespace Fabrique -Name Veille -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[Fabrique.Veille]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null
while (Repond) { Start-Sleep -Seconds 60 }
