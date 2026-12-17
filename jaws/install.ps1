# Installs JAWDE's JAWS scripts for the Claude desktop app, for every JAWS version and language on this PC,
# compiled with each JAWS's own compiler. install.cmd in the release zip runs it. Without the zip, this line
# in Windows+R downloads the latest release and installs it:
#   powershell -ep bypass -c "irm https://github.com/zpg6/jawde/releases/latest/download/install.ps1 | iex"
# Nothing needs administrator rights: the scripts go in the user's own JAWS settings.
function Done($code, $msg) {
	Write-Host $msg
	if (-not $env:CI) { Read-Host 'Press Enter to close' | Out-Null }
	exit $code
}
trap { Done 3 "JAWDE was not installed: $_" }
$ProgressPreference = 'SilentlyContinue'
$src = $PSScriptRoot
if (-not $src) {
	$src = Join-Path $env:TEMP 'jawde-jaws'
	Invoke-WebRequest https://github.com/zpg6/jawde/releases/latest/download/jawde-jaws.zip -OutFile "$src.zip" -UseBasicParsing -ErrorAction Stop
	Expand-Archive "$src.zip" $src -Force -ErrorAction Stop
}
$ok = @(); $bad = @()
foreach ($set in Get-ChildItem "$env:APPDATA\Freedom Scientific\JAWS\*\Settings\*" -Directory -ErrorAction SilentlyContinue) {
	$year = $set.Parent.Parent.Name
	$sc = "$env:ProgramFiles\Freedom Scientific\JAWS\$year\scompile.exe"
	if (-not (Test-Path $sc)) { continue }
	Copy-Item "$src\claude.jss", "$src\claude.jkm" $set.FullName -Force -ErrorAction Stop
	# Success is a fresh claude.jsb: the compiler's messages are in the user's language.
	$t = (Get-Date).AddSeconds(-2)
	$out = & $sc (Join-Path $set.FullName 'claude.jss') 2>&1 | Out-String
	if ($env:CI) { Write-Host $out }
	$jsb = Get-Item (Join-Path $set.FullName 'claude.jsb') -ErrorAction SilentlyContinue
	if ($jsb -and $jsb.LastWriteTime -ge $t) { $ok += "JAWS $year" } else { $bad += "JAWS $year ($($set.Name))"; Write-Host $out }
}
if ($bad) { Done 2 "The scripts did not compile for $($bad -join ', '). Nothing else was changed." }
if (-not $ok) { Done 1 'No JAWS settings were found. Start JAWS once, then run this again.' }
Done 0 "JAWDE is installed for $(($ok | Select-Object -Unique) -join ' and '). Switch to Claude and press Alt+Shift+H."
