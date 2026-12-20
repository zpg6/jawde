# Signs the test account in to the real Claude desktop app before JAWS starts, so the owner has an hour to send
# the emailed link (or code) and JAWS's 40-minute demo clock hasn't started yet. The app stays open, signed in,
# for run.ps1 (only=signin) to run every key in. Writes C:\signed-in.txt when the chat view is up.
param([string]$Out = "$PWD\jaws-speech")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
. "$PSScriptRoot\signin.ps1"
if (!$email) { throw 'only=signin needs the email input' }
Add-Type -AssemblyName System.Windows.Forms, UIAutomationClient, UIAutomationTypes
Add-Type -Namespace E -Name U -MemberDefinition @'
[DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
// A program may take the foreground just after it sent a key (F24: nothing binds it).
public static bool Front(IntPtr h) { keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero); return SetForegroundWindow(h); }
'@
$UIA = [System.Windows.Automation.AutomationElement]
function Key($k) { [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep 3 }
function Save($name, $text) { Set-Content "$Out\$name.txt" (Scrub "$text") }

(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 2
$pkg = Get-AppxPackage | Where-Object Name -like '*Claude*' | Select-Object -First 1
$app = (Get-AppxPackageManifest $pkg).Package.Applications.Application | Where-Object Id -eq 'Claude'
Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!$($app.Id)"
$main = $null
foreach ($i in 1..60) { $main = Get-Process claude -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1; if ($main) { break }; Start-Sleep 1 }
if (!$main) { throw 'no Claude window' }
Start-Sleep 20
$win = { $UIA::FromHandle($main.MainWindowHandle) }
function Find($cond) { (& $win).FindFirst('Descendants', $cond) }
function ByName($n) { Find ([System.Windows.Automation.PropertyCondition]::new($UIA::NameProperty, $n)) }
function Press($n) { $e = $null; foreach ($i in 1..20) { $e = ByName $n; if ($e) { break }; Start-Sleep 1 }; if (!$e) { throw "no '$n' on screen" }; $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
function FirstEdit { Find ([System.Windows.Automation.PropertyCondition]::new($UIA::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)) }
# Every name in the window, one per line: enough to see which screen it's on.
function Names { $all = (& $win).FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition); ($all | ForEach-Object { $c = $_.Current; if ($c.Name) { "$($c.ControlType.ProgrammaticName -replace 'ControlType\.') '$($c.Name -replace '\s+', ' ')'" } }) -join "`n" }
function Front { foreach ($i in 1..10) { [E.U]::Front($main.MainWindowHandle) | Out-Null; Start-Sleep 1; if ((Get-Process -Id $main.Id).MainWindowHandle -eq $main.MainWindowHandle) { return } } }

Front
Press 'Get started'; Start-Sleep 8
Front; (FirstEdit).SetFocus(); Key (Literal $email)
Press 'Continue with email'; Start-Sleep 10
Save 'early-signin-sent' (Names)
$code = SigninCode 'the Claude desktop app' 60
if ($code -match '^https://claude\.ai/magic-link\b') {
	# The emailed link: the app takes it as claude://claude.ai/magic-link…, as the link page would hand it over.
	'signing in with the emailed link'
	Start-Process ($code -replace '^https://', 'claude://')
} else {
	'signing in with the code'
	Front; (FirstEdit).SetFocus(); Key (Literal $code); Key '{ENTER}'
}
Start-Sleep 25
$names = Names
Save 'early-signed-in' $names
if ($names -match 'hCaptcha|CAPTCHA') { throw 'Claude showed an hCaptcha after the sign-in; a person has to solve it' }
if ($names -match "Edit 'Enter verification code'|Continue with email") { throw 'still on the sign-in screen' }
Set-Content C:\signed-in.txt 'yes'
'signed in'
