# Picks the first item in a JAWS list dialog that is holding a script call: closes JAWS's own notices,
# brings the dialog forward and presses Enter, or the given keys, until it closes.
#   powershell -File pick.ps1 <dialog title> [SendKeys keys]
param($Title, $Keys = '{ENTER}')
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace W -Name U -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
'@
foreach ($i in 1..30) {
	Start-Sleep 1
	foreach ($t in 'Account Sign In', 'JAWS Activation') { $n = [W.U]::FindWindow($null, $t); if ($n -ne [IntPtr]::Zero) { [W.U]::PostMessage($n, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null } }
	$h = [W.U]::FindWindow($null, $Title)
	if ($i -eq 5) { 'top-level windows: ' + ((Get-Process | Where-Object MainWindowTitle | ForEach-Object { "$($_.ProcessName)='$($_.MainWindowTitle)'" }) -join ', ') }
	if ($h -eq [IntPtr]::Zero) { if ($sent) { exit 0 } else { continue } }
	[W.U]::SetForegroundWindow($h) | Out-Null; Start-Sleep 1
	[System.Windows.Forms.SendKeys]::SendWait($Keys); $sent = $true; Start-Sleep 2
}
$h = [W.U]::FindWindow($null, $Title); if ($h -ne [IntPtr]::Zero) { [W.U]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
# Never found: whatever is in front may be the same dialog under another name, holding the script call.
$t = [Text.StringBuilder]::new(256); [W.U]::GetWindowText([W.U]::GetForegroundWindow(), $t, 256) | Out-Null
if (-not $sent) { "no window '$Title'; in front: '$t'"; [System.Windows.Forms.SendKeys]::SendWait('{ESC}') }
exit 1
