# Makes the private key and the signing request that Apple asks for, on any Windows computer.
# Nothing has to be installed and no Mac is involved. Needs a paid Apple Developer membership only
# later, when the request is given to Apple.
#
#   powershell -ExecutionPolicy Bypass -File make-key.ps1
#
# The private key goes to the clipboard, never to a file or the screen, unless -KeyFile is given.
param(
  [string]$Name = 'Web Control signing',
  [string]$RequestFile = (Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Downloads\signing-request.certSigningRequest'),
  [string]$KeyFile = ''
)
$ErrorActionPreference = 'Stop'
function Pem([string]$Label, [byte[]]$Bytes) {
  $text = [Convert]::ToBase64String($Bytes) -replace '(.{64})', "`$1`n"
  "-----BEGIN $Label-----`n$($text.TrimEnd("`n"))`n-----END $Label-----`n"
}
$policy = New-Object Security.Cryptography.CngKeyCreationParameters
$policy.ExportPolicy = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
$policy.Parameters.Add((New-Object Security.Cryptography.CngProperty 'Length', ([BitConverter]::GetBytes(2048)), ([Security.Cryptography.CngPropertyOptions]::None)))
$cng = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::Rsa, $null, $policy)
$rsa = New-Object Security.Cryptography.RSACng $cng
$request = New-Object Security.Cryptography.X509Certificates.CertificateRequest "CN=$Name", $rsa, ([Security.Cryptography.HashAlgorithmName]::SHA256), ([Security.Cryptography.RSASignaturePadding]::Pkcs1)
[IO.File]::WriteAllText($RequestFile, (Pem 'CERTIFICATE REQUEST' $request.CreateSigningRequest()))
$key = Pem 'PRIVATE KEY' $cng.Export([Security.Cryptography.CngKeyBlobFormat]::Pkcs8PrivateBlob)
if ($KeyFile) { [IO.File]::WriteAllText($KeyFile, $key) } else { Set-Clipboard -Value $key; Write-Host 'The private key is on the clipboard. Paste it into the repository secret now, then copy something else.' }
$rsa.Dispose()
Write-Host "The signing request is in $RequestFile"
