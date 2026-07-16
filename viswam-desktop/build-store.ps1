# Build SkillHour Microsoft Store AppX package (electron-builder v25)
# Packaging only — does not modify application logic.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

Write-Host '=== SkillHour Store AppX Release Build ===' -ForegroundColor Cyan
Write-Host ''

# Pre-flight: store env
$storeEnv = Join-Path $PSScriptRoot 'build\store.env'
$storeEnvExample = Join-Path $PSScriptRoot 'build\store.env.example'
if (-not (Test-Path $storeEnv)) {
  Write-Host 'NOTE: build\store.env not found — using build\store.env.example (Partner Center identity).' -ForegroundColor Yellow
  Write-Host ''
}

$ExpectedIdentity = 'SkillHourbyViswamEdutech.SKILLHOUR'
$ExpectedPublisher = 'CN=82DB71AB-0532-4E1D-9712-21FD91E170EB'
$ExpectedPublisherDisplay = 'Skill Hour by Viswam Edu tech'

# Pre-flight: AppX assets
$appxDir = Join-Path $PSScriptRoot 'build\appx'
$requiredAssets = @(
  'StoreLogo.png',
  'Square150x150Logo.png',
  'Square44x44Logo.png',
  'Wide310x150Logo.png',
  'LargeTile.png',
  'SplashScreen.png'
)
$missing = @()
foreach ($asset in $requiredAssets) {
  if (-not (Test-Path (Join-Path $appxDir $asset))) { $missing += $asset }
}
if ($missing.Count -gt 0) {
  Write-Host 'Missing AppX assets in build\appx\' -ForegroundColor Red
  $missing | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}
Write-Host 'AppX visual assets: OK' -ForegroundColor Green

Write-Host ''
Write-Host 'Installing dependencies...' -ForegroundColor Cyan
npm install

Write-Host ''
Write-Host 'Running Store build pipeline...' -ForegroundColor Cyan
node scripts/build-store.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ''
Write-Host '=== Store Packaging Report ===' -ForegroundColor Cyan

$releaseDir = Join-Path $PSScriptRoot 'release'
$appxPath = Join-Path $releaseDir 'SkillHour.appx'
if (-not (Test-Path $appxPath)) {
  $appxCandidates = Get-ChildItem -Path $releaseDir -Filter '*.appx' -ErrorAction SilentlyContinue
  if ($appxCandidates.Count -eq 1) { $appxPath = $appxCandidates[0].FullName }
}

# Parse store env for report
function Read-StoreEnvValue([string]$Key) {
  $files = @($storeEnv, $storeEnvExample) | Where-Object { Test-Path $_ }
  foreach ($file in $files) {
    $line = Get-Content $file | Where-Object { $_ -match "^\s*$Key\s*=" } | Select-Object -First 1
    if ($line) {
      return ($line -split '=', 2)[1].Trim()
    }
  }
  return ''
}

$identityName = Read-StoreEnvValue 'VISWAM_STORE_IDENTITY_NAME'
$publisher = Read-StoreEnvValue 'VISWAM_STORE_PUBLISHER'
$publisherDisplay = Read-StoreEnvValue 'VISWAM_STORE_PUBLISHER_DISPLAY_NAME'
$displayName = Read-StoreEnvValue 'VISWAM_STORE_DISPLAY_NAME'
$applicationId = Read-StoreEnvValue 'VISWAM_STORE_APPLICATION_ID'
$pkgJson = Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json
$version = $pkgJson.version

Write-Host ''
Write-Host "1. Build status:        $(if (Test-Path $appxPath) { 'SUCCESS' } else { 'FAILED' })" -ForegroundColor $(if (Test-Path $appxPath) { 'Green' } else { 'Red' })
Write-Host "2. Output location:     $(if (Test-Path $appxPath) { $appxPath } else { 'release\SkillHour.appx (not found)' })"
Write-Host "3. Identity Name:       $identityName"
Write-Host "4. Publisher:           $publisher"
Write-Host "5. Version:             $version"
Write-Host "6. Architecture:         x64"
Write-Host "7. Capabilities:        runFullTrust, internetClient, privateNetworkClientServer"
Write-Host "8. Publisher Display:    $publisherDisplay"
Write-Host "9. Display Name:        $displayName"
Write-Host "10. Application ID:      $applicationId"

