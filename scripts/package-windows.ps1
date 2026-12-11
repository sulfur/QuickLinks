[CmdletBinding()]
param(
    [string] $ProjectRoot = (Split-Path -Parent $PSScriptRoot),
    [string] $ElectronPath,
    [string] $OutputDirectory,
    [switch] $Force
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$project = (Resolve-Path -LiteralPath $ProjectRoot).ProviderPath
if (-not $ElectronPath) {
    $ElectronPath = Join-Path $project 'node_modules/electron/dist'
}
if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $project 'dist'
}
$runtime = (Resolve-Path -LiteralPath $ElectronPath).ProviderPath
$null = New-Item -ItemType Directory -Path $OutputDirectory -Force
$destination = (Resolve-Path -LiteralPath $OutputDirectory).ProviderPath

$manifest = Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json
$version = [string] $manifest.version
if ($version -notmatch '^([0-9]+\.[0-9]+)\.[0-9]+$') {
    throw 'package.json must specify a version in major.minor.patch format.'
}
$releaseVersion = $Matches[1]
$electronVersion = (Get-Content -LiteralPath (Join-Path $runtime 'version') -Raw).Trim()
if ($electronVersion -ne $manifest.devDependencies.electron) {
    throw "Electron runtime version $electronVersion does not match package.json."
}

$runtimeExe = Join-Path $runtime 'electron.exe'
$reader = [IO.BinaryReader]::new([IO.File]::OpenRead($runtimeExe))
try {
    if ($reader.ReadUInt16() -ne 0x5A4D) {
        throw 'electron.exe is not a Windows executable.'
    }
    $reader.BaseStream.Position = 0x3C
    $reader.BaseStream.Position = $reader.ReadUInt32()
    if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
        throw 'The supplied Electron runtime is not Windows x64.'
    }
}
finally {
    $reader.Dispose()
}

$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The 64-bit .NET Framework C# compiler is required to build the Windows launcher.'
}

# Copy only files needed to run QuickLinks. Profiles, test fixtures and source history
# are never read from the build host.
$appFiles = @(
    'LICENSE'
    'README.md'
    'package.json'
    'assets/QuickLinks.ico'
    'desktop/favicons.cjs'
    'desktop/legacy-worker.cjs'
    'desktop/legacy.cjs'
    'desktop/legacy.html'
    'desktop/main.cjs'
    'desktop/preload.cjs'
    'desktop/vault.cjs'
    'ui/app.js'
    'ui/brand.css'
    'ui/brand.js'
    'ui/components.js'
    'ui/index.html'
    'ui/login.js'
    'ui/palette.js'
    'ui/settings.js'
    'ui/style.css'
    'ui/workspace.css'
    'ui/workspace.js'
)
$electronFiles = @(
    'LICENSE'
    'LICENSES.chromium.html'
    'chrome_100_percent.pak'
    'chrome_200_percent.pak'
    'd3dcompiler_47.dll'
    'dxcompiler.dll'
    'electron.exe'
    'electron_wer.dll'
    'ffmpeg.dll'
    'icudtl.dat'
    'resources.pak'
    'resources/default_app.asar'
    'snapshot_blob.bin'
    'v8_context_snapshot.bin'
    'version'
    'vk_swiftshader.dll'
    'vk_swiftshader_icd.json'
    'vulkan-1.dll'
)
$locales = Get-Item -LiteralPath (Join-Path $runtime 'locales')
if (-not $locales.PSIsContainer -or ($locales.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The Electron locales directory must be a regular directory.'
}
$localeFiles = @(Get-ChildItem -LiteralPath $locales.FullName -File -Filter '*.pak' |
    Sort-Object Name |
    ForEach-Object { "locales/$($_.Name)" })
if ($localeFiles.Count -eq 0) {
    throw 'The Electron runtime does not include any locale data.'
}

function Copy-PackageFile {
    param([string] $From, [string] $To, [string] $RelativePath)

    $source = Get-Item -LiteralPath (Join-Path $From $RelativePath)
    if ($source.PSIsContainer -or ($source.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Expected a regular file: $RelativePath"
    }
    $target = Join-Path $To $RelativePath
    $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $target))
    [IO.File]::Copy($source.FullName, $target)
}

$archive = Join-Path $destination "QuickLinks-V$releaseVersion-Windows-x64.zip"
if ((Test-Path -LiteralPath $archive) -and -not $Force) {
    throw "The archive already exists. Use -Force to replace it: $archive"
}
$temporaryParent = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).ProviderPath
$buildId = [Guid]::NewGuid().ToString('N')
$stage = Join-Path $temporaryParent "quicklinks-package-$buildId"
$package = Join-Path $stage "QuickLinks-$version"
$temporaryArchive = Join-Path $destination "quicklinks-package-$buildId.tmp"

try {
    $null = [IO.Directory]::CreateDirectory($package)
    foreach ($file in $appFiles) {
        Copy-PackageFile $project $package $file
    }
    foreach ($file in ($electronFiles + $localeFiles)) {
        Copy-PackageFile $runtime (Join-Path $package 'runtime') $file
    }

    $launcherSource = Join-Path $project 'desktop/Launcher.cs'
    $launcher = Join-Path $package 'QuickLinks.exe'
    $icon = Join-Path $package 'assets/QuickLinks.ico'
    & $compiler /nologo /target:winexe /optimize+ /reference:System.Windows.Forms.dll `
        "/win32icon:$icon" "/out:$launcher" $launcherSource
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $launcher -PathType Leaf)) {
        throw 'The QuickLinks Windows launcher failed to compile.'
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory(
        $package, $temporaryArchive, [IO.Compression.CompressionLevel]::Optimal, $true)
    if ($Force) {
        Move-Item -LiteralPath $temporaryArchive -Destination $archive -Force
    }
    else {
        [IO.File]::Move($temporaryArchive, $archive)
    }

    Get-FileHash -LiteralPath $archive -Algorithm SHA256
}
finally {
    if (Test-Path -LiteralPath $temporaryArchive -PathType Leaf) {
        Remove-Item -LiteralPath $temporaryArchive -Force
    }
    if (Test-Path -LiteralPath $stage -PathType Container) {
        $resolvedStage = (Resolve-Path -LiteralPath $stage).ProviderPath
        $expectedParent = [IO.Path]::GetFullPath($temporaryParent).TrimEnd('\', '/')
        $actualParent = [IO.Path]::GetFullPath((Split-Path -Parent $resolvedStage)).TrimEnd('\', '/')
        if ($actualParent -ieq $expectedParent -and (Split-Path -Leaf $resolvedStage) -eq "quicklinks-package-$buildId") {
            Remove-Item -LiteralPath $resolvedStage -Recurse -Force
        }
    }
}
