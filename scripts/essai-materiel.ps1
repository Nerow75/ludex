$ErrorActionPreference = 'Continue'
if (-not $env:CI) { throw 'Ce script installe des pilotes simulés : il ne tourne que sur la CI.' }
$lieu = Join-Path $env:RUNNER_TEMP 'materiel'
New-Item -ItemType Directory -Force $lieu | Out-Null

'--- son'
Set-Service Audiosrv -StartupType Automatic
Start-Service Audiosrv
git clone -q https://github.com/LABSN/sound-ci-helpers "$lieu\son"
Push-Location "$lieu\son"
git checkout -q 19599c3a177e6420c061a473b5aa63d1bc73c925
& .\windows\setup_sound.ps1 *> "$lieu\son.txt"
Pop-Location

'--- manette'
gh release download -R nefarius/ViGEmBus -p '*.exe' -D "$lieu\vigem"
$installeur = Get-ChildItem "$lieu\vigem" *.exe | Select-Object -First 1
$p = Start-Process $installeur.FullName '/quiet /norestart' -PassThru
$null = $p.Handle
if (-not $p.WaitForExit(120000)) { $p.Kill(); 'installeur trop long' } else { "code $($p.ExitCode)" }
Invoke-WebRequest https://www.nuget.org/api/v2/package/Nefarius.ViGEm.Client/1.21.256 -OutFile "$lieu\client.zip"
Expand-Archive "$lieu\client.zip" "$lieu\client"

'--- écran'
gh release download -R nefarius/nefcon -p 'nefcon*.zip' -D $lieu
Get-ChildItem $lieu nefcon*.zip | Select-Object -First 1 | Expand-Archive -DestinationPath "$lieu\nefcon"
gh release download 26.12.3 -R VirtualDrivers/Virtual-Display-Driver -p '*x64.Driver.Only.zip' -D $lieu
Get-ChildItem $lieu '*x64.Driver.Only.zip' | Expand-Archive -DestinationPath "$lieu\vdd"
$inf = Get-ChildItem "$lieu\vdd" *.inf -Recurse | Select-Object -First 1
$reglages = 'C:\VirtualDisplayDriver'
New-Item -ItemType Directory -Force $reglages | Out-Null
$xml = (Invoke-WebRequest 'https://raw.githubusercontent.com/VirtualDrivers/Virtual-Display-Driver/master/Virtual%20Display%20Driver%20%28HDR%29/vdd_settings.xml').Content
$xml.Replace('<HDRPlus>false', '<HDRPlus>true') | Set-Content "$reglages\vdd_settings.xml" -Encoding utf8
$cat = Get-ChildItem $inf.DirectoryName *.cat | Select-Object -First 1
$certificat = (Get-AuthenticodeSignature $cat.FullName).SignerCertificate
if ($certificat) {
    [IO.File]::WriteAllBytes("$lieu\vdd.cer", $certificat.Export('Cert'))
    Import-Certificate "$lieu\vdd.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPublisher | Out-Null
}
$nefcon = Get-ChildItem "$lieu\nefcon" nefconc.exe -Recurse | Where-Object FullName -match 'x64' | Select-Object -First 1
& $nefcon.FullName install $inf.FullName 'Root\MttVDD'
Start-Sleep 5
Install-Module DisplayConfig -Force -AllowClobber -Scope CurrentUser
Import-Module DisplayConfig
$virtuel = Get-DisplayInfo | Where-Object { $_.DisplayName -match 'VDD|MTT|Virtual' -or -not $_.Primary } | Select-Object -First 1
if ($virtuel) {
    Enable-Display -DisplayId $virtuel.DisplayId
    Set-DisplayPrimary -DisplayId $virtuel.DisplayId
    Start-Sleep 3
    Get-DisplayInfo | Format-Table -AutoSize
}

'--- bilan'
Get-PnpDevice -PresentOnly | Where-Object FriendlyName -match 'ViGEm|Virtual' | Format-Table Status, Problem, FriendlyName -AutoSize
exit 0
