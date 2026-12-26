param([string]$IsccPath)
$ErrorActionPreference = 'Stop'
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'version.json') -Raw | ConvertFrom-Json).version
if ($version -ne '1.6.2') { throw 'Versao inesperada no version.json.' }
& (Join-Path $PSScriptRoot 'build-launcher.ps1')
$dist = Join-Path $PSScriptRoot 'dist'
$payload = Join-Path $dist 'installer-payload'
New-Item -ItemType Directory -Path $payload -Force | Out-Null
foreach ($privateName in @('config.local.json', 'probe-cache.json')) {
    if (Test-Path -LiteralPath (Join-Path $payload $privateName)) { throw 'Use uma pasta de empacotamento sem dados locais.' }
}
foreach ($name in @('bin\node.exe', 'bin\ffmpeg.exe', 'bin\ffprobe.exe', 'assets\meustreammux.ico', 'server.mjs', 'version.json', 'configure.html', 'logo.svg', 'logo.png', 'INICIAR.bat')) {
    $target = Join-Path $dist $name
    New-Item -ItemType Directory -Path (Split-Path $target) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $target -Force
    $packageTarget = Join-Path $payload $name
    New-Item -ItemType Directory -Path (Split-Path $packageTarget) -Force | Out-Null
    Copy-Item -LiteralPath $target -Destination $packageTarget -Force
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'launcher\MeuStreamMux.vbs') -Destination (Join-Path $dist 'MeuStreamMux.vbs') -Force
foreach ($name in @('MeuStreamMux.exe', 'MeuStreamMux.vbs')) {
    Copy-Item -LiteralPath (Join-Path $dist $name) -Destination (Join-Path $payload $name) -Force
}
if (-not $IsccPath) {
    $onPath = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($onPath) { $IsccPath = $onPath.Source }
}
if (-not $IsccPath) {
    $IsccPath = @($env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), (Join-Path $env:LOCALAPPDATA 'Programs')) |
        Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Inno Setup 6\ISCC.exe' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $IsccPath) {
    Write-Warning 'Inno Setup 6 (ISCC.exe) ausente. O pacote portátil está em dist.'
    return
}
& $IsccPath (Join-Path $PSScriptRoot 'installer\MeuStreamMux.iss')
if ($LASTEXITCODE) { throw "ISCC.exe terminou com código $LASTEXITCODE." }
if (-not (Test-Path -LiteralPath (Join-Path $dist 'MeuStreamMux-Setup.exe'))) { throw 'Instalador ausente após build.' }
