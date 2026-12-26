param([string]$Compiler)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (-not $Compiler) {
    $Compiler = @(
        (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
        (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $Compiler) { throw 'csc.exe do Windows não encontrado.' }
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$exe = Join-Path $dist 'MeuStreamMux.exe'
$source = Join-Path $root 'launcher\MeuStreamMux.cs'
$icon = Join-Path $root 'assets\meustreammux.ico'
& $Compiler /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 /reference:System.Web.Extensions.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/win32icon:$icon" "/out:$exe" $source
if ($LASTEXITCODE) { throw "csc.exe terminou com código $LASTEXITCODE." }
if ((Get-Item -LiteralPath $exe).Length -ge 100KB) { throw 'Lançador acima de 100 KB.' }
Write-Host "Lançador compilado: $exe"
