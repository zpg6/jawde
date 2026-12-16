# For the demo video: closes JAWS's sign-in, activation and wizard windows, and the runner's paging-file notice and the window behind it,
# whenever they show, twice a second, and logs every titled window it sees once, with its class and process,
# in epoch ms to line up with the video.
# A window that stays open gets, a second apart: WM_CLOSE, SC_CLOSE, its Close button, then hidden (or its
# process ended, if that isn't jfw.exe). The pattern matches no title of JAWS's main window.
param([string]$Log)
$POPUP = 'Sign In|Activation|Wizard|Authoriz|^System Properties$|^Performance Options$'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace P -Name U -UsingNamespace System.Collections.Generic, System.Text -MemberDefinition @'
public delegate bool Proc(IntPtr h, IntPtr l);
[DllImport("user32.dll")] static extern bool EnumWindows(Proc f, IntPtr l);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
public static Dictionary<IntPtr, string> Titled() {
	var r = new Dictionary<IntPtr, string>();
	EnumWindows((h, l) => { var s = new StringBuilder(256); if (IsWindowVisible(h) && GetWindowText(h, s, 256) > 0) r[h] = s.ToString(); return true; }, IntPtr.Zero);
	return r;
}
public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
'@
function Log($what) { "$([DateTimeOffset]::Now.ToUnixTimeMilliseconds()) $what" | Add-Content $Log }
$seen = @{}; $tries = @{}
while ($true) {
	$now = [P.U]::Titled()
	foreach ($h in @($tries.Keys)) { if (-not $now.ContainsKey($h)) { Log "gone: $($seen[$h])"; $tries.Remove($h) } }
	foreach ($w in $now.GetEnumerator()) {
		$h = $w.Key; $id = 0; [P.U]::GetWindowThreadProcessId($h, [ref]$id) | Out-Null
		$proc = (Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName
		if (-not $seen[$h]) { $seen[$h] = "$($w.Value) | $([P.U]::Class($h)) | $proc $id"; Log "seen $($seen[$h])" }
		if ($w.Value -notmatch $POPUP -or $proc -in 'chrome', 'Claude') { continue }
		$n = [int]$tries[$h]; $tries[$h] = $n + 1
		try {
			switch ($n) {
				0 { [P.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; Log "WM_CLOSE: $($seen[$h])" }
				2 { [P.U]::PostMessage($h, 0x112, [IntPtr]0xF060, [IntPtr]::Zero) | Out-Null; Log "SC_CLOSE: $($seen[$h])" }
				4 {
					$close = [Windows.Automation.AutomationElement]::FromHandle($h).FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, 'Close'))
					$close.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); Log "Close button: $($seen[$h])"
				}
				6 { if ($proc -eq 'jfw') { [P.U]::ShowWindow($h, 0) | Out-Null; Log "hidden: $($seen[$h])" } else { Stop-Process -Id $id -Force; Log "ended its process: $($seen[$h])" } }
			}
		} catch { Log "step $n failed ($_): $($seen[$h])" }
	}
	Start-Sleep -Milliseconds 500
}
