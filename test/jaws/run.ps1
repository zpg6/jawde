# Drives real JAWS on a Windows runner and records what it says, step by step.
# JAWS demo mode has no speech server, so a test-only script writes JAWS's own Speech History to a file.
# Every step waits until JAWS's pop-ups are closed, the right window is in front, and the page has a
# usable message box with nothing over it; a step that never gets there fails the run.
param([string]$JawsDir, [string]$Chrome, [string]$Only = 'all', [string]$Out = "$PWD\jaws-speech")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$settings = (Get-ChildItem "$env:APPDATA\Freedom Scientific\JAWS\*\Settings\enu" -Directory | Select-Object -Last 1).FullName

# Test-only additions to the installed claude.jss, never part of what users install. The install test adds them
# after it has installed JAWDE the way she would.
function TestScripts {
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

; What picking the first chat in the Chats list does, without JAWS's dialog.
Script jdTestPick ()
	var string names, string idx
	gjdPath = "/chat/"
	gjdTitle = "Chats"
	if jdItems (names, idx) then
		jdOpen (idx, 1)
	EndIf
EndScript

; Ready: the message box is reachable (UIA leaves out what a pop-up hides) and Claude isn't replying.
Script jdTestReady ()
	var string r = "0"
	if jdFind (jdComposer, 0) && !jdBusy () then
		r = "1"
	EndIf
	jdTestWrite ("C:\\jaws-ready.txt", r)
EndScript

; Where JAWS is: its settings, the app, the window and focus, and the page's headings (in order, one lap).
Script jdTestWhere ()
	var handle main = GetAppMainWindow (GetFocus ()), string s, string h, string first, int n
	s = "config: " + GetActiveConfiguration () + "\napp: " + GetAppFileName () + "\nwindow: " + GetWindowName (main) + " [" + GetWindowClass (main) + "]\nfocus: " + GetObjectName () + " [" + GetWindowClass (GetFocus ()) + "]\nvirtual cursor: " + IntToString (IsVirtualPCCursor ()) + ", forms mode: " + IntToString (IsFormsModeActive ())
	if jdFind (GetWindowName (main), UIA_DocumentControlTypeId) then
		s = s + "\na document named like the window: yes"
	else
		s = s + "\na document named like the window: no"
	EndIf
	SpeechOff ()
	if MoveToHeading (S_TOP, 0) then
		first = GetCurrentHeading ()
		h = first
		while n < 60 && (n == 0 || h != first)
			s = s + "\nheading: " + h
			n = n + 1
			if !MoveToHeading (S_NEXT, 0) then
				n = 60
			EndIf
			h = GetCurrentHeading ()
		EndWhile
	EndIf
	SpeechOn ()
	jdTestWrite ("C:\\jaws-where.txt", s)
EndScript
'@
& "$JawsDir\scompile.exe" "$settings\claude.jss"
}
if ($Only -notin 'install', 'setup') { TestScripts }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace W -Name U -MemberDefinition @'
[DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
// Windows lets a program take the foreground only just after it sent a key, or the runner's own console, which
// now opens on top, keeps it. F24: no app or JAWS binds it, where Alt alone would open a menu.
public static bool Front(IntPtr h) { keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero); return SetForegroundWindow(h); }
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
[StructLayout(LayoutKind.Sequential)] public struct AppBar { public int size; public IntPtr wnd; public uint msg, edge; public int l, t, r, b; public IntPtr param; }
[DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint m, ref AppBar d);
// ABM_SETSTATE to ABS_AUTOHIDE; returns ABM_GETSTATE.
public static uint AutoHideTaskbar() { var d = new AppBar { wnd = FindWindow("Shell_TrayWnd", null), param = (IntPtr)1 }; d.size = Marshal.SizeOf(d); SHAppBarMessage(10, ref d); return (uint)SHAppBarMessage(4, ref d); }
'@
$jaws = New-Object -ComObject FreedomSci.JawsApi
Start-Process node -ArgumentList 'test/jaws/server.mjs' -WindowStyle Hidden
# JAWS's sign-in, activation and wizard windows can show at any time; a closer runs for the whole run.
$pop = Start-Process pwsh -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-File', "$PSScriptRoot\popups.ps1", 'C:\popups.log'

