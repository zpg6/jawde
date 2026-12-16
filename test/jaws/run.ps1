# Drives real JAWS on a Windows runner and records what it says, key by key.
# JAWS demo mode has no speech server, so a test-only script writes JAWS's own Speech History to a file.
param([string]$JawsDir, [string]$Out = "$PWD\jaws-speech")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$settings = (Get-ChildItem "$env:APPDATA\Freedom Scientific\JAWS\*\Settings\enu" -Directory | Select-Object -Last 1).FullName

# The helper is added to the installed claude.jss only here, never in what users install.
Add-Content "$settings\claude.jss" @'

Script jdTestDump ()
	var object fso = CreateObjectEx ("Scripting.FileSystemObject", True), object f
	f = fso.CreateTextFile ("C:\\jaws-history.txt", True, True)
	f.Write (GetSpeechHistory ())
	f.Close ()
	ClearSpeechHistory ()
EndScript
'@
& "$JawsDir\scompile.exe" "$settings\claude.jss"

Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$jaws = New-Object -ComObject FreedomSci.JawsApi

# The stand-in Claude desktop app: Electron renamed Claude.exe, showing the claude.ai stand-in.
Start-Process node -ArgumentList 'test/jaws/server.mjs' -WindowStyle Hidden
$claude = Start-Process "C:\Claude\Claude.exe" -PassThru
Start-Sleep 8
[W.U]::SetForegroundWindow($claude.MainWindowHandle) | Out-Null
Start-Sleep 3

function Heard([string]$name) {
	Start-Sleep 3
	$jaws.RunScript('jdTestDump') | Out-Null
	Start-Sleep 1
	$text = if (Test-Path C:\jaws-history.txt) { Get-Content C:\jaws-history.txt -Raw -Encoding Unicode } else { '(no speech history file)' }
	Set-Content "$Out\$name.txt" $text
	"=== $name`n$text"
}
$jaws.RunScript('jdTestDump') | Out-Null  # start from an empty history

# Each JAWDE key twice: run its script directly, then press the real keystroke.
$keys = [ordered]@{ Help = 'h'; Message = 'm'; Latest = 'l'; Dictate = 'd'; Stop = 'x'; Chats = 'c'; Projects = 'p' }
foreach ($k in $keys.Keys) {
	"jdKey$k ran: $($jaws.RunScript("jdKey$k"))"
	Heard "$k-script"
	if ($k -in 'Help', 'Chats', 'Projects') { [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1 }
	[System.Windows.Forms.SendKeys]::SendWait("%+$($keys[$k])")
	Heard "$k-keystroke"
	if ($k -in 'Help', 'Chats', 'Projects') { [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1 }
}

# A whole conversation: message box, type, send, wait, land on the reply.
$jaws.RunScript('jdKeyMessage') | Out-Null
[System.Windows.Forms.SendKeys]::SendWait('What is a good name for a cat?{ENTER}')
Start-Sleep 1
$jaws.RunScript('jdKeyLatest') | Out-Null
Start-Sleep 6
Heard 'conversation'
