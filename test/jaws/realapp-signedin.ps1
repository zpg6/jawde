# The real Claude desktop app, signed in to the test account: every JAWDE key, checked against what JAWS said,
# as on the stand-in. Dot-sourced by realapp.ps1. No screenshot is taken before the chat view is up.
Press 'Get started'; Start-Sleep 8
(FirstEdit).SetFocus(); Key (Literal $email)
Press 'Continue with email'; Start-Sleep 10
Save 'real-signin-sent' (Page)
Save 'real-signin-sent-speech' (Dump)
$code = SigninCode 'the Claude desktop app'
if ($code -match '^https://claude\.ai/magic-link\b') {
	# The emailed link: the app takes it as claude://claude.ai/magic-link…, as the link page would hand it over.
	'signing in with the emailed link'
	Start-Process ($code -replace '^https://', 'claude://')
} else {
	(FirstEdit).SetFocus(); Key (Literal $code); Key '{ENTER}'
}
Start-Sleep 20
Save 'real-signed-in-tree' (Page)
Save 'real-signed-in-speech' (Dump)
Ready $main $deskOk 'the signed-in app'
Shot 'real-signed-in'

$jaws.RunScript('jdTestKeys') | Out-Null; Start-Sleep 1
Save 'real-keys' (Get-Content C:\jaws-keys.txt -Raw -Encoding Unicode)
function Step($name, [scriptblock]$act) { Ready $main $deskOk $name; Dump | Out-Null; & $act; Start-Sleep 3; Save "real-$name" (Dump) }
function J($s, $wait = 2) { $jaws.RunScript($s) | Out-Null; Start-Sleep $wait }
Step 'help' { J jdKeyHelp }; Key '{ESC}'
Step 'new-chat' { J jdKeyNewChat 4 }
Step 'conversation' { J jdKeyMessage 1; Key 'In one sentence, what is a good name for a cat?{ENTER}'; J jdKeyLatest 30 }
Step 'message-from-reply' { J jdKeyMessage }
Step 'second-question' { Key 'And one for a dog, in one sentence.{ENTER}'; J jdKeyLatest 30 }
Step 'messages' { J jdKeyLatest; foreach ($i in 1..4) { J jdPriorMessage }; foreach ($i in 1..2) { J jdNextMessage } }
Step 'stop-while-replying' { J jdKeyMessage 1; Key 'Write a 600 word story about a lighthouse.{ENTER}'; Start-Sleep 3; J jdKeyStop 4 }
Step 'chats' { J jdKeyChats 5 }; Key '{ESC}'
Step 'chats-pick' { J jdTestPick 12 }
Step 'projects' { J jdKeyProjects 8 }; Key '{ESC}'
Step 'dictate' { J jdKeyDictate 5 }
Shot 'real-end'
Save 'real-end-tree' (Page)

$heard = [ordered]@{ 'help' = 'JAWDE keys'; 'new-chat' = 'Write your prompt to Claude'; 'conversation' = 'Claude responded'; 'message-from-reply' = 'Write your prompt to Claude\W+edit'; 'second-question' = 'Claude responded'; 'messages' = 'You said'; 'stop-while-replying' = 'stopped|interrupted'; 'chats-pick' = 'Claude responded' }
foreach ($s in $heard.Keys) { "$(if ((Get-Content "$Out\real-$s.txt" -Raw) -match $heard[$s]) { 'heard' } else { 'NOT HEARD' }) /$($heard[$s])/ in $s" }
