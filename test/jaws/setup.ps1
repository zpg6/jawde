# The setup film: JAWDE installed from the published release, the way INSTALL.md has her do it, filmed with
# JAWS's own voice. Dot-sourced by run.ps1 (only=setup). Nothing comes from this checkout: the desktop scripts
# come from the one-line install in Windows+R, and the extension from jawde.zip, loaded in Google Chrome's
# own Extensions page. The keys she types go to Windows and the apps as typed. JAWS ignores keys a program
# types for its own scripts, so Alt+Shift+H in the desktop app runs through JAWS's API, as in every other test.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace S -Name K -MemberDefinition @'
[DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
// Windows plus a letter, which SendKeys can't type.
// The Windows key is an extended key: without that flag the shell never sees the chord.
public static void Win(char c) { keybd_event(0x5B, 0x5B, 1, UIntPtr.Zero); keybd_event((byte)c, 0, 0, UIntPtr.Zero); keybd_event((byte)c, 0, 2, UIntPtr.Zero); keybd_event(0x5B, 0x5B, 3, UIntPtr.Zero); }
'@
New-Item -ItemType Directory -Force C:\demo | Out-Null
try { Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction Stop } catch { "resolution unchanged: $_" }
"taskbar auto-hide: $([W.U]::AutoHideTaskbar() -band 1)"
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 2

$UIA = [System.Windows.Automation.AutomationElement]
function Focused { try { $UIA::FocusedElement.Current.Name } catch { '' } }
# Typed a letter at a time, so it reads as typing on film. SendKeys reads + ^ % ~ ( ) { } [ ] as commands.
function TypeText($s) { foreach ($ch in $s.ToCharArray()) { [System.Windows.Forms.SendKeys]::SendWait(("$ch" -replace '[+^%~(){}\[\]]', '{$0}')); Start-Sleep -Milliseconds (40 + (Get-Random 60)) } }
function Press($k, $wait = 2) { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep $wait }
# Tab until the focused control has this name, as she does by ear.
function TabTo($name, $max = 40) { foreach ($i in 1..$max) { if ((Focused) -like $name) { return }; Press '{TAB}' 1 }; throw "never reached '$name' (on '$(Focused)')" }
function Until([scriptblock]$ok, $what, $secs = 60) { foreach ($i in 1..$secs) { if (& $ok) { return }; Start-Sleep 1 }; throw "never: $what" }
function FocusType { try { $UIA::FocusedElement.Current.ControlType.ProgrammaticName -replace 'ControlType\.' } catch { '' } }
# INSTALL.md's way to a file in Downloads, in Explorer or a file dialog: Alt+D, the address, Enter, then its first
# letter. Each move is checked and logged, so the guide can say where focus really goes.
function ToDownloads($want) {
	# Explorer's address box says Edit; a file dialog's says Pane, named for the folder. Either way it isn't the
	# file list, and landing on the file after Enter is the real check.
	Press '%d' 1
	if ((FocusType) -in 'ListItem', 'DataItem', 'List') { throw "Alt+D left focus in the file list (on '$(Focused)')" }
	"Alt+D: on '$(Focused)' [$(FocusType)]"
	TypeText '%USERPROFILE%\Downloads'; Press '{ENTER}' 3
	"after Enter: on '$(Focused)' [$(FocusType)]"
	# J selects the file, not only focuses it, so the menu that follows is the file's own.
	foreach ($i in 1..8) {
		if ((FocusType) -in 'ListItem', 'DataItem', 'List') { Press 'j' 1; if ((Focused) -like "$want*") { break } } else { Press '{TAB}' 1; "Tab: on '$(Focused)' [$(FocusType)]" }
	}
	if ((Focused) -notlike "$want*") { throw "never on '$want' (on '$(Focused)')" }
	"on: $(Focused)"
}

# The film starts with Claude open, signed out, as it is on a PC that has just installed it.
$pkg = Get-AppxPackage | Where-Object Name -like '*Claude*' | Select-Object -First 1
$app = (Get-AppxPackageManifest $pkg).Package.Applications.Application | Where-Object Id -eq 'Claude'
Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!$($app.Id)"
$main = $null
foreach ($i in 1..60) { $main = Get-Process claude -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1; if ($main) { break }; Start-Sleep 1 }
if (!$main) { throw 'no Claude window' }
Start-Sleep 20
Ready $main { $true } 'the real Claude app'

$psi = [Diagnostics.ProcessStartInfo]::new('ffmpeg', '-y -use_wallclock_as_timestamps 1 -f gdigrab -framerate 30 -draw_mouse 0 -i desktop -use_wallclock_as_timestamps 1 -f dshow -rtbufsize 256M -audio_buffer_size 50 -i audio="CABLE Output (VB-Audio Virtual Cable)" -copyts -c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p -c:a pcm_s16le C:\demo\setup.mkv')
$psi.RedirectStandardInput = $true; $psi.UseShellExecute = $false
$vidStart = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
$vid = [Diagnostics.Process]::Start($psi)
Start-Sleep 3; if ($vid.HasExited) { throw "ffmpeg stopped at once ($($vid.ExitCode))" }
function Mark($what) { "$((([DateTimeOffset]::Now.ToUnixTimeMilliseconds() - $vidStart) / 1000).ToString('0.0')) $what" | Add-Content C:\demo\setup-marks.txt; "mark: $what" }
$fail = @()
try {
	# DESKTOP. INSTALL.md step 1: Windows+R, the line, Enter.
	Mark 'desktop: Windows+R'
	$since = Get-Date
	# The same Run box either way; the log says which opened it.
	$run = { [W.U]::FindWindow([NullString]::Value, 'Run') -ne [IntPtr]::Zero }
	[S.K]::Win('R'); foreach ($i in 1..5) { if (& $run) { break }; Start-Sleep 1 }
	if (& $run) { 'Run box: from Windows+R' } else { (New-Object -ComObject Shell.Application).FileRun(); 'Run box: from the shell (Windows+R did not reach it)' }
	Until $run 'the Run box' 10; Start-Sleep 2
	Mark 'desktop: the line'
	TypeText 'powershell -ep bypass -c "irm https://github.com/zpg6/jawde/releases/latest/download/install.ps1 | iex"'
	Start-Sleep 1; Mark 'desktop: Enter'; Press '{ENTER}' 0
	# Done when every JAWS on the PC has a fresh claude.jsb, then a pause for JAWS to read the window.
	Until { @(Get-ChildItem "$env:APPDATA\Freedom Scientific\JAWS\*\Settings\*\claude.jsb" -ErrorAction SilentlyContinue | Where-Object LastWriteTime -gt $since).Count } 'a fresh claude.jsb from the one-line install' 120
	Start-Sleep 8; Mark 'desktop: installed'; Shot 'setup-installed'
	Press '{ENTER}' 3 # "Press Enter to close"
	# Step 2: back to Claude, Alt+Shift+H.
	Mark 'desktop: back to Claude'
	Ready $main { $true } 'Claude, after the install'; Start-Sleep 4
	Mark 'desktop: Alt+Shift+H'; $jaws.RunScript('jdKeyHelp') | Out-Null; Start-Sleep 10; Shot 'setup-desktop-help'
	Press '{ESC}' 3
	# JAWS's own viewer, if the program's Escape didn't reach it.
	$vv = [W.U]::FindWindow([NullString]::Value, 'Virtual Viewer'); if ($vv -ne [IntPtr]::Zero) { [W.U]::PostMessage($vv, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; 'closed the Virtual Viewer'; Start-Sleep 2 }
	Mark 'desktop: done'

	# CHROME, Google's own: INSTALL.md's keyboard steps.
	$crs = "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe"
	"chrome: $((Get-Item $crs).VersionInfo.ProductVersion)"
	$dl = "$env:USERPROFILE\Downloads"
	Remove-Item "$dl\jawde*" -Recurse -Force -ErrorAction SilentlyContinue
	$cr = Start-Process $crs -PassThru -ArgumentList '--user-data-dir=C:\crs', '--no-first-run', '--no-default-browser-check', '--start-maximized', '--remote-debugging-port=9224', 'about:blank'
	# A new profile's first window can take a while.
	$crWin = $null; foreach ($i in 1..30) { $crWin = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1; if ($crWin) { break }; Start-Sleep 1 }
	if (!$crWin) { throw "no Google Chrome window (process exited: $($cr.HasExited))" }
	Start-Sleep 3
	Ready $crWin { $true } 'Google Chrome'
	Mark 'chrome: 1 download'
	Press '^l' 1; TypeText 'https://github.com/zpg6/jawde/releases/latest/download/jawde.zip'; Press '{ENTER}' 0
	Until { (Test-Path "$dl\jawde.zip") -and !(Get-ChildItem "$dl\*.crdownload" -ErrorAction SilentlyContinue) } 'jawde.zip in Downloads' 90
	Start-Sleep 3
	Mark 'chrome: 2 unzip'
	# A File Explorer window by its class: the desktop shell is an explorer.exe with a window of its own.
	$exw = { [W.U]::FindWindow('CabinetWClass', [NullString]::Value) -ne [IntPtr]::Zero }
	[S.K]::Win('E'); foreach ($i in 1..6) { if (& $exw) { break }; Start-Sleep 1 }
	if (& $exw) { 'File Explorer: from Windows+E' } else { Start-Process explorer; 'File Explorer: started (Windows+E did not reach it)' }
	Until $exw 'a File Explorer window' 15; Start-Sleep 2
	$exh = [W.U]::FindWindow('CabinetWClass', [NullString]::Value); [W.U]::SetForegroundWindow($exh) | Out-Null; Start-Sleep 2
	ToDownloads 'jawde' # Explorer hides .zip; nothing else here starts with jawde yet
	Press '+{F10}' 2
	# The menu's Extract All, by its name: its place in the menu differs between Windows versions.
	$x = $UIA::RootElement.FindFirst('Descendants', [System.Windows.Automation.PropertyCondition]::new($UIA::NameProperty, 'Extract All...'))
	if (!$x) { $x = $UIA::RootElement.FindFirst('Descendants', [System.Windows.Automation.PropertyCondition]::new($UIA::NameProperty, 'Extract All')) }
	if (!$x) { throw "no Extract All in the menu (on '$(Focused)')" }
	$x.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); Start-Sleep 3
	Press '{ENTER}' 0 # Extract, into Downloads\jawde
	Until { Test-Path "$dl\jawde\manifest.json" } 'Downloads\jawde\manifest.json' 30
	Start-Sleep 3; Press '%{F4}' 2
	Mark 'chrome: 3 extensions page'
	Ready $crWin { $true } 'Chrome, after unzipping'
	Press '^l' 1; TypeText 'chrome://extensions'; Press '{ENTER}' 4
	Mark 'chrome: 4 developer mode'
	TabTo 'Developer mode'; Press ' ' 3
	Mark 'chrome: 5 load unpacked'
	TabTo 'Load unpacked'; Press '{ENTER}' 4
	# In the folder dialog focus stays in the address box after Enter, so a letter would go there: the guide
	# has her type the folder itself, then Select Folder takes the folder the dialog is in.
	Press '%d' 1; TypeText '%USERPROFILE%\Downloads\jawde'; Press '{ENTER}' 3
	"after Enter: on '$(Focused)' [$(FocusType)]"
	TabTo 'Select Folder' 12; Press '{ENTER}' 5
	Shot 'setup-extensions'
	Mark 'chrome: 6 check'
	Press '^l' 1; TypeText 'claude.ai'; Press '{ENTER}' 12
	$env:CDP_PORT = '9224'; $env:CDP_MATCH = 'claude.ai'
	"jawde on claude.ai: $(node test/jaws/cdp.mjs "!!document.getElementById('jawde-root')")"
	Mark 'chrome: Alt+Shift+H'; node test/jaws/cdp.mjs keys H; Start-Sleep 10; Shot 'setup-chrome-help'
	"jawde help open: $(node test/jaws/cdp.mjs "!!document.querySelector('#jawde-dialog[open]')")"
	node test/jaws/cdp.mjs keys Escape; Start-Sleep 3
	Mark 'end'
} catch { $fail += "$_" } finally {
	$vid.StandardInput.Write('q'); $vid.WaitForExit(30000) | Out-Null
	"video start (epoch ms): $vidStart" | Add-Content C:\demo\setup-marks.txt
}

# What it did, checked after the film: JAWS loads the installed scripts in Claude, all eight keys are bound,
# and JAWS said Alt+Shift+H's help in both apps. The test-only scripts that read JAWS's history go in now,
# after the filmed install, and a switch away and back reloads them.
if ($fail) { Copy-Item C:\demo "$PWD\demo" -Recurse -Force; throw ($fail -join '; ') }
TestScripts
Ready $main { $true } 'Claude, for the checks'
$np = Start-Process notepad -PassThru; Start-Sleep 4; Stop-Process $np.Id
Ready $main { $true } 'Claude, for the checks'
Save 'setup-speech' (Dump)
$jaws.RunScript('jdTestWhere') | Out-Null; Start-Sleep 3
Save 'setup-where' (Get-Content C:\jaws-where.txt -Raw -Encoding Unicode)
$jaws.RunScript('jdTestKeys') | Out-Null; Start-Sleep 1
Save 'setup-keys' (Get-Content C:\jaws-keys.txt -Raw -Encoding Unicode)
Get-Content C:\demo\setup-marks.txt
Copy-Item C:\demo "$PWD\demo" -Recurse -Force
Get-ChildItem "$PWD\demo" | Select-Object Name, Length
if ((Get-Content "$Out\setup-where.txt" -Raw) -notmatch 'config: claude') { $fail += 'JAWS did not load the installed scripts for Claude' }
if ((Get-Content "$Out\setup-keys.txt" -Raw) -match '= *(\r?\n|$)') { $fail += 'a key is not bound' }
# What JAWS said: the installer's last line, the desktop help's title, then in Chrome JAWDE's greeting and the
# first key in its help (the list's title is the dialog's name, which JAWS doesn't repeat).
$said = Get-Content "$Out\setup-speech.txt" -Raw
foreach ($w in 'JAWDE is installed for JAWS', 'JAWDE keys, all Alt Shift', 'JAWDE ready', 'Alt Shift M: Go to the message box') { if ($said -notmatch [regex]::Escape($w)) { $fail += "JAWS did not say '$w'" } }
if ($fail) { throw ($fail -join '; ') }
'set up from the release: the one-line install and the extension zip both work, and JAWS says the help in both apps'
