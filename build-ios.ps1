param(
  [string]$AscAppId = $env:ASC_APP_ID,
  [string]$IosBundleId = $env:IOS_BUNDLE_ID,
  [string]$AppleTeamType = $(if ($env:EXPO_APPLE_TEAM_TYPE) { $env:EXPO_APPLE_TEAM_TYPE } else { "COMPANY_OR_ORGANIZATION" }),
  [switch]$SkipCapabilitySync,
  [switch]$AllowPlaceholderBundleId,
  [switch]$AutoSubmit
)

$ErrorActionPreference = "Stop"

function Ensure-ObjectProperty {
  param(
    [Parameter(Mandatory = $true)] [psobject]$Object,
    [Parameter(Mandatory = $true)] [string]$Name
  )

  if (-not $Object.PSObject.Properties[$Name]) {
    $Object | Add-Member -NotePropertyName $Name -NotePropertyValue ([pscustomobject]@{})
  }

  return $Object.PSObject.Properties[$Name].Value
}

function Set-ObjectProperty {
  param(
    [Parameter(Mandatory = $true)] [psobject]$Object,
    [Parameter(Mandatory = $true)] [string]$Name,
    [Parameter(Mandatory = $true)] $Value
  )

  if ($Object.PSObject.Properties[$Name]) {
    $Object.PSObject.Properties[$Name].Value = $Value
  }
  else {
    $Object | Add-Member -NotePropertyName $Name -NotePropertyValue $Value
  }
}

function Remove-ObjectProperty {
  param(
    [Parameter(Mandatory = $true)] [psobject]$Object,
    [Parameter(Mandatory = $true)] [string]$Name
  )

  if ($Object.PSObject.Properties[$Name]) {
    $Object.PSObject.Properties.Remove($Name)
  }
}

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)] [string]$Path,
    [Parameter(Mandatory = $true)] [string]$Content
  )

  if ($Content -notmatch "(`r`n|`n)$") {
    $Content += [System.Environment]::NewLine
  }

  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

function Replace-LiteralInFile {
  param(
    [Parameter(Mandatory = $true)] [string]$Path,
    [Parameter(Mandatory = $true)] [string]$OldValue,
    [Parameter(Mandatory = $true)] [string]$NewValue
  )

  if (-not (Test-Path $Path) -or $OldValue -eq $NewValue) {
    return
  }

  $content = Get-Content $Path -Raw
  if ($content.Contains($OldValue)) {
    $content = $content.Replace($OldValue, $NewValue)
    Write-Utf8NoBom -Path $Path -Content $content
  }
}

function Replace-RegexInFile {
  param(
    [Parameter(Mandatory = $true)] [string]$Path,
    [Parameter(Mandatory = $true)] [string]$Pattern,
    [Parameter(Mandatory = $true)] [string]$Replacement
  )

  if (-not (Test-Path $Path)) {
    return
  }

  $content = Get-Content $Path -Raw
  $updated = [System.Text.RegularExpressions.Regex]::Replace(
    $content,
    $Pattern,
    $Replacement,
    [System.Text.RegularExpressions.RegexOptions]::Multiline
  )

  if ($updated -ne $content) {
    Write-Utf8NoBom -Path $Path -Content $updated
  }
}

function Read-DotEnvFile {
  param(
    [Parameter(Mandatory = $true)] [string]$Path
  )

  $result = @{}
  if (-not (Test-Path $Path)) {
    return $result
  }

  foreach ($rawLine in Get-Content $Path) {
    $line = $rawLine.Trim()
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) {
      continue
    }

    $separatorIndex = $line.IndexOf('=')
    if ($separatorIndex -lt 1) {
      continue
    }

    $name = $line.Substring(0, $separatorIndex).Trim()
    $value = $line.Substring($separatorIndex + 1).Trim()

    if (
      ($value.StartsWith('"') -and $value.EndsWith('"')) -or
      ($value.StartsWith("'") -and $value.EndsWith("'"))
    ) {
      $value = $value.Substring(1, $value.Length - 2)
    }

    $result[$name] = $value
  }

  return $result
}

function Invoke-EasCli {
  param(
    [Parameter(Mandatory = $true)] [string]$Arguments,
    [switch]$IgnoreExitCode
  )

  $previousErrorAction = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $output = & cmd /c "npx eas-cli $Arguments" 2>&1
  $ErrorActionPreference = $previousErrorAction
  $exitCode = $LASTEXITCODE
  $text = ($output | Out-String).Trim()

  if ($exitCode -ne 0 -and -not $IgnoreExitCode.IsPresent) {
    throw $text
  }

  return [pscustomobject]@{
    ExitCode = $exitCode
    Output = $text
  }
}

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectDir

