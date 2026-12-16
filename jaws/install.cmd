@echo off
rem Installs JAWDE's JAWS scripts for the Claude desktop app, for every JAWS version on this PC.
rem Run it after JAWS has been started at least once. Then switch to Claude and press Alt+Shift+H.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$src = '%~dp0'; $ok = 0; $bad = 0;" ^
  "foreach ($set in Get-ChildItem \"$env:APPDATA\Freedom Scientific\JAWS\*\Settings\enu\" -Directory -ErrorAction SilentlyContinue) {" ^
  "  $year = $set.Parent.Parent.Name;" ^
  "  $sc = \"$env:ProgramFiles\Freedom Scientific\JAWS\$year\scompile.exe\";" ^
  "  if (-not (Test-Path $sc)) { continue };" ^
  "  Copy-Item \"$src\claude.jss\", \"$src\claude.jkm\" $set.FullName -Force;" ^
  "  $out = & $sc (Join-Path $set.FullName 'claude.jss') 2>&1 | Out-String; if ($env:CI) { Write-Host $out };" ^
  "  if ($out -match 'Error') { Write-Host \"JAWS ${year}: the scripts did not compile.\"; Write-Host $out; $bad++ } else { Write-Host \"JAWS ${year}: installed.\"; $ok++ }" ^
  "};" ^
  "if ($bad) { exit 2 }; if (-not $ok) { Write-Host 'No JAWS settings folder found. Start JAWS once, then run this again.'; exit 1 }"
set rc=%errorlevel%
pause
exit /b %rc%
