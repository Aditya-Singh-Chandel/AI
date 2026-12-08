param(
    [string]$ReleaseKeystore,
    [string]$Alias,
    [string]$StorePasswordFile,
    [string]$KeyPasswordFile,
    [string]$OutputDirectory
)
$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$outputDir = if ($OutputDirectory) { [IO.Path]::GetFullPath($OutputDirectory) } else { Join-Path $repoRoot "web\downloads" }
$signingDir = Join-Path $repoRoot ".local\android-signing"
$assetCache = Join-Path $repoRoot ".local\android-public-assets"
$signingMounts = @()
if ($ReleaseKeystore -or $Alias -or $StorePasswordFile -or $KeyPasswordFile) {
    if (!$ReleaseKeystore -or !$Alias -or !$StorePasswordFile) {
        throw "Release signing requires -ReleaseKeystore, -Alias and -StorePasswordFile"
    }
    if (!$KeyPasswordFile) { $KeyPasswordFile = $StorePasswordFile }
    foreach ($entry in @(@($ReleaseKeystore,"/keys/release.jks"),@($StorePasswordFile,"/keys/store.pass"),@($KeyPasswordFile,"/keys/key.pass"))) {
        $file = Get-Item -LiteralPath $entry[0] -ErrorAction Stop
        if ($file.PSIsContainer) { throw "Expected a signing file" }
        $signingMounts += @("--mount","type=bind,source=$($file.FullName),target=$($entry[1]),readonly")
    }
    $signingMounts += @("--env","DAWAGHAR_SIGN_ALIAS=$Alias")
} else {
    New-Item -Type Directory -Force $signingDir | Out-Null
    $signingMounts += @("--mount","type=bind,source=$signingDir,target=/signing")
}
New-Item -Type Directory -Force $outputDir, $assetCache | Out-Null
$image = "ghcr.io/cirruslabs/android-sdk@sha256:54e4ef10f19c211052851736dfb783ee26935a089b06bb1f9019a311cdc38af0"
docker run --rm @signingMounts --mount "type=bind,source=$PSScriptRoot,target=/source,readonly" --mount "type=bind,source=$repoRoot\data,target=/public,readonly" --mount "type=bind,source=$assetCache,target=/cache" --mount "type=bind,source=$outputDir,target=/output" $image bash /source/package.sh
if ($LASTEXITCODE -ne 0) { throw "Android packaging failed" }
Get-FileHash (Join-Path $outputDir "DawaGhar.apk") -Algorithm SHA256