$ascConfigPath = Join-Path $projectDir "asc-key.json"
if (-not (Test-Path $ascConfigPath)) {
  throw "Missing asc-key.json in $projectDir"
}

$ascConfig = Get-Content $ascConfigPath -Raw | ConvertFrom-Json
foreach ($field in @("keyId", "issuerId", "teamId", "key")) {
  if (-not $ascConfig.PSObject.Properties[$field] -or [string]::IsNullOrWhiteSpace([string]$ascConfig.$field)) {
    throw "asc-key.json is missing '$field'."
  }
}

$keyOutputDir = Join-Path $projectDir ".eas-keys"
New-Item -ItemType Directory -Path $keyOutputDir -Force | Out-Null

$keyFileName = "AuthKey_$($ascConfig.keyId).p8"
$keyFilePath = Join-Path $keyOutputDir $keyFileName
$keyBody = [string]$ascConfig.key
if ($keyBody.Contains('\n')) {
  $keyBody = $keyBody -replace '\\n', "`n"
}
Set-Content -Path $keyFilePath -Value $keyBody -Encoding ascii -NoNewline
Write-Host "Prepared App Store Connect key: $keyFilePath"

$appJsonPath = Join-Path $projectDir "app.json"
$appJson = Get-Content $appJsonPath -Raw | ConvertFrom-Json
$expoConfig = $appJson.expo
$existingProjectId = $null

if ($expoConfig.PSObject.Properties["extra"] -and $expoConfig.extra -and $expoConfig.extra.PSObject.Properties["eas"] -and $expoConfig.extra.eas -and $expoConfig.extra.eas.PSObject.Properties["projectId"]) {
  $existingProjectId = [string]$expoConfig.extra.eas.projectId
}

$needsEasInit = $false
if (-not [string]::IsNullOrWhiteSpace($existingProjectId)) {
  $projectInfoResult = Invoke-EasCli -Arguments "project:info" -IgnoreExitCode
  if ($projectInfoResult.ExitCode -ne 0) {
    if ($projectInfoResult.Output -match "Experience with id '.*' does not exist") {
      Remove-ObjectProperty -Object $expoConfig.extra -Name "eas"
      Write-Utf8NoBom -Path $appJsonPath -Content ($appJson | ConvertTo-Json -Depth 20)
      Write-Host "Removed stale EAS projectId: $existingProjectId"
      $needsEasInit = $true
    }
    else {
      throw "Failed to validate current EAS project linkage.`n$($projectInfoResult.Output)"
    }
  }
}
else {
  $needsEasInit = $true
}

if ($needsEasInit) {
  $initResult = Invoke-EasCli -Arguments "init --non-interactive --force" -IgnoreExitCode
  $appJson = Get-Content $appJsonPath -Raw | ConvertFrom-Json
  $expoConfig = $appJson.expo

  $hasLinkedProject = $expoConfig.PSObject.Properties["extra"] -and $expoConfig.extra -and $expoConfig.extra.PSObject.Properties["eas"] -and $expoConfig.extra.eas -and $expoConfig.extra.eas.PSObject.Properties["projectId"]
  if ($initResult.ExitCode -ne 0 -and -not $hasLinkedProject) {
    throw "Failed to initialize/link an EAS project for this repo.`n$($initResult.Output)"
  }

  if (-not $hasLinkedProject) {
    throw "EAS project initialization completed, but app.json still has no expo.extra.eas.projectId."
  }

  if ($initResult.ExitCode -ne 0) {
    Write-Warning "EAS init reported a non-zero exit code, but the project was linked successfully. Continuing."
  }

  Write-Host "Linked EAS project: $([string]$expoConfig.extra.eas.projectId)"
}

$iosConfig = Ensure-ObjectProperty -Object $appJson.expo -Name "ios"

$currentIosBundleId = [string]$iosConfig.bundleIdentifier
if ([string]::IsNullOrWhiteSpace($currentIosBundleId)) {
  throw "app.json is missing expo.ios.bundleIdentifier"
}

