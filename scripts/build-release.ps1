param(
    [string]$Version = "",
    [string]$Notes = "Atualização do VeloDL.",
    [string]$KeyPath = "$env:USERPROFILE\.tauri\velodl.key",
    [string]$Repo = "ChristianReis07/velodl",
    [switch]$FetchBinaries
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$packageJsonPath = Join-Path $repoRoot "package.json"
$tauriConfPath = Join-Path $repoRoot "src-tauri\tauri.conf.json"
$cargoTomlPath = Join-Path $repoRoot "src-tauri\Cargo.toml"

if (-not [string]::IsNullOrWhiteSpace($Version)) {
    if ($Version -notmatch '^\d+\.\d+\.\d+$') {
        throw "Versão inválida '$Version'. Use o formato semver X.Y.Z (ex: 0.2.0)."
    }

    Write-Host "Atualizando versão para $Version..."

    # package.json
    $pkgRaw = [System.IO.File]::ReadAllText($packageJsonPath, $utf8NoBom)
    $pkgUpdated = [regex]::Replace(
        $pkgRaw,
        '("version"\s*:\s*")\d+\.\d+\.\d+(")',
        ('${1}' + $Version + '${2}'),
        1
    )
    [System.IO.File]::WriteAllText($packageJsonPath, $pkgUpdated, $utf8NoBom)

    # src-tauri/tauri.conf.json
    $confRaw = [System.IO.File]::ReadAllText($tauriConfPath, $utf8NoBom)
    $confUpdated = [regex]::Replace(
        $confRaw,
        '("version"\s*:\s*")\d+\.\d+\.\d+(")',
        ('${1}' + $Version + '${2}'),
        1
    )
    [System.IO.File]::WriteAllText($tauriConfPath, $confUpdated, $utf8NoBom)

    # src-tauri/Cargo.toml (only [package] version)
    $cargoLines = [System.IO.File]::ReadAllLines($cargoTomlPath, $utf8NoBom)
    $inPackage = $false
    $replaced = $false
    for ($i = 0; $i -lt $cargoLines.Length; $i++) {
        $line = $cargoLines[$i]
        if ($line -match '^\s*\[(.+)\]\s*$') {
            $inPackage = ($Matches[1].Trim() -eq "package")
            continue
        }
        if ($inPackage -and -not $replaced -and $line -match '^\s*version\s*=\s*"[^"]+"') {
            $cargoLines[$i] = 'version = "' + $Version + '"'
            $replaced = $true
        }
    }
    if (-not $replaced) {
        throw "Não foi possível localizar o campo 'version' na seção [package] de src-tauri/Cargo.toml."
    }
    [System.IO.File]::WriteAllText($cargoTomlPath, ($cargoLines -join "`r`n"), $utf8NoBom)
}

$tauriConf = Get-Content -Raw -Path $tauriConfPath -Encoding UTF8 | ConvertFrom-Json
$activeVersion = [string]$tauriConf.version
Write-Host "Preparando build assinado do VeloDL v$activeVersion..."

# Ensure bundled binaries exist
$binDir = Join-Path $repoRoot "src-tauri\resources\bin"
$ytdlpPath = Join-Path $binDir "yt-dlp.exe"
$ffmpegPath = Join-Path $binDir "ffmpeg.exe"
if ($FetchBinaries -or -not (Test-Path $ytdlpPath) -or -not (Test-Path $ffmpegPath)) {
    Write-Host "Baixando yt-dlp.exe e ffmpeg.exe..."
    & powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "fetch-binaries.ps1")
    if ($LASTEXITCODE -ne 0) {
        throw "Falha ao baixar binários auxiliares (exit code $LASTEXITCODE)."
    }
}

# Resolve signing key (env var takes precedence over file path)
if ([string]::IsNullOrWhiteSpace($env:TAURI_SIGNING_PRIVATE_KEY)) {
    if (-not (Test-Path -LiteralPath $KeyPath)) {
        throw @"
Chave privada de assinatura não encontrada em '$KeyPath'.
Defina `$env:TAURI_SIGNING_PRIVATE_KEY ou gere um par de chaves com:
  npx.cmd tauri signer generate -w "$KeyPath"
"@
    }
    $env:TAURI_SIGNING_PRIVATE_KEY = [System.IO.File]::ReadAllText($KeyPath, $utf8NoBom).Trim()
}

if ($null -eq $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
}

Push-Location $repoRoot
try {
    npm.cmd run tauri build -- --bundles nsis
    if ($LASTEXITCODE -ne 0) {
        throw "Build Tauri falhou (exit code $LASTEXITCODE)."
    }
} finally {
    Pop-Location
}

$nsisDir = Join-Path $repoRoot "src-tauri\target\release\bundle\nsis"
$exeName = "VeloDL_${activeVersion}_x64-setup.exe"
$exePath = Join-Path $nsisDir $exeName
$sigPath = "${exePath}.sig"

if (-not (Test-Path -LiteralPath $exePath)) {
    throw "Instalador esperado não encontrado: $exePath"
}
if (-not (Test-Path -LiteralPath $sigPath)) {
    throw "Arquivo de assinatura esperado não encontrado: $sigPath. Verifique createUpdaterArtifacts em tauri.conf.json e TAURI_SIGNING_PRIVATE_KEY."
}

$signature = [System.IO.File]::ReadAllText($sigPath, $utf8NoBom).Trim()
$pubDate = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$downloadUrl = "https://github.com/$Repo/releases/download/v$activeVersion/$exeName"

$latestObj = [ordered]@{
    version   = $activeVersion
    notes     = $Notes
    pub_date  = $pubDate
    platforms = [ordered]@{
        "windows-x86_64" = [ordered]@{
            signature = $signature
            url       = $downloadUrl
        }
    }
}

$latestJson = $latestObj | ConvertTo-Json -Depth 5
$latestPath = Join-Path $nsisDir "latest.json"
[System.IO.File]::WriteAllText($latestPath, $latestJson, $utf8NoBom)

Write-Host ""
Write-Host "Build assinado concluído com sucesso! Arquivos prontos para o GitHub Release v${activeVersion}:"
Write-Host "  1. $exePath"
Write-Host "  2. $sigPath"
Write-Host "  3. $latestPath"
