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

# JAWS ships Chrome's scripts compiled only, so the speech dump can't join them; a user chrome.jss would shadow
# them. JAWS's own functions run anywhere: the history goes out through the clipboard instead.
'=== shared Chrome scripts'; Get-ChildItem $shared -Filter 'chrome.*' | ForEach-Object Name
'=== history keys'; $bound.GetEnumerator() | Where-Object Value -match 'History|Clipboard' | ForEach-Object { "$($_.Key) = $($_.Value)" }
function Said {
	Set-Clipboard -Value ' '
	$jaws.RunFunction('CopyToClipboard(GetSpeechHistory())') | Out-Null; $jaws.RunFunction('ClearSpeechHistory') | Out-Null
	Start-Sleep -Milliseconds 200; "$(Get-Clipboard -Raw)".Trim()
}
$jaws.SayString('Bench probe one two three.', $false) | Out-Null; Start-Sleep 1
$probe = Said; "=== speech through the clipboard: '$probe'"
if ($probe -notmatch 'Bench probe') {
	"RunFunction with arguments: $($jaws.RunFunction('SayString(""Bench probe four."")'))"
	# For saving the history from Claude.exe instead: how many things it holds.
	$c = Claude '/chat/b4'
	foreach ($i in 1..150) { $jaws.SayString("Item $i.", $false) | Out-Null }
	Start-Sleep 5; $h = Dump; "history holds: $(([regex]::Matches($h, 'Item \d+')).Count) of 150, first $([regex]::Match($h, 'Item \d+'))"
	throw "JAWS's speech history didn't reach the clipboard"
}
function Page($e) { (node test/jaws/cdp.mjs $e) -eq 'true' }
$JD = @{ L = 'Latest'; M = 'Message'; D = 'Dictate'; P = 'Projects' }
# One key as she presses it; returns how many keys that was.
function Press($k) {
	Close-Popups | Out-Host
	if ($k -match '^jawde:(.)$') {
		if (-not $desk) { node test/jaws/cdp.mjs keys $Matches[1] | Out-Null; Start-Sleep 3; return 1 }
		$jaws.RunScript("jdKey$($JD[$Matches[1]])") | Out-Null
		# The desktop's Projects list is JAWS's own dialog; it opens a moment later. Close it after hearing it.
		if ($Matches[1] -eq 'P') { powershell -NoProfile -File "$PSScriptRoot\pick.ps1" Projects '{ESC}' | Out-Host }
		Start-Sleep 3; return 1
	}
	# A JAWS list dialog holds the script call until it closes, so its keys come from another process.
	if ($k -match '^list:([^:]+):(.+):(.+)$') {
		$typed = $Matches[3]
		$p = Start-Process powershell -PassThru -NoNewWindow -RedirectStandardOutput C:\pick.txt -ArgumentList '-NoProfile', '-File', "$PSScriptRoot\pick.ps1", "`"$($Matches[2])`"", $typed
		$jaws.RunScript($bound[$Matches[1]]) | Out-Null
		$p.WaitForExit(40000) | Out-Null; Get-Content C:\pick.txt | Out-Host; Start-Sleep 1
		return 1 + [regex]::Matches($typed, '\{\w+\}|[^{}]').Count
	}
	if ($k -eq 'Escape') { $jaws.RunFunction('TurnOffFormsMode') | Out-Null }
	elseif ($k -match '^\+?\{') { [System.Windows.Forms.SendKeys]::SendWait($k) }
	elseif (-not $jaws.RunScript($bound[$k])) { throw "JAWS didn't run $k ($($bound[$k]))" }
	Start-Sleep -Milliseconds 700; 1
}

$CAP = 40
$projects = "/\/projects$/.test(location.pathname) || /^Projects/.test(document.querySelector('#jawde-dialog[open]')?.textContent)"
$FROM = @{
	box = "document.querySelector('[data-testid=chat-input]').focus()"
	reply = "(() => { const h = [...document.querySelectorAll('[role=article]')].at(-1).querySelector('h3'); h.tabIndex = -1; h.focus(); })()"
}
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
			@{ way = 'Insert+F6, End, Enter'; who = 'Expert'; pre = @('list:JAWSKey+F6:Headings List:{END}{ENTER}') }
			@{ way = 'Alt+Shift+L'; who = 'JAWDE'; pre = @('jawde:L') }) }
	@{ task = 'Message box'; from = 'reply'; say = { 'Write your prompt to Claude' }
		at = "document.activeElement?.dataset.testid === 'chat-input'"; done = "document.activeElement?.dataset.testid === 'chat-input'"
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
			@{ way = 'Insert+F7, P, Enter'; who = 'Expert'; pre = @('list:JAWSKey+F7:Links List:p{ENTER}') }
			@{ way = 'Alt+Shift+P'; who = 'JAWDE'; pre = @('jawde:P') }) }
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
	node test/jaws/cdp.mjs $FROM[$t.from] | Out-Null
	Start-Sleep 2; $jaws.StopSpeech() | Out-Null; Said | Out-Null
	$say = & $t.say
	$heard = @(); $keys = 0; $hit = $false
	foreach ($k in (@($w.pre) + @(if ($w.step) { @($w.step) * $CAP }) | Where-Object { $_ })) {
		$keys += Press $k
		$said = Said; $heard += $said
		if ($said -match $say -or ($t.at -and (Page $t.at))) { $hit = $true; break }
	}
	if ($hit) { foreach ($k in $w.fin) { $keys += Press $k; $heard += Said } }
	$ok = $hit -and (-not $t.done -or (Page $t.done))
	$r = [ordered]@{ app = $app; task = $t.task; messages = $n; who = $w.who; way = $w.way; keys = $keys; ok = $ok; capped = -not $hit
		words = [regex]::Matches(($heard -join ' '), '[\p{L}\p{N}]+').Count; heard = $heard }
	"$app | $($t.task) | $n | $($w.way) | keys $keys | words $($r.words) | $(if ($ok) { 'arrived' } elseif ($hit) { 'arrived, not done' } else { 'never arrived' })" | Out-Host
	$r
}
function Bench($app) {
	# All of Chrome's plain-JAWS runs come before its JAWDE runs, so no page keeps JAWDE by mistake.
	$runs = foreach ($n in 4, 10, 30) { foreach ($t in $TASKS) { foreach ($w in $t.ways) { @{ n = $n; t = $t; w = $w } } } }
	foreach ($x in $runs | Sort-Object -Stable { $_.w.who -eq 'JAWDE' }) {
		try { $results.Add((Trial $app $x.t $x.w $x.n)) }
		catch { "$app | $($x.t.task) | $($x.n) | $($x.w.way) | error: $_"; $results.Add([ordered]@{ app = $app; task = $x.t.task; messages = $x.n; who = $x.w.who; way = $x.w.way; ok = $false; error = "$_" }) }
		ConvertTo-Json -InputObject $results.ToArray() -Depth 4 | Set-Content "$Out\bench.json"
	}
}

$cr = Start-Process $Chrome -PassThru -ArgumentList "--user-data-dir=C:\cr", '--no-first-run', '--remote-debugging-port=9222', 'about:blank'
Start-Sleep 6
node test/jaws/cdp.mjs go http://127.0.0.1:8123/chat/b4; Start-Sleep 3
$win = $null; foreach ($p in Get-Process chrome) { if ($p.MainWindowHandle -ne 0) { $win = $p } }
$desk = $false; $usable = $chromeOk
Bench 'Chrome'
Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force

# The desktop app: the stand-in Claude.exe, its DevTools port for setting where she starts.
$env:CDP_PORT = '9223'; $env:STANDIN_URL = 'http://127.0.0.1:8123/chat/b4'
$win = Start-Process 'C:\Claude\Claude.exe' -PassThru -ArgumentList '--remote-debugging-port=9223'
Start-Sleep 7; $win.Refresh()
$desk = $true; $usable = $deskOk
Bench 'Desktop'
node test/jaws/bench-table.mjs "$Out\bench.json" | Set-Content "$Out\bench.md"
Get-Content "$Out\bench.md"
