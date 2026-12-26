<#
  QA shared headless Chrome launcher (run with sandbox_permissions="danger-full-access").
  Starts a persistent headless Chrome with WebGL2 via SwiftShader and CDP on 127.0.0.1:PORT.
  Other sandboxed processes (Node QA tools) can then drive it over CDP.

  Usage (in a pwsh tool call with danger-full-access):
      powershell -NoProfile -ExecutionPolicy Bypass -File D:\dhs\tools\chrome-start.ps1
  Keep it alive: run the tool call with run_in_background=true (the script then stays attached).
  Or pass -Detach to return immediately.

  Stop:  node tools/chrome-stop.mjs   (sends Browser.close over CDP)
#>
param(
  [int]$Port = 9222,
  [string]$ProfileDir = 'D:\dhs\_scratch\qa-chrome-profile',
  [switch]$Detach,
  [switch]$Fresh
)
$ErrorActionPreference = 'Stop'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
if (-not (Test-Path $chrome)) { throw "Chrome not found" }

function Test-Cdp([int]$p) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$p/json/version" -TimeoutSec 2
    if ($r.StatusCode -eq 200) { return $true }
  } catch {}
  return $false
}

if (Test-Cdp $Port) {
  Write-Host "CDP already up on 127.0.0.1:$Port"
  if ($Detach) { exit 0 }
  # stay attached so a managed background job keeps the browser alive
  while (Test-Cdp $Port) { Start-Sleep -Seconds 2 }
  exit 0
}

if ($Fresh) {
  Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $chrome } | ForEach-Object {
    try { $_.Kill() } catch {}
  }
  Start-Sleep -Milliseconds 500
}

New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null
$logDir = 'D:\dhs\qa\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$argsList = @(
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu-sandbox',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--enable-webgl',
  '--disable-crash-reporter',
  '--disable-breakpad',
  '--hide-scrollbars',
  '--force-color-profile=srgb',
  '--mute-audio',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-extensions',
  '--disable-sync',
  '--disable-translate',
  '--no-first-run',
  '--no-default-browser-check',
  '--no-proxy-server',
  '--remote-allow-origins=*',
  "--remote-debugging-port=$Port",
  "--user-data-dir=$ProfileDir",
  '--window-size=1440,900',
  'about:blank'
)
$proc = Start-Process -FilePath $chrome -ArgumentList $argsList -PassThru -WindowStyle Hidden `
  -RedirectStandardError "$logDir\chrome-stderr.log" -RedirectStandardOutput "$logDir\chrome-stdout.log"
Write-Host "Chrome started pid=$($proc.Id), waiting for CDP on 127.0.0.1:$Port ..."
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 500
  if (Test-Cdp $Port) { $ok = $true; break }
  if ($proc.HasExited) { break }
}
if (-not $ok) {
  Write-Host "FAILED to start CDP. Chrome exited=$($proc.HasExited). See $logDir\chrome-stderr.log"
  exit 1
}
try {
  $v = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/json/version" -TimeoutSec 3
  $j = $v.Content | ConvertFrom-Json
  Write-Host "CDP READY: $($j.Browser) | ws=$($j.webSocketDebuggerUrl)"
} catch {}
Write-Host "Chrome pid=$($proc.Id) port=$Port profile=$ProfileDir"
if ($Detach) { exit 0 }
Write-Host "Holding Chrome alive (Ctrl-C / kill this job to stop)."
while (-not $proc.HasExited) { Start-Sleep -Seconds 2 }
if (-not (Test-Cdp $Port)) { Write-Host "Chrome exited (code $($proc.ExitCode))"; exit 1 }
while (Test-Cdp $Port) { Start-Sleep -Seconds 2 }
