# The benchmark, dot-sourced by run.ps1 -Only bench: the keys she presses, and the words JAWS says on the
# way, to reach four everyday places in chats of 4, 10 and 30 messages. Each place is reached the way most
# JAWS users do, the way an expert does, and with JAWDE, in Chrome and then in the desktop app.
# JAWS's speech is saved after every key, so each walk stops where she would: when JAWS says the place, or
# the page shows she is there. Writes bench.json and bench.md.
# JAWS's own shared scripts: wherever this JAWS keeps default.jkm.
$jkm = Get-ChildItem "$env:ProgramData\Freedom Scientific", $JawsDir -Recurse -Filter default.jkm -ErrorAction Ignore | ForEach-Object FullName
'=== default.jkm'; $jkm
$shared = Split-Path ($jkm | Where-Object { $_ -match '\\enu\\' } | Select-Object -First 1)
# JAWS ignores keys a program types, so its own keys run as the scripts default.jkm binds them to.
$bound = @{}; $section = ''
foreach ($l in Get-Content "$shared\default.jkm") {
	if ($l -match '^\[(.+)\]') { $section = $Matches[1] }
	elseif ($section -ne 'Laptop Keys' -and $l -match '^([^;=]+)=(\w+)' -and -not $bound[$Matches[1]]) { $bound[$Matches[1]] = $Matches[2] }
}
$KEYS = 'H', 'Shift+H', 'E', 'B', 'DownArrow', 'Control+Home', 'Enter', 'JAWSKey+F6', 'JAWSKey+F7'
'=== JAWS keys and their scripts'; foreach ($k in $KEYS) { "$k = $($bound[$k])" }

