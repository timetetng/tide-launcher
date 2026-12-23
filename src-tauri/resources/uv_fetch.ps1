param(
  [Parameter(Mandatory = $true)][string]$Url,
  [Parameter(Mandatory = $true)][string]$Zip,
  [Parameter(Mandatory = $true)][string]$Dest
)

# Download the official uv release zip and unpack it into $Dest.
# The launcher passes fixed URLs and its own directories; nothing here comes
# from user input. Failures exit non-zero so the Rust caller can show details.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch {
}

$zipParent = Split-Path -Parent $Zip
if ($zipParent -and -not (Test-Path -LiteralPath $zipParent)) {
  New-Item -ItemType Directory -Path $zipParent -Force | Out-Null
}
if (-not (Test-Path -LiteralPath $Dest)) {
  New-Item -ItemType Directory -Path $Dest -Force | Out-Null
}
if (Test-Path -LiteralPath $Zip) {
  Remove-Item -LiteralPath $Zip -Force
}

Invoke-WebRequest -Uri $Url -OutFile $Zip -UseBasicParsing
try {
  Expand-Archive -LiteralPath $Zip -DestinationPath $Dest -Force
} finally {
  Remove-Item -LiteralPath $Zip -Force -ErrorAction SilentlyContinue
}
