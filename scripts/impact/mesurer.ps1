[CmdletBinding()]
param(
    [string]$Jeu = '',
    [string]$Ludex = "$env:LOCALAPPDATA\Ludex\ludex.exe",
    [ValidateSet('sans', 'temoin', 'visible', 'derriere', 'reduite', 'zone', 'demarrage')]
    [string[]]$Etats = @('sans', 'visible', 'derriere', 'reduite', 'zone', 'demarrage'),
    [int]$Tours = 3,
    [int]$Duree = 60,
    [int]$Repos = 20,
    [int]$Demarrage = 30,
    [string]$PresentMon = '',
    [string]$Sortie = "$env:TEMP\ludex-impact",
    [switch]$Captures,
    [switch]$Retours
)

$ErrorActionPreference = 'Stop'
$libelles = @{
    sans      = 'Sans Ludex'
    temoin    = 'Sans Ludex, fenêtre vide à sa place'
    visible   = 'Fenêtre visible à côté du jeu'
    derriere  = 'Fenêtre ouverte derrière le jeu'
    reduite   = 'Fenêtre réduite'
    zone      = 'Zone de notification'
    demarrage = 'Lancé avec Windows, jamais ouvert'
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Fenetres {
    delegate bool Rappel(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Rappel r, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr apres, int x, int y, int w, int t, uint f);
    [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
    public static IntPtr Trouver(int pid, string titre) {
        IntPtr trouve = IntPtr.Zero;
        EnumWindows((h, l) => {
            uint p; GetWindowThreadProcessId(h, out p);
            if (p != pid) return true;
            var s = new StringBuilder(256); GetWindowText(h, s, 256);
            if (titre == null ? IsWindowVisible(h) && s.Length > 0 : s.ToString() == titre) { trouve = h; return false; }
            return true;
        }, IntPtr.Zero);
        return trouve;
    }
    public static void AltEspace() {
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x20, 0, 0, UIntPtr.Zero);
        keybd_event(0x20, 0, 2, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
    }
    public static void Devant(IntPtr h) {
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(h);
    }
}
"@

function Get-Ludex {
    Get-Process -Name ludex -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Stop-Ludex {
    $p = Get-Ludex
    if (-not $p) { return }
    $arbre = Get-Arbre $p.Id
    Stop-Process -Id $p.Id -Force
    foreach ($id in $arbre) { Wait-Process -Id $id -Timeout 15 -ErrorAction SilentlyContinue }
    logman stop 'Ludex-Images-par-seconde' -ets 2>&1 | Out-Null
}

function Start-Ludex([switch]$Cache) {
    if ($Cache) { Start-Process -FilePath $Ludex -ArgumentList '--minimized' } else { Start-Process -FilePath $Ludex }
    Start-Sleep -Seconds $Demarrage
    if (-not (Get-Ludex)) { throw "Ludex ne démarre pas : $Ludex" }
}

function Get-Arbre([int]$Racine) {
    $tous = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
    $ids = [System.Collections.Generic.List[int]]::new()
    $ids.Add($Racine)
    for ($i = 0; $i -lt $ids.Count; $i++) {
        foreach ($p in $tous) {
            if ($p.ParentProcessId -eq $ids[$i] -and -not $ids.Contains([int]$p.ProcessId)) { $ids.Add([int]$p.ProcessId) }
        }
    }
    , $ids.ToArray()
}

function Get-ProcessusJeu {
    if (-not $Jeu) { return $null }
    $p = Get-Process -Name $Jeu -ErrorAction SilentlyContinue | Sort-Object WorkingSet64 -Descending | Select-Object -First 1
    if (-not $p) { throw "Le jeu $Jeu ne tourne pas." }
    $p
}

function Set-JeuDevant {
    $p = Get-ProcessusJeu
    if (-not $p) { return }
    $h = [Fenetres]::Trouver($p.Id, $null)
    if ($h -ne [IntPtr]::Zero -and [Fenetres]::GetForegroundWindow() -ne $h) { [Fenetres]::Devant($h) }
}

function Set-Temoin([bool]$Ouvert) {
    if ($script:temoin) {
        Stop-Process -Id $script:temoin -Force -ErrorAction SilentlyContinue
        $script:temoin = $null
    }
    if (-not $Ouvert) { return }
    $code = "Add-Type -AssemblyName System.Windows.Forms; `$f = New-Object System.Windows.Forms.Form; `$f.Text = 'Temoin'; [System.Windows.Forms.Application]::Run(`$f)"
    $p = Start-Process -FilePath powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile', '-Command', "`"$code`""
    $script:temoin = $p.Id
    $h = [IntPtr]::Zero
    for ($i = 0; $i -lt 20 -and $h -eq [IntPtr]::Zero; $i++) {
        Start-Sleep -Seconds 1
        $h = [Fenetres]::Trouver($p.Id, 'Temoin')
    }
    if ($h -eq [IntPtr]::Zero) { throw 'Fenêtre témoin introuvable.' }
    [Fenetres]::SetWindowPos($h, [IntPtr](-1), 60, 60, 1320, 840, 0x50) | Out-Null
}

function Set-Etat([string]$Etat) {
    Set-Temoin ($Etat -eq 'temoin')
    if ($Etat -in 'sans', 'temoin') {
        Stop-Ludex
    } elseif ($Etat -eq 'demarrage') {
        Stop-Ludex
        Start-Ludex -Cache
    } else {
        Start-Process -FilePath $Ludex
        Start-Sleep -Seconds $(if ($script:lance) { 4 } else { $Demarrage })
        $h = [Fenetres]::Trouver((Get-Ludex).Id, 'Ludex')
        if ($h -eq [IntPtr]::Zero) { throw 'Fenêtre de Ludex introuvable.' }
        $ordre = switch ($Etat) { 'visible' { -1 } 'derriere' { 1 } default { -2 } }
        [Fenetres]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x13) | Out-Null
        [Fenetres]::SetWindowPos($h, [IntPtr]$ordre, 0, 0, 0, 0, 0x13) | Out-Null
        if ($Etat -eq 'reduite') { [Fenetres]::ShowWindow($h, 7) | Out-Null }
        if ($Etat -eq 'zone') { [Fenetres]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
        Start-Sleep -Seconds 5
        if (-not (Get-Ludex)) { throw 'Ludex a quitté : active « Garder Ludex dans la zone de notification à la fermeture ».' }
        if ($Etat -eq 'zone' -and [Fenetres]::IsWindowVisible($h)) { throw 'La fenêtre de Ludex est restée visible.' }
        if ($Etat -eq 'reduite' -and -not [Fenetres]::IsIconic($h)) { throw 'La fenêtre de Ludex ne se réduit pas.' }
    }
    $script:lance = $Etat -notin 'sans', 'temoin'
    Set-JeuDevant
    Start-Sleep -Seconds $Repos
}

function Get-Instantane([int]$PidJeu) {
    $ludex = Get-Ludex
    $ids = if ($ludex) { Get-Arbre $ludex.Id } else { @() }
    $suivis = @($ids) + @($PidJeu | Where-Object { $_ })
    $processus = @{}
    foreach ($p in Get-CimInstance Win32_Process) {
        if ($suivis -contains [int]$p.ProcessId) {
            $processus[[int]$p.ProcessId] = @{
                nom      = $p.Name
                role     = if ($p.CommandLine -match '--type=([\w-]+)') { $Matches[1] } else { 'principal' }
                cpu      = ([double]$p.KernelModeTime + [double]$p.UserModeTime) / 1e7
                lu       = [double]$p.ReadTransferCount
                ecrit    = [double]$p.WriteTransferCount
                memoire  = 0.0
            }
        }
    }
    foreach ($m in Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate) {
        $id = [int]$m.IDProcess
        if ($processus.ContainsKey($id)) { $processus[$id].memoire = [double]$m.WorkingSetPrivate / 1MB }
    }
    $moteurs = @{}
    foreach ($g in Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue) {
        if ($g.Name -match '^pid_(\d+)_(.+)$' -and $suivis -contains [int]$Matches[1]) {
            $moteurs[$g.Name] = @{ pid = [int]$Matches[1]; moteur = $Matches[2]; temps = [double]$g.UtilizationPercentage / 1e7 }
        }
    }
    $video = 0.0
    foreach ($v in Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction SilentlyContinue) {
        if ($v.Name -match '^pid_(\d+)_' -and $ids -contains [int]$Matches[1]) { $video += [double]$v.DedicatedUsage / 1MB }
    }
    @{ quand = [DateTime]::UtcNow; ludex = @($ids); processus = $processus; moteurs = $moteurs; video = $video }
}

function Get-Moteur($Avant, $Apres, [int[]]$Ids, [double]$Secondes) {
    $sommes = @{}
    foreach ($nom in $Apres.moteurs.Keys) {
        $m = $Apres.moteurs[$nom]
        if ($Ids -notcontains $m.pid) { continue }
        $debut = if ($Avant.moteurs.ContainsKey($nom)) { $Avant.moteurs[$nom].temps } else { 0 }
        $sommes[$m.moteur] = [double]$sommes[$m.moteur] + [Math]::Max(0, $m.temps - $debut)
    }
    if ($sommes.Count -eq 0) { return 0.0 }
    100 * ($sommes.Values | Measure-Object -Maximum).Maximum / $Secondes
}

function Get-Images([string]$Fichier) {
    if (-not (Test-Path $Fichier)) { return $null }
    $temps = @(Import-Csv $Fichier | ForEach-Object { [double]::Parse($_.msBetweenPresents, [Globalization.CultureInfo]::InvariantCulture) } | Where-Object { $_ -gt 0 -and $_ -lt 1000 } | Sort-Object)
    if ($temps.Count -lt 100) { return $null }
    $total = ($temps | Measure-Object -Sum).Sum
    @{
        images  = $temps.Count
        moyenne = 1000 * $temps.Count / $total
        bas     = 1000 / $temps[[int][Math]::Floor(0.99 * ($temps.Count - 1))]
    }
}

function Measure-Etat([string]$Etat, [int]$Tour) {
    $jeu = Get-ProcessusJeu
    $pidJeu = if ($jeu) { $jeu.Id } else { 0 }
    $avant = Get-Instantane $pidJeu
    $csv = Join-Path $Sortie "images-$Etat-$Tour.csv"
    Remove-Item $csv -ErrorAction SilentlyContinue
    if ($PresentMon -and $jeu) {
        $options = @('--process_id', $pidJeu, '--output_file', "`"$csv`"", '--timed', $Duree, '--terminate_after_timed', '--v1_metrics', '--no_console_stats', '--stop_existing_session', '--session_name', 'LudexImpact', '--no_track_gpu', '--no_track_input', '--no_track_display')
        Start-Process -FilePath $PresentMon -ArgumentList $options -NoNewWindow -Wait
    } else {
        Start-Sleep -Seconds $Duree
    }
    $apres = Get-Instantane $pidJeu
    $secondes = ($apres.quand - $avant.quand).TotalSeconds
    $coeurs = [Environment]::ProcessorCount
    $detail = foreach ($id in $apres.ludex) {
        $b = $apres.processus[$id]
        if (-not $b) { continue }
        $a = if ($avant.processus.ContainsKey($id)) { $avant.processus[$id] } else { @{ cpu = 0; lu = 0; ecrit = 0 } }
        [pscustomobject]@{
            nom        = $b.nom
            role       = $b.role
            processeur = [Math]::Round(100 * ($b.cpu - $a.cpu) / $secondes / $coeurs, 4)
            memoire    = [Math]::Round($b.memoire, 1)
            lu         = [Math]::Round(($b.lu - $a.lu) / 1KB / $secondes, 2)
            ecrit      = [Math]::Round(($b.ecrit - $a.ecrit) / 1KB / $secondes, 2)
        }
    }
    $images = Get-Images $csv
    $somme = { param($champ) [Math]::Round([double]($detail | Measure-Object $champ -Sum).Sum, 4) }
    [pscustomobject]@{
        etat           = $Etat
        tour           = $Tour
        secondes       = [Math]::Round($secondes, 1)
        processeur     = & $somme 'processeur'
        memoire        = & $somme 'memoire'
        carteGraphique = [Math]::Round((Get-Moteur $avant $apres $apres.ludex $secondes), 3)
        memoireVideo   = [Math]::Round($apres.video, 1)
        lu             = & $somme 'lu'
        ecrit          = & $somme 'ecrit'
        processeurJeu  = if ($jeu -and $avant.processus.ContainsKey($pidJeu) -and $apres.processus.ContainsKey($pidJeu)) { [Math]::Round(100 * ($apres.processus[$pidJeu].cpu - $avant.processus[$pidJeu].cpu) / $secondes / $coeurs, 2) } else { $null }
        carteJeu       = if ($jeu) { [Math]::Round((Get-Moteur $avant $apres @($pidJeu) $secondes), 1) } else { $null }
        images         = if ($images) { [Math]::Round($images.moyenne, 2) } else { $null }
        images1        = if ($images) { [Math]::Round($images.bas, 2) } else { $null }
        detail         = @($detail)
    }
}

function Save-Capture([string]$Nom) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $zone = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $image = [System.Drawing.Bitmap]::new($zone.Width, $zone.Height)
    $dessin = [System.Drawing.Graphics]::FromImage($image)
    try {
        $dessin.CopyFromScreen($zone.Location, [System.Drawing.Point]::Empty, $zone.Size)
        $image.Save((Join-Path $Sortie "$Nom.png"))
    } catch {
        Write-Warning "Capture impossible : $_"
    } finally {
        $dessin.Dispose()
        $image.Dispose()
    }
}

function Test-Retours {
    foreach ($etat in 'reduite', 'zone', 'demarrage') {
        Set-Etat $etat
        $h = [Fenetres]::Trouver((Get-Ludex).Id, 'Ludex')
        if ($etat -eq 'reduite') { [Fenetres]::ShowWindow($h, 9) | Out-Null } else { Start-Process -FilePath $Ludex }
        Start-Sleep -Seconds 3
        [Fenetres]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x13) | Out-Null
        Start-Sleep -Seconds 1
        Save-Capture "retour-$etat"
        [Fenetres]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x13) | Out-Null
    }
    Set-Etat 'zone'
    [Fenetres]::AltEspace()
    Start-Sleep -Seconds 3
    Save-Capture 'retour-recherche'
}

function Get-Mediane($Valeurs) {
    $v = @($Valeurs | Where-Object { $null -ne $_ } | Sort-Object)
    if ($v.Count -eq 0) { return $null }
    if ($v.Count % 2) { return $v[($v.Count - 1) / 2] }
    ($v[$v.Count / 2 - 1] + $v[$v.Count / 2]) / 2
}

function Format-Nombre($Valeur, [int]$Decimales, [string]$Unite) {
    if ($null -eq $Valeur) { return '' }
    ([double]$Valeur).ToString("N$Decimales", [Globalization.CultureInfo]::GetCultureInfo('fr-FR')) + $Unite
}

function Format-Etendue($Lignes, [string]$Champ, [int]$Decimales) {
    $v = @($Lignes | ForEach-Object { $_.$Champ } | Where-Object { $null -ne $_ })
    if ($v.Count -eq 0) { return '' }
    $m = $v | Measure-Object -Minimum -Maximum
    '{0} ({1} à {2})' -f (Format-Nombre (Get-Mediane $v) $Decimales ''), (Format-Nombre $m.Minimum $Decimales ''), (Format-Nombre $m.Maximum $Decimales '')
}

if (-not (Test-Path $Ludex)) { throw "Ludex introuvable : $Ludex" }
New-Item -ItemType Directory -Force $Sortie | Out-Null
$temoin = $null
$ouvert = Get-Ludex
if ($ouvert -and $ouvert.Path -ne (Get-Item $Ludex).FullName) { Stop-Ludex }
$lance = [bool](Get-Ludex)
$mesures = [System.Collections.Generic.List[object]]::new()
if ($Retours) { Test-Retours }
for ($tour = 1; $tour -le $Tours; $tour++) {
    $ordre = @($Etats)
    if ($tour % 2 -eq 0) { [array]::Reverse($ordre) }
    foreach ($etat in $ordre) {
        Write-Host "Tour $tour/$Tours : $($libelles[$etat])"
        Set-Etat $etat
        if ($Captures -and $tour -eq 1) { Save-Capture "ecran-$etat" }
        $m = Measure-Etat $etat $tour
        $mesures.Add($m)
        Write-Host ("  processeur {0} %, mémoire {1} Mo, carte graphique {2} %, images {3}, 1 % low {4}" -f $m.processeur, $m.memoire, $m.carteGraphique, $m.images, $m.images1)
    }
}
Set-Temoin $false

$pc = [ordered]@{
    date        = (Get-Date).ToString('yyyy-MM-dd HH:mm')
    ludex       = (Get-Item $Ludex).VersionInfo.ProductVersion
    windows     = (Get-CimInstance Win32_OperatingSystem).Caption
    processeur  = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
    coeurs      = [Environment]::ProcessorCount
    memoireGo   = [Math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
    cartes      = @((Get-CimInstance Win32_VideoController).Name)
    jeu         = $Jeu
    duree       = $Duree
    tours       = $Tours
}
[ordered]@{ pc = $pc; mesures = $mesures } | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $Sortie 'mesures.json') -Encoding UTF8

$texte = [System.Collections.Generic.List[string]]::new()
$texte.Add("Ludex $($pc.ludex), $($pc.windows), $($pc.processeur) ($($pc.coeurs) fils), $($pc.memoireGo) Go, $($pc.cartes -join ' + ')")
$texte.Add("Jeu : $(if ($Jeu) { $Jeu } else { 'aucun' }). $Tours tours de $Duree s par état, médiane (minimum à maximum).")
$texte.Add('')
$texte.Add('| État | Processeur (% du PC) | Mémoire (Mo) | Carte graphique (%) | Mémoire vidéo (Mo) | Écrit (Ko/s) | Images par seconde | 1 % low |')
$texte.Add('|---|---|---|---|---|---|---|---|')
foreach ($etat in $Etats) {
    $l = @($mesures | Where-Object etat -eq $etat)
    $texte.Add(('| {0} | {1} | {2} | {3} | {4} | {5} | {6} | {7} |' -f $libelles[$etat], (Format-Etendue $l 'processeur' 2), (Format-Etendue $l 'memoire' 0), (Format-Etendue $l 'carteGraphique' 2), (Format-Etendue $l 'memoireVideo' 0), (Format-Etendue $l 'ecrit' 1), (Format-Etendue $l 'images' 1), (Format-Etendue $l 'images1' 1)))
}
$texte.Add('')
$texte.Add('| État | Programme | Rôle | Processeur (% du PC) | Mémoire (Mo) |')
$texte.Add('|---|---|---|---|---|')
foreach ($etat in $Etats) {
    $dernier = $mesures | Where-Object etat -eq $etat | Select-Object -Last 1
    foreach ($d in $dernier.detail) { $texte.Add("| $($libelles[$etat]) | $($d.nom) | $($d.role) | $(Format-Nombre $d.processeur 3 '') | $(Format-Nombre $d.memoire 0 '') |") }
}
$texte | Set-Content (Join-Path $Sortie 'resultats.md') -Encoding UTF8
$texte | ForEach-Object { Write-Host $_ }