$effectiveIosBundleId = if ([string]::IsNullOrWhiteSpace($IosBundleId)) { $currentIosBundleId } else { $IosBundleId.Trim() }
$currentKeyboardBundleId = "$currentIosBundleId.keyboard"
$effectiveKeyboardBundleId = "$effectiveIosBundleId.keyboard"
$currentAppGroupId = "group.$currentIosBundleId.shared"
$effectiveAppGroupId = "group.$effectiveIosBundleId.shared"

if ($effectiveIosBundleId -eq "com.dply.chatmen" -and -not $AllowPlaceholderBundleId.IsPresent) {
  throw "The current iOS bundle identifier is set to 'com.dply.chatmen', which this script treats as a template value. If that is the real production bundle id for this app, rerun with -AllowPlaceholderBundleId. Otherwise, run the script with the client's real bundle id, for example: .\build-ios.ps1 -IosBundleId com.clientname.chatmen"
}

if ($effectiveIosBundleId -ne $currentIosBundleId) {
  Set-ObjectProperty -Object $iosConfig -Name "bundleIdentifier" -Value $effectiveIosBundleId

  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\chatmen.xcodeproj\project.pbxproj") -OldValue $currentKeyboardBundleId -NewValue $effectiveKeyboardBundleId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\chatmen.xcodeproj\project.pbxproj") -OldValue $currentIosBundleId -NewValue $effectiveIosBundleId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\chatmen\chatmen.entitlements") -OldValue $currentAppGroupId -NewValue $effectiveAppGroupId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\ChatmenKeyboardExtension\ChatmenKeyboardExtension.entitlements") -OldValue $currentAppGroupId -NewValue $effectiveAppGroupId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\chatmen\ChatmenKeyboardModule.m") -OldValue $currentAppGroupId -NewValue $effectiveAppGroupId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\chatmen\ChatmenKeyboardModule.m") -OldValue $currentKeyboardBundleId -NewValue $effectiveKeyboardBundleId
  Replace-LiteralInFile -Path (Join-Path $projectDir "ios\ChatmenKeyboardExtension\KeyboardViewController.swift") -OldValue $currentAppGroupId -NewValue $effectiveAppGroupId
  Replace-LiteralInFile -Path (Join-Path $projectDir "scripts\configure-ios-keyboard-project.mjs") -OldValue $currentKeyboardBundleId -NewValue $effectiveKeyboardBundleId
  Replace-LiteralInFile -Path (Join-Path $projectDir "scripts\configure-ios-keyboard-project.mjs") -OldValue $currentIosBundleId -NewValue $effectiveIosBundleId

  Write-Host "Updated iOS identifiers to $effectiveIosBundleId"
}

$currentBuildNumberRaw = "0"
if ($iosConfig.PSObject.Properties["buildNumber"] -and -not [string]::IsNullOrWhiteSpace([string]$iosConfig.buildNumber)) {
  $currentBuildNumberRaw = [string]$iosConfig.buildNumber
}

$currentBuildNumber = [int]$currentBuildNumberRaw
$newBuildNumber = $currentBuildNumber + 1
Set-ObjectProperty -Object $iosConfig -Name "appleTeamId" -Value ([string]$ascConfig.teamId)
Set-ObjectProperty -Object $iosConfig -Name "buildNumber" -Value $newBuildNumber.ToString()

Replace-RegexInFile `
  -Path (Join-Path $projectDir "ios\chatmen\Info.plist") `
  -Pattern '(<key>CFBundleVersion</key>\s*<string>)([^<]+)(</string>)' `
  -Replacement '${1}$(CURRENT_PROJECT_VERSION)${3}'

Replace-RegexInFile `
  -Path (Join-Path $projectDir "ios\ChatmenKeyboardExtension\Info.plist") `
  -Pattern '(<key>CFBundleVersion</key>\s*<string>)([^<]+)(</string>)' `
  -Replacement '${1}$(CURRENT_PROJECT_VERSION)${3}'

