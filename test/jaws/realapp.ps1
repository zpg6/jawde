# The real Claude desktop app (the MSIX from downloads.claude.ai): how its window is built, whether JAWS
# loads JAWDE's scripts for it, and what the scripts find there. Dot-sourced by run.ps1. Signed out, it
# records the sign-in screens; with signin.ps1's test account it signs in and runs every key.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$pkg = Get-AppxPackage | Where-Object Name -like '*Claude*' | Select-Object -First 1
if (!$pkg) { throw 'the Claude app is not installed' }
$app = (Get-AppxPackageManifest $pkg).Package.Applications.Application | Where-Object Id -eq 'Claude'
"package: $($pkg.Name) $($pkg.Version)`nexe: $($app.Executable)`nat: $($pkg.InstallLocation)"
Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!$($app.Id)"
$main = $null
foreach ($i in 1..60) { $main = Get-Process claude -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1; if ($main) { break }; Start-Sleep 1 }
if (!$main) { throw 'no Claude window' }
Start-Sleep 20
if ($Only -eq 'install') {
	# Her order: JAWS and Claude are running when she runs install.cmd from the release zip, then she goes back to Claude.
	"JAWS's own scripts for Claude: $((Get-ChildItem "$env:ProgramData\Freedom Scientific\JAWS\*\Settings\*\claude.*" -ErrorAction SilentlyContinue).FullName -join ', ')"
	git archive --format zip -o C:\jawde-jaws.zip HEAD:jaws
	Expand-Archive C:\jawde-jaws.zip C:\jawde-jaws -Force
	"zip: $((Get-ChildItem C:\jawde-jaws).Name -join ', ')"
	# The one-line install, as Windows+R runs it: Windows PowerShell, no script folder, so it downloads the latest release.
	powershell -NoProfile -ExecutionPolicy Bypass -c "Get-Content C:\jawde-jaws\install.ps1 -Raw | iex"
	if ($LASTEXITCODE) { throw "the one-line install exited with $LASTEXITCODE" }
	# Then this commit's scripts, from its zip.
	cmd /c C:\jawde-jaws\install.cmd
	if ($LASTEXITCODE) { throw "install.cmd exited with $LASTEXITCODE" }
	TestScripts
	$np = Start-Process notepad -PassThru; Start-Sleep 4; Stop-Process $np.Id
}
Get-CimInstance Win32_Process -Filter "Name = 'claude.exe'" | ForEach-Object { "process $($_.ProcessId): $($_.CommandLine -replace '^.*?\.exe"?\s*', '' -replace '(.{160}).+', '$1…')" }

# Every top-level window of the app, and the main one's tree, the way UIA clients like JAWS's scripts see it.
$walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
$script:nodes = 0
function Tree($el, $depth) {
	if ($script:nodes++ -gt 1500 -or $depth -gt 30) { return }
	$c = $el.Current
	"$('  ' * $depth)$($c.ControlType.ProgrammaticName -replace 'ControlType\.') '$($c.Name -replace '\s+', ' ' -replace '(.{70}).+', '$1…')' [$($c.ClassName)|$($c.FrameworkId)]"
	for ($k = $walker.GetFirstChild($el); $k; $k = $walker.GetNextSibling($k)) { Tree $k ($depth + 1) }
}
$pids = (Get-Process claude).Id
$root = [System.Windows.Automation.AutomationElement]::RootElement
for ($w = $walker.GetFirstChild($root); $w; $w = $walker.GetNextSibling($w)) {
	if ($w.Current.ProcessId -in $pids) { "window '$($w.Current.Name)' [$($w.Current.ClassName)] $($w.Current.BoundingRectangle)" }
}
function JawsWhere { Remove-Item C:\jaws-where.txt -ErrorAction SilentlyContinue; $jaws.RunScript('jdTestWhere') | Out-Null; foreach ($i in 1..20) { Start-Sleep 1; if (Test-Path C:\jaws-where.txt) { return Get-Content C:\jaws-where.txt -Raw -Encoding Unicode } }; 'jdTestWhere wrote nothing' }
function El($name, $type) {
	$c = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $name)
	if ($type) { $c = [System.Windows.Automation.AndCondition]::new($c, [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $type)) }
	[System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle).FindFirst('Descendants', $c)
}
function Press($name) { $e = El $name; if (!$e) { throw "no '$name' on screen" }; $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
function FirstEdit { [System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle).FindFirst('Descendants', [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)) }
function Page { $script:nodes = 0; Tree ([System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle)) 0 | Out-String }
Ready $main { $true } 'the real Claude app'
Save 'realapp-opened' (Dump)
if ($email) { . "$PSScriptRoot\realapp-signedin.ps1"; return }
Save 'realapp-tree' (Tree ([System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle)) 0 | Out-String)
Save 'realapp-where' (JawsWhere)
$jaws.RunScript('jdTestKeys') | Out-Null; Start-Sleep 1
Save 'realapp-keys' (Get-Content C:\jaws-keys.txt -Raw -Encoding Unicode)
Shot 'realapp'
foreach ($k in 'Help', 'Message', 'Latest', 'NewChat', 'Chats') {
	Ready $main { $true } "real app $k"
	$jaws.RunScript("jdKey$k") | Out-Null; Start-Sleep 4
	Save "realapp-$k" (Dump)
	if ($k -in 'Help', 'Chats') { Key '{ESC}' }
}
Shot 'realapp-end'
if ($Only -eq 'install') {
	$fail = @()
	if ((Get-Content "$Out\realapp-where.txt" -Raw) -notmatch 'config: claude') { $fail += 'JAWS did not load the scripts for Claude' }
	if ((Get-Content "$Out\realapp-keys.txt" -Raw) -match '= *(\r?\n|$)') { $fail += 'a key is not bound' }
	if ((Get-Content "$Out\realapp-Help.txt" -Raw) -notmatch 'JAWDE keys') { $fail += 'Alt+Shift+H was not heard' }
	if ($fail) { throw ($fail -join '; ') }
	'installed: JAWS loads JAWDE in the real Claude app, all eight keys are bound, and Alt+Shift+H is heard'
	return
}

# What signing in asks for, after the splash's Get started. Nothing is typed.
$before = (Get-Process).Id
$doc = [System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle)
$start = $doc.FindFirst('Descendants', [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'Get started'))
if ($start) { $start.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); Start-Sleep 12 } else { 'no Get started button' }
Get-Process | Where-Object Id -notin $before | ForEach-Object { "new process: $($_.Name)" }
Save 'realapp-signin-tree' (Page)
Save 'realapp-signin' (Dump)
Shot 'realapp-signin'
Save 'realapp-signin-where' (JawsWhere)
