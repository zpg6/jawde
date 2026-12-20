# Signs a test Claude account in on this runner, with a code the owner sends from the sign-in email
# (signin-code.yml). The email comes from the dispatch's event file and the code from an artifact only this
# runner's key opens; both are masked, and nothing saved from the sign-in shows either.
$script:email = (Get-Content $env:GITHUB_EVENT_PATH -Raw | ConvertFrom-Json).inputs.email
if ($email) { Write-Host "::add-mask::$email" }
$script:codeFloor = [long](gh run list -w signin-code.yml -L 1 --json databaseId -q '.[0].databaseId')

# The next code sent after this run started, decrypted, or a throw after twenty minutes (inside JAWS demo mode's forty).
function SigninCode($what) {
	Write-Host "::notice::Waiting for the sign-in code or link for $what. Send it with: gh workflow run signin-code.yml -f code=<code or link>"
	$rsa = [System.Security.Cryptography.RSA]::Create()
	$rsa.ImportFromPem((Get-Content C:\signin-key.pem -Raw))
	foreach ($i in 1..240) {
		$r = gh run list -w signin-code.yml -L 5 --json databaseId,conclusion | ConvertFrom-Json |
			Where-Object { $_.databaseId -gt $script:codeFloor -and $_.conclusion -eq 'success' } | Select-Object -Last 1
		if ($r) {
			$script:codeFloor = $r.databaseId
			gh run download $r.databaseId -n signin-code -D "C:\code$($r.databaseId)" | Out-Null
			$code = [Text.Encoding]::UTF8.GetString($rsa.Decrypt([IO.File]::ReadAllBytes("C:\code$($r.databaseId)\code.bin"), [System.Security.Cryptography.RSAEncryptionPadding]::OaepSHA1))
			Write-Host "::add-mask::$code"
			Remove-Item "C:\code$($r.databaseId)" -Recurse
			gh api -X DELETE "repos/$env:GITHUB_REPOSITORY/actions/artifacts/$(gh api "repos/$env:GITHUB_REPOSITORY/actions/runs/$($r.databaseId)/artifacts" -q '.artifacts[0].id')" | Out-Null
			return $code
		}
		Start-Sleep 5
	}
	throw "no sign-in code for $what within twenty minutes"
}

# SendKeys reads + ^ % ~ ( ) { } [ ] as commands.
function Literal($s) { $s -replace '[+^%~(){}\[\]]', '{$0}' }
# What was said or shown, without the email in it.
function Scrub($s) { if ($email) { $s.Replace($email, '<email>') } else { $s } }
function Save($name, $text) { $text = Scrub "$text"; Set-Content "$Out\$name.txt" $text; "=== $name`n$text" }
