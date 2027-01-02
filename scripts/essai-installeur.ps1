$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Ce script efface les données de Ludex : il ne tourne que sur la CI.' }

$sortie = New-Item -ItemType Directory -Force essai
$donnees = Join-Path $env:APPDATA 'com.ludex.app'
$exe = Join-Path $env:LOCALAPPDATA 'Ludex\ludex.exe'
$desinstalleur = Join-Path $env:LOCALAPPDATA 'Ludex\uninstall.exe'
$attendue = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
$nouveau = (Get-ChildItem src-tauri/target/release/bundle/nsis/*-setup.exe | Select-Object -First 1).FullName
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Install([string]$Fichier) {
    $p = Start-Process $Fichier '/S' -PassThru -Wait
    if ($p.ExitCode -ne 0 -or -not (Test-Path $exe)) { throw "Installation ratée : $Fichier (code $($p.ExitCode))" }
}

function Open-Ludex([string]$Nom, [int]$Secondes) {
    Start-Process $exe
    Start-Sleep -Seconds $Secondes
    $zone = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $image = [System.Drawing.Bitmap]::new($zone.Width, $zone.Height)
    $dessin = [System.Drawing.Graphics]::FromImage($image)
    $dessin.CopyFromScreen($zone.Location, [System.Drawing.Point]::Empty, $zone.Size)
    $image.Save((Join-Path $sortie "$Nom.png"))
    $dessin.Dispose(); $image.Dispose()
    $p = Get-Process ludex -ErrorAction SilentlyContinue
    if (-not $p) { throw "$Nom : Ludex s'est fermé tout seul" }
    if (-not ($p | Where-Object { $_.MainWindowHandle -ne 0 })) { throw "$Nom : aucune fenêtre" }
    $p | Stop-Process -Force
    Start-Sleep -Seconds 3
    Get-ChildItem $donnees -Recurse -Filter *.log | ForEach-Object { Copy-Item $_ (Join-Path $sortie "$Nom-$($_.Name)") }
}

function Assert-Version([string]$Voulue) {
    $lue = (Get-Item $exe).VersionInfo.ProductVersion
    if ($lue -ne $Voulue) { throw "Version installée $lue, attendue $Voulue" }
}

function Clear-Ludex {
    Start-Process $desinstalleur '/S' -Wait
    Start-Sleep -Seconds 5
    if (Test-Path $exe) { throw 'Ludex est resté après la désinstallation' }
    Remove-Item $donnees, (Join-Path $env:LOCALAPPDATA 'com.ludex.app') -Recurse -Force -ErrorAction SilentlyContinue
}

function Assert-EspaceEnLigne {
    $adresse = (Get-Content server/address.txt -Raw).Trim()
    $contenu = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes($exe))
    if (-not $contenu.Contains($adresse)) { throw "L'espace en ligne manque dans cette version : elle effacerait un profil" }
}

$anciennes = '0.2.0', '0.4.0', '0.5.0', '0.6.0', '0.7.0'
$fichier = Join-Path $donnees 'user-data.json'
foreach ($ancienne in $anciennes) {
    $dossier = Join-Path $env:RUNNER_TEMP "ludex-$ancienne"
    gh release download "v$ancienne" --pattern '*-setup.exe' --dir $dossier
    Install (Get-ChildItem "$dossier\*.exe").FullName
    Assert-Version $ancienne
    Open-Ludex "$ancienne-1-avant" 25

    $contenu = if (Test-Path $fichier) { Get-Content $fichier -Raw | ConvertFrom-Json -AsHashtable } else { @{} }
    $contenu['favorites'] = @('steam:620')
    $contenu | ConvertTo-Json -Depth 20 | Set-Content $fichier -Encoding utf8NoBOM

    Install $nouveau
    Assert-Version $attendue
    Assert-EspaceEnLigne
    Open-Ludex "$ancienne-2-apres" 40
    if ((Get-Content $fichier -Raw | ConvertFrom-Json).favorites -notcontains 'steam:620') { throw "Favori perdu à la mise à jour depuis la $ancienne" }
    Clear-Ludex
}

Install $nouveau
Open-Ludex 'premier-lancement' 40
$poids = [Math]::Round((Get-Item $nouveau).Length / 1MB, 1)
"Ludex $attendue ($poids Mo) : mise à jour depuis $($anciennes -join ' et '), désinstallation et premier lancement réussis." | Tee-Object $env:GITHUB_STEP_SUMMARY -Append
