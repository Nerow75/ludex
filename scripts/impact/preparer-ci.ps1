[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$FauxJeu,
    [string]$Racine = 'C:\LudexImpact',
    [int]$Jeux = 160,
    [string]$Version = '0.3.0'
)

$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Ce script remplace la bibliothèque de Ludex : il ne tourne que sur la CI.' }

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
public static class Empreinte {
    public static string De(string texte) {
        ulong h = 0xcbf29ce484222325;
        foreach (byte b in System.Text.Encoding.UTF8.GetBytes(texte)) { unchecked { h = (h ^ b) * 0x100000001b3; } }
        return h.ToString("x16");
    }
}
"@

$donnees = Join-Path $env:APPDATA 'com.ludex.app'
$perso = Join-Path $donnees 'images\custom'
New-Item -ItemType Directory -Force $perso, $Racine | Out-Null
$hasard = [Random]::new(7)

function New-Image([string]$Fichier, [int]$Largeur, [int]$Hauteur) {
    $image = [System.Drawing.Bitmap]::new($Largeur, $Hauteur)
    $dessin = [System.Drawing.Graphics]::FromImage($image)
    $dessin.Clear([System.Drawing.Color]::FromArgb($hasard.Next(120), $hasard.Next(120), $hasard.Next(120)))
    foreach ($i in 1..120) {
        $couleur = [System.Drawing.Color]::FromArgb(90, $hasard.Next(256), $hasard.Next(256), $hasard.Next(256))
        $pinceau = [System.Drawing.SolidBrush]::new($couleur)
        $dessin.FillEllipse($pinceau, $hasard.Next($Largeur), $hasard.Next($Hauteur), $hasard.Next(20, 260), $hasard.Next(20, 260))
        $pinceau.Dispose()
    }
    $image.Save($Fichier, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $dessin.Dispose()
    $image.Dispose()
}

$modeles = foreach ($i in 0..19) {
    $jaquette = Join-Path $Racine "jaquette-$i.jpg"
    $fond = Join-Path $Racine "fond-$i.jpg"
    New-Image $jaquette 600 900
    New-Image $fond 1920 620
    , @($jaquette, $fond)
}

$manuels = @()
$images = @{}
foreach ($i in 0..$Jeux) {
    $dossier = Join-Path $Racine "Jeux\Essai $i"
    New-Item -ItemType Directory -Force $dossier | Out-Null
    $exe = Join-Path $dossier $(if ($i) { "essai$i.exe" } else { 'faux_jeu.exe' })
    if ($i) { [IO.File]::WriteAllBytes($exe, [byte[]]@()) } else { Copy-Item $FauxJeu $exe }
    $id = 'other:manual-{0:x16}' -f $i
    $manuels += @{ id = $id; exe = $exe; title = "Essai $i"; args = @() }
    $images[$id] = @{ cover = @{ ext = 'jpg'; at = 1 }; hero = @{ ext = 'jpg'; at = 1 } }
    $nom = ($id -replace '[^A-Za-z0-9\-_.]', '_').ToLowerInvariant()
    $cible = Join-Path $perso ('{0}_{1}' -f $nom.Substring(0, [Math]::Min(48, $nom.Length)), [Empreinte]::De($id))
    New-Item -ItemType Directory -Force $cible | Out-Null
    Copy-Item $modeles[$i % 20][0] (Join-Path $cible 'cover.jpg')
    Copy-Item $modeles[$i % 20][1] (Join-Path $cible 'hero.jpg')
}

$contenu = @{
    manual   = $manuels
    covers   = $images
    settings = @{ welcomeShown = $true; whatsNewSeen = $Version; keepInTray = $true; trayHintShown = $true; autoSaves = $false }
}
$contenu | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $donnees 'user-data.json') -Encoding utf8NoBOM
Write-Host "$($Jeux + 1) jeux d'essai prêts dans $Racine"
