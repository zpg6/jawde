# Drives real JAWS on a Windows runner and records what it says, step by step.
# JAWS demo mode has no speech server, so a test-only script writes JAWS's own Speech History to a file.
# The history is one for all apps, so the stand-in Claude.exe also saves what JAWS said in Chrome.
param([string]$JawsDir, [string]$Chrome, [string]$Only = 'all', [string]$Out = "$PWD\jaws-speech")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$settings = (Get-ChildItem "$env:APPDATA\Freedom Scientific\JAWS\*\Settings\enu" -Directory | Select-Object -Last 1).FullName

# Test-only additions to the installed claude.jss, never part of what users install.
Add-Content "$settings\claude.jss" @'

Void Function jdTestWrite (string path, string text)
	var object f = CreateObjectEx ("Scripting.FileSystemObject", True).CreateTextFile (path, True, True)
	f.Write (text)
	f.Close ()
EndFunction

Script jdTestDump ()
	jdTestWrite ("C:\\jaws-history.txt", GetSpeechHistory ())
	ClearSpeechHistory ()
EndScript

Script jdTestKeys ()
	var string keys = "M L D X N C P H", string k, string all, int i
	for i = 1 to 8
		k = "Alt+Shift+" + StringSegment (keys, " ", i)
		all = all + k + " = " + GetScriptAssignedTo (k) + "\n"
	EndFor
	jdTestWrite ("C:\\jaws-keys.txt", all)
EndScript
'@
& "$JawsDir\scompile.exe" "$settings\claude.jss"

Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$jaws = New-Object -ComObject FreedomSci.JawsApi
Start-Process node -ArgumentList 'test/jaws/server.mjs' -WindowStyle Hidden

function Front($p) { [W.U]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep 2 }
function Claude($path) {
	$env:STANDIN_URL = "http://127.0.0.1:8123$path"
	$p = Start-Process 'C:\Claude\Claude.exe' -PassThru
	Start-Sleep 8; $p.Refresh(); Front $p; $p
}
function Key($k) { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep 3 }
function Heard($name, $app) {
	Start-Sleep 3
	if ($app) { Front $script:claude }
	$jaws.RunScript('jdTestDump') | Out-Null
	Start-Sleep 1
	$text = if (Test-Path C:\jaws-history.txt) { Get-Content C:\jaws-history.txt -Raw -Encoding Unicode } else { '(no history file)' }
	Set-Content "$Out\$name.txt" $text
	"=== $name`n$text"
	if ($app) { Front $app }
}

# 1. The Claude desktop scripts, on the stand-in page.
if ($Only -eq 'all') {
$claude = Claude '/chat/c1'
$jaws.RunScript('jdTestKeys') | Out-Null; Start-Sleep 1
"=== key bindings`n$(Get-Content C:\jaws-keys.txt -Raw -Encoding Unicode)"
$jaws.RunScript('jdTestDump') | Out-Null
$keys = [ordered]@{ Help = 'h'; Message = 'm'; Latest = 'l'; Dictate = 'd'; Stop = 'x'; Chats = 'c'; Projects = 'p' }
foreach ($k in $keys.Keys) {
	"jdKey$k ran: $($jaws.RunScript("jdKey$k"))"
	Heard "desktop-$k-script"
	if ($k -in 'Help', 'Chats', 'Projects') { Key '{ESC}' }
	Key "%+$($keys[$k])"
	Heard "desktop-$k-keystroke"
	if ($k -in 'Help', 'Chats', 'Projects') { Key '{ESC}' }
}
$jaws.RunScript('jdKeyMessage') | Out-Null
Key 'What is a good name for a cat?{ENTER}'
$jaws.RunScript('jdKeyLatest') | Out-Null
Start-Sleep 6
Heard 'desktop-conversation'
Stop-Process -Id $claude.Id

# 2. The same scripts on a frozen copy of real claude.ai markup.
$claude = Claude '/chat/live'
foreach ($k in 'Latest', 'Message') { $jaws.RunScript("jdKey$k") | Out-Null; Heard "live-$k-script" }
} else { $claude = Claude '/chat/live' }

# 3. The Chrome extension's code under real JAWS. Alt+Shift keys pass through JAWS to the page.
# Chrome for Testing won't load an unpacked extension from the command line, so its DevTools port
# loads JAWDE's own files into every page, the way the extension would. CI only.
$cr = Start-Process $Chrome -PassThru -ArgumentList "--user-data-dir=C:\cr", '--no-first-run', '--remote-debugging-port=9222', 'about:blank'
Start-Sleep 6
node test/jaws/cdp.mjs open http://127.0.0.1:8123/chat/c1
Start-Sleep 5
$crWin = $null; foreach ($p in Get-Process chrome) { if ($p.MainWindowHandle -ne 0) { $crWin = $p } }
Front $crWin
function Page($what) { "page: $(node test/jaws/cdp.mjs "JSON.stringify({ jawde: !!document.getElementById('jawde-root'), strip: document.getElementById('jawde-strip')?.innerText.replace(/\n/g, ' | '), focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').slice(0, 60) })")" }
function Shot($name) {
	Add-Type -AssemblyName System.Drawing
	$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
	$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
	[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
	$bmp.Save("$Out\$name.png")
}
Page
Shot 'chrome-open'
Heard 'chrome-open' $crWin
foreach ($k in 'm', 'l', 'h') { Key "%+$k"; Page; Shot "chrome-alt-shift-$k"; Heard "chrome-alt-shift-$k" $crWin; if ($k -eq 'h') { Key '{ESC}' } }
Key '%+m'
Key 'What is a good name for a cat?{ENTER}'
Key '%+l'
Start-Sleep 6
Page
Heard 'chrome-conversation' $crWin