# Manifest validation (extract AppxManifest.xml from .appx zip)
$manifestOk = $false
$manifestIssues = @()
if (Test-Path $appxPath) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $tempDir = Join-Path $env:TEMP ("skillhour-appx-" + [guid]::NewGuid().ToString())
  New-Item -ItemType Directory -Path $tempDir | Out-Null
  try {
    [System.IO.Compression.ZipFile]::ExtractToDirectory($appxPath, $tempDir)
    $manifestPath = Get-ChildItem -Path $tempDir -Recurse -Filter 'AppxManifest.xml' | Select-Object -First 1
    if ($manifestPath) {
      [xml]$manifest = Get-Content $manifestPath.FullName
      $pkg = $manifest.Package
      $identity = $pkg.Identity
      $props = $pkg.Properties
      $apps = $pkg.Applications.Application
      $vis = $apps.VisualElements

      $checks = @{
        'Identity Name' = $identity.Name
        'Identity Publisher' = $identity.Publisher
        'Identity Version' = $identity.Version
        'Identity ProcessorArchitecture' = $identity.ProcessorArchitecture
        'DisplayName' = $props.DisplayName
        'PublisherDisplayName' = $props.PublisherDisplayName
        'Logo (package)' = $props.Logo
        'Square150x150Logo' = $vis.Square150x150Logo
        'Square44x44Logo' = $vis.Square44x44Logo
        'Description' = $vis.Description
      }

      Write-Host ''
      Write-Host 'Manifest validation (AppxManifest.xml):' -ForegroundColor Cyan
      foreach ($key in $checks.Keys) {
        $val = $checks[$key]
        $ok = [bool]$val
        Write-Host ("  {0,-28} {1}" -f $key, $(if ($ok) { $val } else { '(missing)' }))
        if (-not $ok) { $manifestIssues += "Missing manifest field: $key" }
      }

      # Capabilities
      $caps = @()
      if ($pkg.Capabilities.Capability) {
        $caps += @($pkg.Capabilities.Capability | ForEach-Object { $_.Name })
      }
      if ($pkg.Capabilities.DeviceCapability) {
        $caps += @($pkg.Capabilities.DeviceCapability | ForEach-Object { $_.Name })
      }
      Write-Host ("  {0,-28} {1}" -f 'Capabilities', ($caps -join ', '))

      # Visual asset files inside package
      Write-Host ''
      Write-Host 'Visual assets inside package:' -ForegroundColor Cyan
      $assetNames = @('StoreLogo.png', 'SplashScreen.png', 'Square44x44Logo.png', 'Square150x150Logo.png', 'Wide310x150Logo.png', 'LargeTile.png')
      foreach ($asset in $assetNames) {
        $found = Get-ChildItem -Path $tempDir -Recurse -Filter $asset -ErrorAction SilentlyContinue | Select-Object -First 1
        Write-Host ("  {0,-28} {1}" -f $asset, $(if ($found) { 'present' } else { 'MISSING' }))
        if (-not $found) { $manifestIssues += "Missing packaged asset: $asset" }
      }

      if ($identity.Name -ne $ExpectedIdentity) {
        $manifestIssues += "Identity Name mismatch: expected $ExpectedIdentity, got $($identity.Name)"
      }
      if ($identity.Publisher -ne $ExpectedPublisher) {
        $manifestIssues += "Publisher mismatch: expected $ExpectedPublisher, got $($identity.Publisher)"
      }
      if ($props.PublisherDisplayName -ne $ExpectedPublisherDisplay) {
        $manifestIssues += "PublisherDisplayName mismatch: expected $ExpectedPublisherDisplay, got $($props.PublisherDisplayName)"
      }
      if ($props.DisplayName -ne 'SkillHour') {
        $manifestIssues += "DisplayName mismatch: expected SkillHour, got $($props.DisplayName)"
      }
      if ($apps.Id -ne 'SkillHour') {
        $manifestIssues += "Application Id mismatch: expected SkillHour, got $($apps.Id)"
      }

      $manifestOk = ($manifestIssues.Count -eq 0)
    } else {
      $manifestIssues += 'AppxManifest.xml not found inside package'
    }
  } finally {
    Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Write-Host ''
Write-Host "Manifest validation:    $(if ($manifestOk) { 'PASS' } else { 'ISSUES FOUND' })" -ForegroundColor $(if ($manifestOk) { 'Green' } else { 'Yellow' })
if ($manifestIssues.Count -gt 0) {
  $manifestIssues | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}

# Partner Center submission checklist
Write-Host ''
Write-Host 'Partner Center submission checklist:' -ForegroundColor Cyan
$blockers = @()
if ($identityName -ne $ExpectedIdentity) { $blockers += "store.env identity mismatch (expected $ExpectedIdentity)" }
if ($publisher -ne $ExpectedPublisher) { $blockers += "store.env publisher mismatch (expected $ExpectedPublisher)" }
if (-not $manifestOk) { $blockers += 'AppxManifest.xml validation failed — see issues above' }
$checklist = @(
  'Partner Center listing: screenshots, description, age rating, pricing, privacy policy URL',
  'Store submission: upload SkillHour.appx via Partner Center Packages step',
  'Code signing: Store re-signs on upload (no manual cert needed for Store distribution)'
)
if ($blockers.Count -eq 0) {
  Write-Host '  Identity / publisher: OK (matches Partner Center)' -ForegroundColor Green
} else {
  $blockers | ForEach-Object { Write-Host "  BLOCKER: $_" -ForegroundColor Red }
}
$checklist | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }

Write-Host ''
if (Test-Path $appxPath) {
  Write-Host "Done. Upload: $appxPath" -ForegroundColor Green
} else {
  Write-Host 'Build failed — SkillHour.appx not produced.' -ForegroundColor Red
  exit 1
}
