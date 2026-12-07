$ErrorActionPreference = 'Stop'

$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $compiler)) {
    throw ".NET Framework C# compiler not found: $compiler"
}

$outputDirectory = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$output = Join-Path $outputDirectory 'Speed-Test.exe'

& $compiler /nologo /target:winexe /platform:anycpu `
    /reference:System.dll `
    /reference:System.Drawing.dll `
    /reference:System.Runtime.Serialization.dll `
    /reference:System.Windows.Forms.dll `
    "/out:$output" `
    (Join-Path $PSScriptRoot 'Program.cs')

if ($LASTEXITCODE -ne 0) {
    throw "Windows app compilation failed with exit code $LASTEXITCODE."
}

$checksumPath = "$output.sha256"
$checksum = (Get-FileHash -Path $output -Algorithm SHA256).Hash.ToLowerInvariant()
"$checksum  Speed-Test.exe" | Set-Content -Path $checksumPath -Encoding Ascii
Write-Output "Built $output"