# JAWS's own windows that can take focus mid-run: the account prompt, the demo-mode notice, the wizard.
$POPUPS = 'Account Sign In', 'JAWS Activation', 'JAWS Startup Wizard', 'Startup Wizard'
function Close-Popups { foreach ($t in $POPUPS) { $h = [W.U]::FindWindow([NullString]::Value, $t); if ($h -ne [IntPtr]::Zero) { [W.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; "closed JAWS window: $t"; Start-Sleep 1 } } }
function Ready($p, [scriptblock]$pageOk, $what) {
	$why = ''
	foreach ($i in 1..40) {
		Close-Popups
		$p.Refresh()
		[W.U]::Front($p.MainWindowHandle) | Out-Null
		Start-Sleep 1
		if ([W.U]::GetForegroundWindow() -ne $p.MainWindowHandle) { $why = 'another window is in front'; continue }
		if (-not (& $pageOk)) { $why = 'no usable message box yet'; Start-Sleep 1; continue }
		return
	}
	throw "never ready for ${what}: $why"
}
$deskOk = { $jaws.RunScript('jdTestReady') | Out-Null; Start-Sleep 1; (Get-Content C:\jaws-ready.txt -Raw -Encoding Unicode).Trim() -eq '1' }
$READY = "(() => { const box = [...document.querySelectorAll('[data-testid=chat-input]')].find((b) => b.checkVisibility() && !b.closest('[aria-hidden=true], [inert]')); const pop = [...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open]')].some((d) => d.checkVisibility()); if (!document.hasFocus()) return 'elsewhere'; return !!box && !pop && /^\/(new|chat\/)/.test(location.pathname); })()"
# Keyboard focus can sit in Chrome's address bar, where her keys never reach the page; F6 moves it in.
$chromeOk = { $r = node test/jaws/cdp.mjs $READY; if ($r -eq '"elsewhere"') { [System.Windows.Forms.SendKeys]::SendWait('{F6}'); Start-Sleep 1; return $false }; $r -eq 'true' }

function Key($k) { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep 3 }
function Shot($name) {
	$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
	$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
	[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
	$bmp.Save("$Out\$name.png")
}
function Dump { $jaws.RunScript('jdTestDump') | Out-Null; Start-Sleep 1; if (Test-Path C:\jaws-history.txt) { Get-Content C:\jaws-history.txt -Raw -Encoding Unicode } else { '' } }
function Save($name, $text) { Set-Content "$Out\$name.txt" $text; "=== $name`n$text" }
function Claude($path) {
	$env:STANDIN_URL = "http://127.0.0.1:8123$path"
	$p = Start-Process 'C:\Claude\Claude.exe' -PassThru
	Start-Sleep 6
	Ready $p $deskOk "Claude.exe $path"
	Dump | Out-Null # start each pass from an empty history
	$p
}
# One desktop step: ready, run, then what JAWS said.
function Desk($name, [scriptblock]$act) { Ready $script:claude $deskOk $name; & $act; Start-Sleep 3; Save "desktop-$name" (Dump) }

if ($Only -eq 'signin') {
	. "$PSScriptRoot\signin.ps1"
	# Without an email, only the hand-off is tested: a code sent by signin-code.yml arrives here intact.
	if (!$email) { $c = SigninCode 'the hand-off test'; "the code arrived intact: $($c -ceq 'TEST-123456')"; return }
	. "$PSScriptRoot\realapp.ps1"; return
}
if ($Only -eq 'setup') { . "$PSScriptRoot\setup.ps1"; return }
if ($Only -in 'realapp', 'install') { . "$PSScriptRoot\realapp.ps1"; return }
if ($Only -eq 'bench') { . "$PSScriptRoot\bench.ps1"; return }

# 1. The Claude desktop scripts, on the stand-in page.
if ($Only -eq 'all') {
	$claude = Claude '/chat/c1'
	$jaws.RunScript('jdTestKeys') | Out-Null; Start-Sleep 1
	"=== key bindings`n$(Get-Content C:\jaws-keys.txt -Raw -Encoding Unicode)"
	foreach ($k in 'Help', 'Message', 'Latest', 'Dictate', 'Stop', 'Chats', 'Projects') {
		Desk $k { "jdKey$k ran: $($jaws.RunScript("jdKey$k"))" }
		if ($k -in 'Help', 'Chats', 'Projects') { Key '{ESC}' }
		if ($k -eq 'Projects') { Stop-Process -Id $claude.Id; $claude = Claude '/chat/c1' }
	}
	Desk 'conversation' { $jaws.RunScript('jdKeyMessage') | Out-Null; Start-Sleep 1; Key 'What is a good name for a cat?{ENTER}'; $jaws.RunScript('jdKeyLatest') | Out-Null; Start-Sleep 6 }
	# After L she reads the reply in the virtual cursor while focus stays in the box; M must still be heard.
	Desk 'message-from-reply' { $jaws.RunScript('jdKeyMessage') | Out-Null; Start-Sleep 2 }
	# 2 and Shift+2: from the latest reply back through every message, then forward again.
	Desk 'messages' {
		$jaws.RunScript('jdKeyLatest') | Out-Null; Start-Sleep 2
		foreach ($i in 1..6) { $jaws.RunScript('jdPriorMessage') | Out-Null; Start-Sleep 2 }
		foreach ($i in 1..2) { $jaws.RunScript('jdNextMessage') | Out-Null; Start-Sleep 2 }
	}
	Stop-Process -Id $claude.Id

	# A message that gets no reply: L lands on her own message and says so.
	$claude = Claude '/chat/c1?fail'
	Desk 'no-reply' { $jaws.RunScript('jdKeyMessage') | Out-Null; Start-Sleep 1; Key 'Is this working?{ENTER}'; Start-Sleep 2; $jaws.RunScript('jdKeyLatest') | Out-Null; Start-Sleep 14 }
	# Stop during a reply that streams slowly.
	Stop-Process -Id $claude.Id
	$claude = Claude '/chat/c1?speed=600'
	Desk 'stop-while-replying' { $jaws.RunScript('jdKeyMessage') | Out-Null; Start-Sleep 1; Key 'Tell me a long story.{ENTER}'; Start-Sleep 1; $jaws.RunScript('jdKeyStop') | Out-Null; Start-Sleep 4 }
	Desk 'new-chat' { $jaws.RunScript('jdKeyNewChat') | Out-Null; Start-Sleep 3 }
	# From the new chat, open the first chat as if picked from JAWS's list (the list itself is JAWS's own
	# dialog, shown in the Chats step) and land on its latest reply.
	Stop-Process -Id $claude.Id
	$claude = Claude '/new' # a fresh app: the chat picked has its usual replies, not the stopped one above
	Desk 'chats-pick' { "jdTestPick ran: $($jaws.RunScript('jdTestPick'))"; Start-Sleep 8 }
	Stop-Process -Id $claude.Id

	# What JAWS must have said at each desktop step.
	$heard = @{ 'conversation' = 'Claude responded'; 'message-from-reply' = 'Write your prompt to Claude\W+edit'; 'no-reply' = 'Your last message has no reply'; 'stop-while-replying' = 'stopped'; 'new-chat' = 'Write your prompt to Claude'; 'chats-pick' = 'Claude responded'; 'messages' = 'You said' }
	foreach ($s in $heard.Keys) { if ((Get-Content "$Out\desktop-$s.txt" -Raw) -notmatch $heard[$s]) { throw "JAWS didn't say /$($heard[$s])/ in desktop-$s" } }
	# 2. The same scripts on a frozen copy of real claude.ai markup.
	$claude = Claude '/chat/live'
	foreach ($k in 'Latest', 'Message') { Desk "live-$k" { $jaws.RunScript("jdKey$k") | Out-Null } }
} elseif ($Only -ne 'demo') { $claude = Claude '/chat/live' }

# The demo video: real JAWS and its own voice, recorded off the virtual sound card, with the screen.
if ($Only -eq 'demo') {
	New-Item -ItemType Directory -Force C:\demo | Out-Null
	# JAWS's sign-in, activation and wizard windows show up at any time, mid-take too.
	# Full HD if the runner's display allows it.
	try { Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction Stop } catch { "resolution unchanged: $_" }
	"screen: $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds)"
	# Nothing but the app on screen: the taskbar hides, the runner's console goes down, Claude.exe opens maximized.
	"taskbar auto-hide: $([W.U]::AutoHideTaskbar() -band 1)"
	(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 2
	$env:STANDIN_MAX = '1'
	$cr = Start-Process $Chrome -PassThru -ArgumentList "--user-data-dir=C:\cr", '--no-first-run', '--start-maximized', '--test-type', '--disable-infobars', '--remote-debugging-port=9222', 'about:blank'
	Start-Sleep 6
	$crWin = $null; foreach ($p in Get-Process chrome) { if ($p.MainWindowHandle -ne 0) { $crWin = $p } }
	"chrome maximized: $([W.U]::IsZoomed($crWin.MainWindowHandle))"
	# Where the action is, five times a second, for the auto-zoom.
	$trk = Start-Process node -PassThru -WindowStyle Hidden -ArgumentList 'test/jaws/track.mjs', 'C:\demo\track.jsonl', '9222'
	$psi = [Diagnostics.ProcessStartInfo]::new('ffmpeg', '-y -use_wallclock_as_timestamps 1 -f gdigrab -framerate 30 -draw_mouse 0 -i desktop -use_wallclock_as_timestamps 1 -f dshow -rtbufsize 256M -audio_buffer_size 50 -i audio="CABLE Output (VB-Audio Virtual Cable)" -copyts -c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p -c:a pcm_s16le C:\demo\screen.mkv')
	$psi.RedirectStandardInput = $true; $psi.UseShellExecute = $false
	$vidStart = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
	$vid = [Diagnostics.Process]::Start($psi)
	Start-Sleep 3; if ($vid.HasExited) { throw "ffmpeg stopped at once ($($vid.ExitCode)); see its error above" }
	# Where each part starts in the video, for editing.
	function Mark($what) { "$((([DateTimeOffset]::Now.ToUnixTimeMilliseconds() - $vidStart) / 1000).ToString('0.0')) $what" | Add-Content C:\demo\marks.txt; "mark: $what" }
	function Act($what, [scriptblock]$act, $wait) { Mark $what; & $act; Start-Sleep $wait }
	function PK($k) { node test/jaws/cdp.mjs keys $k | Out-Null }
	function JScript($name) { "  $name ran: $($jaws.RunScript($name))" }
	# Until Claude has finished replying: Alt+Shift+L lands then, and Say All before it reads a page still changing.
	function Replied { foreach ($i in 1..120) { if ((node test/jaws/cdp.mjs "![...document.querySelectorAll('button')].some(b => b.ariaLabel == 'Stop response')") -eq 'true') { return }; Start-Sleep 0.5 } }
	# Her way, as the bench counts it: from the top of the page, H until she is on Claude's reply, sixteen
	# headings down in this chat. She hears each one out: a script run through JAWS's API doesn't cut JAWS off
	# as her key would, so a faster pace queues the headings into the next part.
	$onReply = "(() => { const a = [...document.querySelectorAll('[role=article]')].at(-1), f = document.activeElement; return f === a || (a.contains(f) && /^H\d$/.test(f.tagName)); })()"
	function Hunt {
		"  forms mode off: $($jaws.RunFunction('TurnOffFormsMode'))"; JScript 'TopOfFile'; Start-Sleep 2
		foreach ($i in 1..16) { JScript 'MoveToNextHeading'; Start-Sleep 4; if ((node test/jaws/cdp.mjs $onReply) -eq 'true') { "  on the reply after $i"; break } }
	}
	Start-Sleep 2

	# BEFORE: plain JAWS in a ten-message chat, the way she had to do it.
	Mark 'before'
	node test/jaws/cdp.mjs go 'http://127.0.0.1:8123/chat/k1?demo&speed=120'
	[W.U]::Front($crWin.MainWindowHandle) | Out-Null
	Start-Sleep 8
	Mark 'before: find the message box by tabbing'
	# By its name: the page keeps a hidden copy of the box, also chat-input, and Tab lands in it too.
	foreach ($i in 1..30) {
		if ((node test/jaws/cdp.mjs "document.activeElement.ariaLabel || ''") -eq '"Write your prompt to Claude"') { break }
		[System.Windows.Forms.SendKeys]::SendWait('{TAB}'); Start-Sleep 1.3
	}
	Act 'ask' { node test/jaws/cdp.mjs type 'What is an easy dinner with potatoes and leeks?' | Out-Null } 12
	Mark 'before: hunt for the reply, heading by heading'
	Hunt

	# AFTER: the same chat and question, with JAWDE.
	Mark 'after'
	node test/jaws/cdp.mjs open 'http://127.0.0.1:8123/chat/k1?demo&speed=120'
	Ready $crWin $chromeOk 'the demo'
	# JAWS reads out the page as it opens, then JAWDE says it is ready. Every wait below lets JAWS finish
	# at its default pace, measured from takes, so no part's speech runs into the next.
	Start-Sleep 14
	Act 'message box' { PK M } 5
	Act 'ask' { node test/jaws/cdp.mjs type 'What is an easy dinner with potatoes and leeks?' | Out-Null } 1
	Act 'wait for the reply' { PK L; Replied } 8
	# Say All reads to the end of the page and stops there: FSAPI's StopSpeech cuts only the line it's on.
	Act 'read it all' { $jaws.RunScript('SayAll') | Out-Null } 60
	Act 'follow-up' { PK M; Start-Sleep 2; node test/jaws/cdp.mjs type 'Make it vegan.' | Out-Null; Start-Sleep 1; PK L; Replied } 8
	Act 'read the follow-up' { $jaws.RunScript('SayAll') | Out-Null } 36
	Act 'older chats' { PK C } 9
	Act 'open one' { PK Enter } 11
	Act 'help' { PK H } 16
	Act 'close help' { PK Escape } 7

	# DESKTOP: the stand-in Claude.exe with JAWDE's JAWS scripts. It is our own Electron app, so its
	# DevTools port can feed the tracker; JAWS ignores keys a program types, so its keys run through JAWS's API.
	Stop-Process -Id $trk.Id; Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
	$env:CDP_PORT = '9223'
	function StandIn($path) {
		$env:STANDIN_URL = "http://127.0.0.1:8123$path"
		$p = Start-Process 'C:\Claude\Claude.exe' -PassThru -ArgumentList '--remote-debugging-port=9223'
		Start-Sleep 7; $p.Refresh(); Ready $p $deskOk "Claude.exe $path"; "  Claude.exe maximized: $([W.U]::IsZoomed($p.MainWindowHandle))"; $p
	}
	$trk = Start-Process node -PassThru -WindowStyle Hidden -ArgumentList 'test/jaws/track.mjs', 'C:\demo\track.jsonl', '9223'
	Mark 'desktop after'
	$dk = StandIn '/chat/k1?demo&speed=120'
	Start-Sleep 10 # JAWS reads the desktop as the app opens, then the page
	Act 'desktop: message box' { JScript 'jdKeyMessage' } 5
	Act 'desktop: ask' { node test/jaws/cdp.mjs type 'What is an easy dinner with potatoes and leeks?' | Out-Null } 1
	Act 'desktop: wait for the reply' { JScript 'jdKeyLatest'; Replied } 9
	Act 'desktop: previous message' { JScript 'jdPriorMessage' } 6
	Act 'desktop: next message' { JScript 'jdNextMessage' } 7
	Stop-Process -Id $trk.Id
	Mark 'end'
	# Narration for the edit, so the video speaks for itself: JAWS says each title card and key on its own,
	# between "narrate: <id>" and "narrated" marks, and the edit cuts the clips from jaws.wav.
	$narration = Get-Content test/jaws/narration.json -Raw | ConvertFrom-Json
	foreach ($n in $narration.PSObject.Properties) {
		Mark "narrate: $($n.Name)"
		$jaws.SayString($n.Value, $false) | Out-Null
		Start-Sleep -Milliseconds (1500 + 115 * $n.Value.Length); Mark 'narrated'
	}
	$vid.StandardInput.Write('q'); $vid.WaitForExit(30000) | Out-Null
	Copy-Item C:\popups.log C:\demo\popups.log -ErrorAction SilentlyContinue
	if (Test-Path C:\demo\popups.log) { 'JAWS windows:'; Get-Content C:\demo\popups.log | Select-String -NotMatch '^\d+ seen ' }
	# JAWS's voice came in through VB-CABLE with the picture, on ffmpeg's one clock.
	ffmpeg -y -v error -i C:\demo\screen.mkv -vn C:\demo\jaws.wav
	ffmpeg -y -v error -i C:\demo\screen.mkv -c:v copy -c:a aac -b:a 128k C:\demo\jawde-demo-raw.mp4
	ffmpeg -hide_banner -i C:\demo\jaws.wav -af astats=measure_perchannel=none -f null - 2>&1 | Select-String 'RMS level dB|Peak level dB' | ForEach-Object { "JAWS's voice: $_" }
	"video start (epoch ms): $vidStart" | Add-Content C:\demo\marks.txt
	# Both streams carry wall-clock times: where each begins is how the edit lines up picture, voice and marks.
	foreach ($s in @{ v = 'video'; a = 'audio' }.GetEnumerator()) {
		$t = (ffprobe -v error -select_streams "$($s.Key):0" -show_entries packet=pts_time -read_intervals '%+#1' -of csv=p=0 C:\demo\screen.mkv) -split ',' | Select-Object -First 1
		"$($s.Value) first (epoch ms): $([math]::Round([double]$t * 1000))" | Add-Content C:\demo\marks.txt
	}
	Get-Content C:\demo\marks.txt
	# Into the workspace: the artifact upload can't mix drives (the workspace is on D:).
	Copy-Item C:\demo "$PWD\demo" -Recurse -Force
	Get-ChildItem "$PWD\demo" | Select-Object Name, Length
	return
}

# 3. The Chrome extension's code under real JAWS. Alt+Shift keys pass through JAWS to the page.
# Chrome for Testing won't load an unpacked extension from the command line, so its DevTools port
# loads JAWDE's own files into every page, the way the extension would. CI only.
$cr = Start-Process $Chrome -PassThru -ArgumentList "--user-data-dir=C:\cr", '--no-first-run', '--remote-debugging-port=9222', 'about:blank'
Start-Sleep 6
node test/jaws/cdp.mjs open http://127.0.0.1:8123/chat/c1
Start-Sleep 4
$crWin = $null; foreach ($p in Get-Process chrome) { if ($p.MainWindowHandle -ne 0) { $crWin = $p } }
function Page { "page: $(node test/jaws/cdp.mjs "JSON.stringify({ jawde: !!document.getElementById('jawde-root'), strip: document.getElementById('jawde-strip')?.innerText.replace(/\n/g, ' | '), focus: document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').slice(0, 60) })")" }
# In Chrome the test can't run the scripts that save JAWS's history, so JAWS speaks a marker before each
# step and the history, saved once at the end, is split at the markers.
function Mark($name) { $jaws.SayString("Step $name.", $false) | Out-Null; Start-Sleep 1 }
function Step($name, [scriptblock]$act) { Ready $crWin $chromeOk "Chrome $name"; Start-Sleep 2; Mark $name; & $act; Start-Sleep 3; Page; Shot "chrome-$name" }

# A user reaches the page by switching to it, and JAWS reads it then. DevTools loaded it behind JAWS's back,
# so the test switches away and back; otherwise JAWS takes the first key's focus change for the window change.
function SwitchBack { [W.U]::Front([W.U]::FindWindow('Shell_TrayWnd', $null)) | Out-Null; Start-Sleep 2; [W.U]::Front($crWin.MainWindowHandle) | Out-Null; Start-Sleep 3 }
# Chrome started on about:blank, so switching back lands in its address bar; F6 takes her into the page.
Step 'open' { SwitchBack; if ((node test/jaws/cdp.mjs 'document.hasFocus()') -ne 'true') { [System.Windows.Forms.SendKeys]::SendWait('{F6}'); Start-Sleep 4 } }
# Windows' Alt+Shift (its keyboard-language switch) swallows program-typed Alt+Shift keys, so they go to
# the page as trusted key events over DevTools; JAWS has no Alt+Shift keys of its own to miss.
function PageKey($k) { node test/jaws/cdp.mjs keys $k; Start-Sleep 3 }
foreach ($k in 'M', 'L', 'H') { Step "alt-shift-$k" { PageKey $k }; if ($k -eq 'H') { node test/jaws/cdp.mjs keys Escape; Start-Sleep 1 } }
# Her case: Alt+Shift+M right after coming back to Chrome.
Step 'M-after-switch' { SwitchBack; PageKey 'M' }
Step 'conversation' { PageKey 'M'; node test/jaws/cdp.mjs type 'What is a good name for a cat?'; Start-Sleep 1; PageKey 'L'; Start-Sleep 6 }
Mark 'end'
Ready $claude $deskOk 'saving the history'
$all = Dump
$parts = [regex]::Split($all, '(?m)^\s*Step ([\w-]+)\.\s*$')
for ($i = 1; $i -lt $parts.Count - 1; $i += 2) { if ($parts[$i] -ne 'end') { Save "chrome-$($parts[$i])" $parts[$i + 1].Trim() } }
if ($parts[0].Trim()) { Save 'chrome-before' $parts[0].Trim() }
# What JAWS must have said at each step. The first M follows the harness's F6 out of the address bar, where JAWS
# names only the window; forms mode in the box is what counts there. Her cases (M-after-switch, conversation) need the label.
$heard = @{ 'alt-shift-M' = 'Type in text'; 'M-after-switch' = 'Write your prompt to Claude\W+edit'; 'alt-shift-L' = 'Claude responded'; 'conversation' = 'Write your prompt to Claude\W+edit' }
foreach ($s in $heard.Keys) { if ((Get-Content "$Out\chrome-$s.txt" -Raw) -notmatch $heard[$s]) { throw "JAWS didn't say /$($heard[$s])/ in chrome-$s" } }

if (Test-Path C:\popups.log) { 'JAWS windows:'; Get-Content C:\popups.log | Select-String -NotMatch '^\d+ seen ' }
