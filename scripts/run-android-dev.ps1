$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$androidRoot = Join-Path $projectRoot 'android'
$apkPath = Join-Path $androidRoot 'app\build\outputs\apk\release\app-release.apk'
$adbPath = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$packageName = 'com.anonymous.chatmen'

function Get-ConnectedDeviceId {
  $deviceLines = & $adbPath devices
  $deviceIds = @(
    $deviceLines |
      Select-Object -Skip 1 |
      ForEach-Object { $_.Trim() } |
      Where-Object { $_ -match '\sdevice$' } |
      ForEach-Object { ($_ -split '\s+')[0] }
  )

  if ($deviceIds.Count -eq 0) {
    throw 'No Android device or emulator detected.'
  }

  return $deviceIds[0]
}

if (-not (Test-Path -LiteralPath $adbPath)) {
  throw "adb.exe not found at $adbPath"
}

$deviceId = Get-ConnectedDeviceId

Write-Host "Building bundled release APK for $deviceId ..."

Push-Location $androidRoot
try {
  $env:NODE_ENV = 'production'
  cmd /c gradlew.bat --no-daemon --console=plain app:assembleRelease
}
finally {
  Pop-Location
}

if (-not (Test-Path -LiteralPath $apkPath)) {
  throw "Release APK not found at $apkPath"
}

Write-Host "Installing bundled APK ..."
& $adbPath -s $deviceId install -r -d $apkPath

Write-Host "Launching app ..."
& $adbPath -s $deviceId shell am start -n "$packageName/.MainActivity" | Out-Null

Write-Host "Chatmen launched from the bundled APK."
