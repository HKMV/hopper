# Run from PowerShell 7. -InnoSetup and -SevenZip add optional Windows packages.
param(
    [ValidateSet('windows_x64', 'android_arm64', 'web')]
    [string[]]$Target = @('windows_x64'),
    [string]$SevenZip,
    [string]$InnoSetup,
    [string]$AndroidKeystore,
    [string]$AndroidKeyAlias,
    [switch]$FullRuntime
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'dist/compact'
$oldFlags = $env:GOFLAGS
$oldWork = $env:GOWORK
$stage = $null
Push-Location $root
try {
    if (-not $FullRuntime) {
        $module = go list -m -json github.com/nsgo-dev/nsgo-tsx | ConvertFrom-Json
        if (!$LASTEXITCODE -and !$module.Dir -and !$module.Replace) {
            $module = go mod download -json github.com/nsgo-dev/nsgo-tsx | ConvertFrom-Json
        }
        if ($LASTEXITCODE -or !$module.Dir -or $module.Replace) {
            throw 'Expected the pinned nsgo-tsx dependency. Use -FullRuntime for local modules.'
        }
        if ((go env GOWORK) -notin @('', 'off', $null)) {
            throw 'Cannot override an active Go workspace. Use -FullRuntime or run with GOWORK=off.'
        }
        $stage = New-Item -ItemType Directory -Path (Join-Path $root "dist/tsx-$([guid]::NewGuid())")
        go run ./scripts/compact $module.Dir $module.Version $stage.FullName
        if ($LASTEXITCODE) { throw 'TSX registration analysis failed' }
        $workspace = Join-Path $stage.FullName 'go.work'
        if (Test-Path $workspace) { $env:GOWORK = $workspace }
    }
    # Keep inlining enabled in ordinary builds and in the caller's shell.
    $env:GOFLAGS = "$(go env GOFLAGS) -gcflags=all=-l".Trim()
    if ($LASTEXITCODE) { throw 'go env GOFLAGS failed' }
    # nsgo reads both passwords from the environment. Keep them off the command line.
    $sign = @()
    if ($AndroidKeyAlias -and !$AndroidKeystore) { throw 'AndroidKeyAlias requires AndroidKeystore' }
    # CI debug APKs use a different certificate on every run. Keep them download-only.
    if (!$AndroidKeystore -and $Target.Count -eq 1 -and $Target[0] -eq 'android_arm64') {
        $sign += @('-channel', 'none')
    }
    if ($AndroidKeystore) {
        $sign += @('-keystore', (Resolve-Path -LiteralPath $AndroidKeystore).Path)
        if ($AndroidKeyAlias) { $sign += @('-key-alias', $AndroidKeyAlias) }
    }
    go tool nsgo build -target ($Target -join ',') -output $out @sign ./app
    if ($LASTEXITCODE) { throw 'nsgo build failed' }
} finally {
    $env:GOFLAGS = $oldFlags
    $env:GOWORK = $oldWork
    Pop-Location
    if ($stage) { Remove-Item -LiteralPath $stage.FullName -Recurse -Force }
}

if ($Target -notcontains 'windows_x64') { return }
$version = (Get-Content (Join-Path $out 'releases/.version') -Raw).Trim()
if ($InnoSetup) {
    $iscc = (Get-Command $InnoSetup -CommandType Application).Source
    $inputDir = Join-Path $out "Hopper-$version-windows_x64"
    $name = "hopper-$version-windows-x64-compact-setup"
    & $iscc /Q "/DAppVersion=$version" "/DAppSource=$inputDir" "/O$out/releases" "/F$name" (Join-Path $PSScriptRoot 'windows.iss')
    if ($LASTEXITCODE) { throw 'Inno Setup compilation failed' }
    $setup = Join-Path $out "releases/$name.exe"
    $hash = (Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name.exe`n" | Set-Content "$setup.sha256" -Encoding ascii -NoNewline
}

if ($SevenZip) {
    $zip = (Get-Command $SevenZip -CommandType Application).Source
    Push-Location $out
    try {
        $archive = "releases/hopper-$version-windows-x64-portable.7z"
        $temp = "$archive.$PID.tmp"
        & $zip a -t7z -mx=9 -m0=BCJ -m1=LZMA2:d=64m -ms=on -mmt=2 $temp "Hopper-$version-windows_x64/Hopper.exe" "Hopper-$version-windows_x64/THIRD_PARTY_NOTICES.txt"
        if ($LASTEXITCODE) { throw '7-Zip compression failed' }
        & $zip t -t7z $temp
        if ($LASTEXITCODE) { throw '7-Zip verification failed' }
        Move-Item $temp $archive -Force
        $hash = (Get-FileHash $archive -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $(Split-Path $archive -Leaf)`n" | Set-Content "$archive.sha256" -Encoding ascii -NoNewline
    } finally {
        Pop-Location
    }
}
