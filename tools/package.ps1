# tools/package.ps1
# Builds a Chrome Web Store-ready zip containing only the runtime files.

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version

$distDir = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $distDir | Out-Null
$zipPath = Join-Path $distDir ("mindful-break-v{0}.zip" -f $version)
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

# Runtime files/folders to include (dev tooling and tests are excluded).
$include = @(
    'manifest.json',
    'background.js',
    'offscreen.html',
    'offscreen.js',
    'popup.html',
    'popup.css',
    'popup.js',
    'options.html',
    'options.css',
    'options.js',
    'lib',
    'icons',
    '_locales'
)

$staging = Join-Path $env:TEMP ("mindfulbreak_pkg_{0}" -f ([guid]::NewGuid().ToString('N')))
New-Item -ItemType Directory -Force -Path $staging | Out-Null
try {
    foreach ($item in $include) {
        $src = Join-Path $root $item
        if (-not (Test-Path $src)) { throw "Missing required item: $item" }
        Copy-Item $src -Destination $staging -Recurse -Force
    }
    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zipPath -Force
    Write-Host "Packaged -> $zipPath"
}
finally {
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
}
