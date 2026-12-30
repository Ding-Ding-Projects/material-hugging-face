# Makes the one signing key of the Android app and puts it into the repository's secrets. Run it once, on your own computer.
# Needs only Windows and GitHub's gh, signed in. Shows neither the key nor its password.
param([string]$Folder = (Join-Path $HOME 'material-hugging-face-android-key'))
$ErrorActionPreference = 'Stop'
$repo = 'Ding-Ding-Projects/material-hugging-face'
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'GitHub''s gh is missing. Install it with: winget install GitHub.cli' }
cmd /c "gh auth status >nul 2>&1"
if ($LASTEXITCODE -ne 0) { throw 'Sign in to GitHub first: gh auth login' }
$names = @(gh secret list --repo $repo --json name --jq '.[].name')
if ($LASTEXITCODE -ne 0) { throw 'The secrets of the repository could not be read. Is this the right account?' }
if ($names -contains 'ANDROID_KEY') { throw 'The repository holds a key already. A second one would end every update, so nothing was changed.' }
$file = Join-Path $Folder 'key.p12'
if (Test-Path $file) { throw "$file is there already. Nothing was changed." }
New-Item -ItemType Directory -Force $Folder | Out-Null
icacls $Folder /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null

# 40 letters and digits from the system's own random source.
$letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
$bytes = [byte[]]::new(400); $random = [Security.Cryptography.RandomNumberGenerator]::Create(); $random.GetBytes($bytes)
$password = -join ($bytes | Where-Object { $_ -lt 248 } | Select-Object -First 40 | ForEach-Object { $letters[$_ % 62] })

$rsa = [Security.Cryptography.RSA]::Create(4096)
$name = [Security.Cryptography.X509Certificates.X500DistinguishedName]::new('CN=Material Hugging Face for Android, O=Ding-Ding-Projects')
$ask = [Security.Cryptography.X509Certificates.CertificateRequest]::new($name, $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
$certificate = $ask.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddYears(40))
$certificate.FriendlyName = 'app'
[IO.File]::WriteAllBytes($file, $certificate.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $password))
[IO.File]::WriteAllText((Join-Path $Folder 'password.txt'), $password)

# Through the standard input, so neither shows up in a list of running programs or in the history.
[Convert]::ToBase64String([IO.File]::ReadAllBytes($file)) | gh secret set ANDROID_KEY --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'The key could not be put into the repository.' }
$password | gh secret set ANDROID_KEY_PASSWORD --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'The password could not be put into the repository.' }
Write-Host 'Done. The next release is signed with this key.'
Write-Host "Backup: $Folder. Copy that folder to a safe place, a password manager for example. Never send it to anyone."
