$ErrorActionPreference = "Stop"

$binDir = Join-Path $PSScriptRoot "..\src-tauri\resources\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$ytdlpPath = Join-Path $binDir "yt-dlp.exe"
$ffmpegPath = Join-Path $binDir "ffmpeg.exe"

Write-Host "Downloading yt-dlp.exe..."
Invoke-WebRequest -Uri "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" -OutFile $ytdlpPath -UseBasicParsing

Write-Host "Downloading ffmpeg essentials zip..."
$ffmpegZip = Join-Path $env:TEMP "ffmpeg-release-essentials.zip"
$ffmpegExtract = Join-Path $env:TEMP "ffmpeg-extract-velodl"
if (Test-Path $ffmpegExtract) { Remove-Item $ffmpegExtract -Recurse -Force }
Invoke-WebRequest -Uri "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip" -OutFile $ffmpegZip -UseBasicParsing

Write-Host "Extracting ffmpeg.exe..."
Expand-Archive -Path $ffmpegZip -DestinationPath $ffmpegExtract -Force
$foundFfmpeg = Get-ChildItem -Path $ffmpegExtract -Filter "ffmpeg.exe" -Recurse | Select-Object -First 1
if (-not $foundFfmpeg) {
    throw "ffmpeg.exe not found inside downloaded archive"
}
Copy-Item -Path $foundFfmpeg.FullName -Destination $ffmpegPath -Force

if (Test-Path -LiteralPath $ffmpegZip) { Remove-Item -LiteralPath $ffmpegZip -Force -ErrorAction SilentlyContinue }
if (Test-Path -LiteralPath $ffmpegExtract) { Remove-Item -LiteralPath $ffmpegExtract -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host "Verifying binaries..."
& $ytdlpPath --version
& $ffmpegPath -version | Select-Object -First 1
Write-Host "Done! Binaries ready in $binDir"