# JAWS ships Chrome's scripts compiled only, so a speech dump can't join them (a user chrome.jss would shadow
# them). JAWS's own Insert+Space, Control+H copies its speech history in any app.
# The history is cleared only once a copy has landed, so a busy JAWS never loses what it said.
function Said {
	foreach ($i in 1..3) {
		Set-Clipboard -Value 'jd-none'
		$jaws.RunScript('CopySpeechHistoryToClipboard') | Out-Null; Start-Sleep -Milliseconds 300
		$h = "$(Get-Clipboard -Raw)"
		if ($h -ne 'jd-none') { break }
	}
	$jaws.RunFunction('ClearSpeechHistory') | Out-Null
	# JAWS names the copy script as it runs, and marks up roles and states with control characters.
	($h -replace 'jd-none|Copy speech history to clipboard\.?', '' -replace '[\x1d\x1e\s]+', ' ').Trim()
}
$jaws.SayString('Bench probe one two three.', $false) | Out-Null; Start-Sleep 1
$probe = Said; "=== speech through the clipboard: '$probe'"
if ($probe -notmatch 'Bench probe') { throw "JAWS's speech history didn't reach the clipboard" }
function Page($e) { (node test/jaws/cdp.mjs $e) -eq 'true' }
$JD = @{ L = 'Latest'; M = 'Message'; D = 'Dictate'; P = 'Projects' }
# One key as she presses it; returns how many keys that was.
function Press($k) {
	Close-Popups | Out-Host
	if ($k -match '^jawde:(.)$') {
		if (-not $desk) { node test/jaws/cdp.mjs keys $Matches[1] | Out-Null; Start-Sleep 3; return 1 }
		$jaws.RunScript("jdKey$($JD[$Matches[1]])") | Out-Null
		Start-Sleep 4; return 1
	}
	# A JAWS list dialog may hold the script call until it closes, so its keys come from another process,
	# through JAWS, since other programs' keys can't reach JAWS's windows. One left open is closed.
	if ($k -match '^list:([^:]+):([^:]+):(.+)$') {
		$typed = $Matches[3] -split ' '
		$job = Start-Job {
			param($title, $ks)
			Add-Type -Namespace L -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
			$j = New-Object -ComObject FreedomSci.JawsApi
			foreach ($i in 1..20) { if ([L.U]::FindWindow([NullString]::Value, $title) -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 500 }
			Start-Sleep 1
			foreach ($k in $ks) { $r = $j.RunFunction("TypeKey(""$k"")"); "$k through JAWS: $r"; Start-Sleep 1 }
			$h = [L.U]::FindWindow([NullString]::Value, $title)
			if ($h -ne [IntPtr]::Zero) { "$title still open; closing it"; [L.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
		} -ArgumentList $Matches[2], $typed
		$jaws.RunScript($bound[$Matches[1]]) | Out-Null
		Wait-Job $job -Timeout 30 | Out-Null; Receive-Job $job | Out-Host; Remove-Job $job -Force; Start-Sleep 1
		return 1 + $typed.Count
	}
	if ($k -eq 'Escape') { $jaws.RunFunction('TurnOffFormsMode') | Out-Null }
	elseif ($k -match '^\+?\{') { [System.Windows.Forms.SendKeys]::SendWait($k) }
	elseif (-not $jaws.RunScript($bound[$k])) { throw "JAWS didn't run $k ($($bound[$k]))" }
	Start-Sleep -Milliseconds 700; 1
}

$CAP = 40
$projects = "/\/projects$/.test(location.pathname) || /^Projects/.test(document.querySelector('#jawde-dialog[open]')?.textContent)"
# She starts in the message box, just after Claude replied, or reading that reply: there by JAWS's own
# Escape and Shift+H, so JAWS's cursor and the browser's focus are wherever JAWS leaves them.
# The named one: the page keeps a hidden, unnamed copy of the box, also chat-input, ahead of it.
$BOX = "[...document.querySelectorAll('[data-testid=chat-input]')].find((e) => e.ariaLabel).focus()"
# Each task: where she starts, what JAWS says on arrival, where focus is on arrival (or for Projects, the page
# or JAWDE's list being open), what shows the job is done, and the ways there: keys pressed once, a key
# pressed until arrival (at most $CAP times), then the keys that finish the job.
$TASKS = @(
	@{ task = 'Latest reply'; from = 'box'; say = { if ($n -eq 4) { 'To make it gluten free' } else { "Answer $($n / 2)\b" } }
		at = "(() => { const a = [...document.querySelectorAll('[role=article]')].at(-1), f = document.activeElement; return f === a || (a.contains(f) && /^H\d$/.test(f.tagName)); })()"
		ways = @(
			@{ way = 'Esc, Ctrl+Home, H…'; who = 'Typical'; pre = 'Escape', 'Control+Home'; step = 'H' }
			@{ way = 'Esc, Ctrl+Home, Down…'; who = 'Typical'; pre = 'Escape', 'Control+Home'; step = 'DownArrow' }
			@{ way = 'Shift+Tab…'; who = 'Typical'; step = '+{TAB}' }
			@{ way = 'Esc, Shift+H…'; who = 'Expert'; pre = @('Escape'); step = 'Shift+H' }
			@{ way = 'Insert+F6, End, Enter'; who = 'Expert'; pre = @('list:JAWSKey+F6:Heading List:End Enter') }
			@{ way = 'Alt+Shift+L'; who = 'JAWDE'; pre = @('jawde:L') }) }
	@{ task = 'Message box'; from = 'reply'; say = { 'Write your prompt to Claude' }
		# Focus stays in the box while JAWS reads the reply, so only what JAWS says counts as arriving.
		done = "document.activeElement?.ariaLabel === 'Write your prompt to Claude'"
		ways = @(
			@{ way = 'Tab…'; who = 'Typical'; step = '{TAB}' }
			@{ way = 'Down…, Enter'; who = 'Typical'; step = 'DownArrow'; fin = @('Enter') }
			@{ way = 'E…, Enter'; who = 'Expert'; step = 'E'; fin = @('Enter') }
			@{ way = 'Alt+Shift+M'; who = 'JAWDE'; pre = @('jawde:M') }) }
	@{ task = 'Start dictation'; from = 'box'; say = { '\bDictate\b|Dictating' }
		done = "[...document.querySelectorAll('button')].some((b) => b.ariaLabel === 'Stop dictation')"
		ways = @(
			@{ way = 'Tab…, Enter'; who = 'Typical'; step = '{TAB}'; fin = @('{ENTER}') }
			@{ way = 'Esc, B…, Enter'; who = 'Expert'; pre = @('Escape'); step = 'B'; fin = @('Enter') }
			@{ way = 'Alt+Shift+D'; who = 'JAWDE'; pre = @('jawde:D') }) }
	@{ task = 'Projects'; from = 'box'; say = { 'Projects link|link Projects' }
		at = $projects; done = $projects
		ways = @(
			@{ way = 'Esc, Ctrl+Home, Down…, Enter'; who = 'Typical'; pre = 'Escape', 'Control+Home'; step = 'DownArrow'; fin = @('Enter') }
			@{ way = 'Shift+Tab…, Enter'; who = 'Typical'; step = '+{TAB}'; fin = @('{ENTER}') }
			@{ way = 'Insert+F7, P, Enter'; who = 'Expert'; pre = @('list:JAWSKey+F7:Links List:p Enter') }
			@{ way = 'Alt+Shift+P'; who = 'JAWDE'; pre = @('jawde:P'); close = $true }) }
)

$results = [Collections.Generic.List[object]]::new()
function Trial($app, $t, $w, $n) {
	$jawde = $w.who -eq 'JAWDE'
	$url = "http://127.0.0.1:8123/chat/b$n"
	# Chrome gets JAWDE's code only for JAWDE's runs; the desktop app's JAWDE is its JAWS scripts.
	node test/jaws/cdp.mjs $(if ($jawde -and -not $desk) { 'open' } else { 'go' }) $url | Out-Null
	Start-Sleep 3
	Ready $win $usable "$app $($t.task) $n $($w.way)" | Out-Host
	if (-not $desk -and (Page "!!document.getElementById('jawde-root')") -ne $jawde) { throw "JAWDE should be $(if ($jawde) { 'on' } else { 'off' })" }
	node test/jaws/cdp.mjs $BOX | Out-Null; Start-Sleep 2
	if ($t.from -eq 'reply') { $jaws.RunFunction('TurnOffFormsMode') | Out-Null; $jaws.RunScript($bound['Shift+H']) | Out-Null; Start-Sleep 1 }
	$jaws.StopSpeech() | Out-Null; $start = Said
	$say = & $t.say
	$heard = @(); $keys = 0; $hit = $false
	foreach ($k in (@($w.pre) + @(if ($w.step) { @($w.step) * $CAP }) | Where-Object { $_ })) {
		$keys += Press $k
		$said = Said; $heard += $said
		if ($said -match $say -or ($t.at -and (Page $t.at))) { $hit = $true; break }
	}
	if ($hit) { foreach ($k in $w.fin) { $keys += Press $k; $heard += Said } }
	$ok = $hit -and (-not $t.done -or (Page $t.done))
	# The desktop's Projects list is JAWS's own dialog, heard by now.
	if ($w.close -and $desk) { $h = [W.U]::FindWindow([NullString]::Value, 'Projects'); if ($h -ne [IntPtr]::Zero) { [W.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }; Start-Sleep 1 }
	$r = [ordered]@{ app = $app; task = $t.task; messages = $n; who = $w.who; way = $w.way; keys = $keys; ok = $ok; hit = $hit; capped = -not $hit -and !!$w.step
		words = [regex]::Matches(($heard -join ' '), '[\p{L}\p{N}]+').Count; heard = $heard; start = $start }
	"$app | $($t.task) | $n | $($w.way) | keys $keys | words $($r.words) | $(if ($ok) { 'arrived' } elseif ($hit) { 'arrived, not done' } else { 'never arrived' })" | Out-Host
	$r
}
function Bench($app) {
	# All of Chrome's plain-JAWS runs come before its JAWDE runs, so no page keeps JAWDE by mistake.
	$runs = foreach ($n in 4, 10, 30) { foreach ($t in $TASKS) { foreach ($w in $t.ways) { @{ n = $n; t = $t; w = $w } } } }
	foreach ($x in $runs | Sort-Object -Stable { $_.w.who -eq 'JAWDE' }) {
		# JAWS's demo-mode notices can take focus mid-walk; such a walk runs again.
		try { $r = Trial $app $x.t $x.w $x.n; if ("$($r.heard)" -match 'Authoriz|Activation|Account Sign In') { 'a JAWS notice cut in; again' | Out-Host; $r = Trial $app $x.t $x.w $x.n }; $results.Add($r) }
		catch { "$app | $($x.t.task) | $($x.n) | $($x.w.way) | error: $_"; $results.Add([ordered]@{ app = $app; task = $x.t.task; messages = $x.n; who = $x.w.who; way = $x.w.way; ok = $false; error = "$_" }) }
		ConvertTo-Json -InputObject $results.ToArray() -Depth 4 | Set-Content "$Out\bench.json"
	}
}

# One app per run, as the workflow's matrix sets it: JAWS's 40-minute demo mode won't hold both.
if ($env:BENCH_APP -ne 'Desktop') {
	$cr = Start-Process $Chrome -PassThru -ArgumentList "--user-data-dir=C:\cr", '--no-first-run', '--remote-debugging-port=9222', 'about:blank'
	Start-Sleep 6
	node test/jaws/cdp.mjs go http://127.0.0.1:8123/chat/b4; Start-Sleep 3
	$win = $null; foreach ($p in Get-Process chrome) { if ($p.MainWindowHandle -ne 0) { $win = $p } }
	$desk = $false; $usable = $chromeOk
	Bench 'Chrome'
	Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
}
# The desktop app: the stand-in Claude.exe, its DevTools port for setting where she starts.
if ($env:BENCH_APP -ne 'Chrome') {
	$env:CDP_PORT = '9223'; $env:STANDIN_URL = 'http://127.0.0.1:8123/chat/b4'
	$win = Start-Process 'C:\Claude\Claude.exe' -PassThru -ArgumentList '--remote-debugging-port=9223'
	Start-Sleep 7; $win.Refresh()
	$desk = $true; $usable = $deskOk
	Bench 'Desktop'
}
node test/jaws/bench-table.mjs "$Out\bench.json" | Set-Content "$Out\bench.md"
Get-Content "$Out\bench.md"
