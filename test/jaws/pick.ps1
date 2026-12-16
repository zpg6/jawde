# Picks the first item in a JAWS list dialog that is holding a script call. The dialog belongs to JAWS,
# which other programs' keys can't reach, so Enter goes through JAWS itself. powershell -File pick.ps1 <dialog title>
param($Title)
Add-Type -Namespace W -Name U -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
'@
$jaws = New-Object -ComObject FreedomSci.JawsApi
foreach ($i in 1..15) {
	Start-Sleep 2
	foreach ($t in 'Account Sign In', 'JAWS Activation') { $n = [W.U]::FindWindow($null, $t); if ($n -ne [IntPtr]::Zero) { [W.U]::PostMessage($n, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; "closed $t" } }
	$h = [W.U]::FindWindow($null, $Title)
	"try ${i}: dialog window $($h -ne [IntPtr]::Zero); Enter through JAWS: $($jaws.RunFunction('TypeKey(""Enter"")'))"
	Start-Sleep 2
	if ($i -gt 1 -and [W.U]::FindWindow($null, $Title) -eq [IntPtr]::Zero -and $h -ne [IntPtr]::Zero) { exit 0 }
	if ($i -gt 3 -and $h -eq [IntPtr]::Zero) { exit 0 }
}
exit 1