Replace-RegexInFile `
  -Path (Join-Path $projectDir "ios\chatmen.xcodeproj\project.pbxproj") `
  -Pattern 'CURRENT_PROJECT_VERSION = [^;]+;' `
  -Replacement ("CURRENT_PROJECT_VERSION = $newBuildNumber;")

Write-Utf8NoBom -Path $appJsonPath -Content ($appJson | ConvertTo-Json -Depth 20)
Write-Host "Updated app.json iOS buildNumber to $newBuildNumber"
Write-Host "Updated native iOS build version to $newBuildNumber"

$easJsonPath = Join-Path $projectDir "eas.json"
$easJson = Get-Content $easJsonPath -Raw | ConvertFrom-Json
$buildConfig = Ensure-ObjectProperty -Object $easJson -Name "build"
$buildProduction = Ensure-ObjectProperty -Object $buildConfig -Name "production"
$buildProductionEnv = Ensure-ObjectProperty -Object $buildProduction -Name "env"
$dotEnvValues = Read-DotEnvFile -Path (Join-Path $projectDir ".env")

foreach ($publicEnvKey in @(
  "EXPO_PUBLIC_SUPABASE_URL",
  "EXPO_PUBLIC_SUPABASE_KEY",
  "EXPO_PUBLIC_GEMINI_API_KEY",
  "EXPO_PUBLIC_GEMINI_MODEL",
  "EXPO_PUBLIC_REVENUECAT_IOS_API_KEY",
  "EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY",
  "EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID",
  "EXPO_PUBLIC_REVENUECAT_OFFERING_ID"
)) {
  if ($dotEnvValues.ContainsKey($publicEnvKey) -and -not [string]::IsNullOrWhiteSpace([string]$dotEnvValues[$publicEnvKey])) {
    Set-ObjectProperty -Object $buildProductionEnv -Name $publicEnvKey -Value ([string]$dotEnvValues[$publicEnvKey])
  }
}

# EAS macOS images can expose a global libvips, which causes sharp to
# compile from source during npm ci. Force prebuilt binaries instead.
Set-ObjectProperty -Object $buildProductionEnv -Name "SHARP_IGNORE_GLOBAL_LIBVIPS" -Value "1"

$submitConfig = Ensure-ObjectProperty -Object $easJson -Name "submit"
$submitProduction = Ensure-ObjectProperty -Object $submitConfig -Name "production"
$submitIos = Ensure-ObjectProperty -Object $submitProduction -Name "ios"

Set-ObjectProperty -Object $submitIos -Name "bundleIdentifier" -Value $effectiveIosBundleId
Set-ObjectProperty -Object $submitIos -Name "ascApiKeyPath" -Value ".eas-keys/$keyFileName"
Set-ObjectProperty -Object $submitIos -Name "ascApiKeyIssuerId" -Value ([string]$ascConfig.issuerId)
Set-ObjectProperty -Object $submitIos -Name "ascApiKeyId" -Value ([string]$ascConfig.keyId)

if (-not [string]::IsNullOrWhiteSpace($AscAppId)) {
  Set-ObjectProperty -Object $submitIos -Name "ascAppId" -Value $AscAppId
  Write-Host "Configured ascAppId: $AscAppId"
}
elseif ($submitIos.PSObject.Properties["ascAppId"] -and [string]::IsNullOrWhiteSpace([string]$submitIos.ascAppId)) {
  $submitIos.PSObject.Properties.Remove("ascAppId")
}

Write-Utf8NoBom -Path $easJsonPath -Content ($easJson | ConvertTo-Json -Depth 20)
Write-Host "Updated eas.json submit profile for iOS"
Write-Host "Configured EAS build env keys: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY, EXPO_PUBLIC_GEMINI_API_KEY, EXPO_PUBLIC_GEMINI_MODEL"

$env:EXPO_ASC_API_KEY_PATH = $keyFilePath
$env:EXPO_ASC_KEY_ID = [string]$ascConfig.keyId
$env:EXPO_ASC_ISSUER_ID = [string]$ascConfig.issuerId
$env:EXPO_APPLE_TEAM_ID = [string]$ascConfig.teamId
$env:EXPO_APPLE_TEAM_TYPE = $AppleTeamType
if ($SkipCapabilitySync.IsPresent) {
  $env:EXPO_NO_CAPABILITY_SYNC = "1"
}

Write-Host "Configured EAS Build Apple auth environment for team $($ascConfig.teamId)"
if ($SkipCapabilitySync.IsPresent) {
  Write-Host "Capability sync disabled for this build."
}

if ($AutoSubmit.IsPresent) {
  if ([string]::IsNullOrWhiteSpace($AscAppId) -and -not $submitIos.PSObject.Properties["ascAppId"]) {
    Write-Warning "Auto-submit requested, but ascAppId is missing. Building only."
    eas build --platform ios --profile production
  }
  else {
    eas build --platform ios --profile production --auto-submit
  }
}
else {
  eas build --platform ios --profile production
}
