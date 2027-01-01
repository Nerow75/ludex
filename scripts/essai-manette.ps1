param([Parameter(Mandatory)][string]$Bibliotheque, [Parameter(Mandatory)][string]$Ordres)

$ErrorActionPreference = 'Stop'
Add-Type -Path $Bibliotheque
$client = [Nefarius.ViGEm.Client.ViGEmClient]::new()
$manette = $client.CreateDualShock4Controller()
$manette.Connect()
$touches = [Nefarius.ViGEm.Client.Targets.DualShock4.DualShock4Button]
$croix = [Nefarius.ViGEm.Client.Targets.DualShock4.DualShock4DPadDirection]
$noms4 = @{ X = 'Square'; B = 'Circle'; A = 'Cross'; RightShoulder = 'ShoulderRight'; Back = 'Share'; Start = 'Options' }
$fleches = @{ Up = 'North'; Down = 'South'; Left = 'West'; Right = 'East' }
function Set-Touche($nom, $etat) {
    if ($fleches[$nom]) { $manette.SetDPadDirection($croix::($(if ($etat) { $fleches[$nom] } else { 'None' }))) }
    else { $manette.SetButtonState($touches::($noms4[$nom]), $etat) }
}
'manette branchée'
$lus = 0
while ($true) {
    if (Test-Path $Ordres) {
        $lignes = @(Get-Content $Ordres)
        while ($lus -lt $lignes.Count) {
            $ligne = $lignes[$lus++].Trim()
            if ($ligne -match '^(hold|free) (\w+)$') { Set-Touche $Matches[2] ($Matches[1] -eq 'hold'); continue }
            $noms = $ligne -split '\+' | Where-Object { $_ }
            foreach ($nom in $noms) { Set-Touche $nom $true }
            Start-Sleep -Milliseconds 120
            foreach ($nom in $noms) { Set-Touche $nom $false }
            Start-Sleep -Milliseconds 120
        }
    }
    Start-Sleep -Milliseconds 50
}
