; JAWDE for the Claude desktop app: the same eight Alt+Shift keys as the Chrome extension.
; JAWS loads this only while Claude.exe is in front. Claude itself is not changed.
; Names start with jd so they never collide with JAWS's own scripts or other script sets.
Include "HJConst.jsh"
Include "UIA.jsh"

; JAWS wraps at the top and bottom of a page, so every heading search stops after jdMaxMoves.
Const
	jdComposer = "Write your prompt to Claude",
	jdMaxMoves = 300,
	jdReplyHead = "Claude responded",
	jdD = "\7",
	jdHelpText = "JAWDE keys, all Alt Shift plus a letter.\nM: message box. Type or dictate, then Enter sends.\nL: Claude's latest reply. While Claude is replying it says Waiting, and takes you there when the reply is done.\nD: start or stop dictation, in the message box.\nX: stop Claude.\nN: new chat.\nC: chats in the sidebar. Enter opens one at its latest reply.\nP: projects.\nH: these keys.\n2 and Shift+2 move between messages.\nTo copy a reply: Alt Shift L, then B until JAWS says Copy, then Enter.\nTo attach a file: Alt Shift M, Tab to Add files, connectors, and more, Enter, then Enter on Upload or add files.\nEscape closes this."

Globals
	object gjdUIA,
	int gjdWaitID,
	int gjdTicks,
	int gjdIdle,
	string gjdPath,
	string gjdTitle,
	int gjdRetried

Void Function AutoStartEvent ()
	gjdUIA = CreateObjectEx ("FreedomSci.UIA", False, "UIAScriptAPI.x.manifest")
	AutoStartEvent ()
EndFunction

Void Function AutoFinishEvent ()
	jdCancelWait ()
	AutoFinishEvent ()
EndFunction

Void Function jdCancelWait ()
	if gjdWaitID then
		UnScheduleFunction (gjdWaitID)
	EndIf
	gjdWaitID = 0
EndFunction

; The page element with this name, and of this control type unless ctl is 0.
Object Function jdFind (string name, int ctl)
	var object win, object cond, object none
	if !gjdUIA then
		return none
	EndIf
	win = gjdUIA.GetElementFromHandle (GetAppMainWindow (GetFocus ()))
	if !win then
		return none
	EndIf
	cond = gjdUIA.CreateStringPropertyCondition (UIA_NamePropertyId, name)
	if ctl then
		cond = gjdUIA.CreateAndCondition (cond, gjdUIA.CreateIntPropertyCondition (UIA_ControlTypePropertyId, ctl))
	EndIf
	return win.FindFirst (TreeScope_Descendants, cond)
EndFunction

Int Function jdPress (string name, int ctl)
	var object el = jdFind (name, ctl), object inv
	if !el then
		return False
	EndIf
	inv = el.GetInvokePattern ()
	if inv then
		inv.Invoke ()
	else
		el.GetLegacyIAccessiblePattern ().DoDefaultAction ()
	EndIf
	return True
EndFunction

Int Function jdBusy ()
	if jdFind ("Stop response", UIA_ButtonControlTypeId) then
		return True
	EndIf
	return False
EndFunction

Int Function jdMessageBox ()
	var object box = jdFind (jdComposer, 0), object page, int reading = !IsFormsModeActive (), int there = GetObjectName () == jdComposer
	if !box then
		; A claude.ai notice can hide the page: Escape closes it, then look again.
		TypeKey ("Escape")
		Delay (3)
		box = jdFind (jdComposer, 0)
	EndIf
	if box then
		; Reading in the virtual cursor, focus may still be in the box, and focusing it again makes no focus
		; event: step to the page first, so JAWS hears the box and turns on forms mode. The page is named
		; like the window that has focus, never like the app's window, which is always "Claude".
		if reading then
			page = jdFind (GetWindowName (GetFocus ()), UIA_DocumentControlTypeId)
			if page then
				page.SetFocus ()
				Delay (1)
			EndIf
		EndIf
		box.SetFocus ()
	elIf MoveToFormField (S_BOTTOM) then
		; No UIA: the message box is the page's last edit field.
		RoutePCToVirtual ()
	else
		return False
	EndIf
	Pause ()
	if !IsFormsModeActive () then
		TurnOnFormsMode ()
	EndIf
	; Already typing in the box: focusing it again makes no focus event to speak.
	if there && !reading then
		SayObjectTypeAndText ()
	EndIf
	return True
EndFunction

Int Function jdIsMessage (string h)
	return StringStartsWith (h, jdReplyHead) || StringStartsWith (h, "You said")
EndFunction

; Heading by heading in dir to the next message heading. JAWS wraps at the page ends, so the same three
; headings again in the same order mean a full lap: then there is none to find.
Int Function jdSeek (int dir)
	var int n, string a, string b, string c, string first
	while n < jdMaxMoves && MoveToHeading (dir, 0)
		n = n + 1
		a = b
		b = c
		c = GetCurrentHeading ()
		if jdIsMessage (c) then
			return True
		EndIf
		if n == 3 then
			first = a + jdD + b + jdD + c
		elIf n > 3 && a + jdD + b + jdD + c == first then
			return False
		EndIf
	EndWhile
	return False
EndFunction

; The newest message whose heading is "Claude responded...", read from the virtual cursor.
Int Function jdGoToLatest ()
	if IsFormsModeActive () then
		TurnOffFormsMode ()
	EndIf
	; The newest message heading: Claude's reply, or her own message when it got no reply. The search is
	; silent: before a chat has loaded it can lap the page, and JAWS would say "wrapping" on every lap.
	var int found
	SpeechOff ()
	if MoveToHeading (S_BOTTOM, 0) then
		found = jdIsMessage (GetCurrentHeading ())
		if !found then
			found = jdSeek (S_PRIOR)
		EndIf
	EndIf
	SpeechOn ()
	if !found then
		return False
	EndIf
	if StringStartsWith (GetCurrentHeading (), "You said") then
		SayMessage (OT_STATUS, "Your last message has no reply.")
	EndIf
	SayLine ()
	return True
EndFunction

; While Claude replies: every half second, until the Stop button has been gone for a second.
Void Function jdPoll ()
	gjdWaitID = 0
	gjdTicks = gjdTicks + 1
	if jdBusy () then
		gjdIdle = 0
	else
		gjdIdle = gjdIdle + 1
	EndIf
	if gjdIdle >= 2 then
		if !jdGoToLatest () then
			SayMessage (OT_ERROR, "No reply yet.")
		EndIf
		return
	EndIf
	if gjdTicks % 60 == 0 then
		SayMessage (OT_STATUS, "Still working.")
	EndIf
	gjdWaitID = ScheduleFunction ("jdPoll", 5)
EndFunction

; After a chat opens from the list: land on its latest reply once it has loaded.
Void Function jdLand ()
	gjdWaitID = 0
	gjdTicks = gjdTicks + 1
	if jdGoToLatest () || gjdTicks > 8 then
		return
	EndIf
	gjdWaitID = ScheduleFunction ("jdLand", 5)
EndFunction

; Chats or projects: the links the page has for them, in a JAWS list.
; The page's links to chats or projects (gjdPath): their names, and their indexes among all links.
Int Function jdItems (string ByRef names, string ByRef idx)
	var string all, string item, int i, int at
	names = ""
	idx = ""
	all = GetListOfTagsWithAttribute ("A", "href", True, jdD, GetFocus (), True)
	for i = 1 to StringSegmentCount (all, jdD)
		; Each item is the link's address, a colon, then its text; she hears only the text.
		item = StringSegment (all, jdD, i)
		at = StringContains (item, gjdPath)
		if at then
			item = stringChopLeft (item, at)
			names = names + jdD + stringChopLeft (item, StringContains (item, ":"))
			idx = idx + jdD + IntToString (i)
		EndIf
	EndFor
	names = stringChopLeft (names, 1)
	idx = stringChopLeft (idx, 1)
	return names != ""
EndFunction

; Opens the picked item; a chat lands on its latest reply.
Void Function jdOpen (string idx, int pick)
	Pause ()
	; From the message box (forms mode), the link is only reachable by the virtual cursor.
	if IsFormsModeActive () then
		TurnOffFormsMode ()
	EndIf
	; The list counts links from 1, MoveToTagWithAttributeByIndex from 0.
	if MoveToTagWithAttributeByIndex (StringToInt (StringSegment (idx, jdD, pick)) - 1, "A", "href", True) then
		EnterKey ()
		if gjdPath == "/chat/" then
			gjdTicks = 0
			gjdWaitID = ScheduleFunction ("jdLand", 10)
		EndIf
	EndIf
EndFunction

Void Function jdList ()
	var string names, string idx, int pick
	if !jdItems (names, idx) then
		; None on this page: open claude.ai's own page for them and look again.
		if gjdRetried || !jdPress (gjdTitle, UIA_HyperlinkControlTypeId) then
			SayMessage (OT_ERROR, "No " + gjdTitle + " found.")
			return
		EndIf
		gjdRetried = True
		ScheduleFunction ("jdList", 15)
		return
	EndIf
	pick = DlgSelectItemInList (names, gjdTitle, False, 1)
	if pick then
		jdOpen (idx, pick)
	EndIf
EndFunction

; The next or previous message's heading ("You said ...", "Claude responded ..."), skipping the
; headings inside replies, whatever level claude.ai draws them at. Like JAWS's own keys, it wraps.
Void Function jdStepMessage (int dir)
	var int found
	SpeechOff ()
	found = jdSeek (dir)
	SpeechOn ()
	if found then
		SayLine ()
	else
		SayMessage (OT_ERROR, "No messages.")
	EndIf
EndFunction

; 2 and Shift+2 step through the chat, as in Chrome with JAWDE. While she types, the key types.
Script jdNextMessage ()
	if IsFormsModeActive () || !IsVirtualPCCursor () then
		TypeCurrentScriptKey ()
		return
	EndIf
	jdStepMessage (S_NEXT)
EndScript

Script jdPriorMessage ()
	if IsFormsModeActive () || !IsVirtualPCCursor () then
		TypeCurrentScriptKey ()
		return
	EndIf
	jdStepMessage (S_PRIOR)
EndScript

Script jdKeyMessage ()
	jdCancelWait ()
	if !jdMessageBox () then
		SayMessage (OT_ERROR, "No message box.")
	EndIf
EndScript

Script jdKeyLatest ()
	jdCancelWait ()
	if jdBusy () then
		SayMessage (OT_STATUS, "Waiting.")
		gjdTicks = 0
		gjdIdle = 0
		gjdWaitID = ScheduleFunction ("jdPoll", 5)
	elIf !jdGoToLatest () then
		SayMessage (OT_ERROR, "No reply yet.")
	EndIf
EndScript

; claude.ai's button reads "Dictate" only while dictation is off ("Connecting...", then "Stop dictation", while on).
Int Function jdDictating ()
	if jdFind ("Dictate", UIA_ButtonControlTypeId) then
		return False
	EndIf
	return True
EndFunction

Script jdKeyDictate ()
	var int was
	jdCancelWait ()
	jdMessageBox ()
	was = jdDictating ()
	; The app's own Ctrl+D keeps her in the message box; pressing the button would move focus onto it.
	TypeKey ("Control+D")
	Delay (10)
	if jdDictating () == was then
		; Ctrl+D did nothing here: press the button, then go back to the box.
		if !jdPress ("Stop dictation", UIA_ButtonControlTypeId) && !jdPress ("Dictate", UIA_ButtonControlTypeId) then
			SayMessage (OT_ERROR, "No dictation here.")
			return
		EndIf
		jdMessageBox ()
	EndIf
	if was then
		SayMessage (OT_STATUS, "Dictation off.")
	else
		SayMessage (OT_STATUS, "Dictating.")
	EndIf
EndScript

Script jdKeyStop ()
	jdCancelWait ()
	; claude.ai announces the stop itself.
	if !jdPress ("Stop response", UIA_ButtonControlTypeId) then
		SayMessage (OT_ERROR, "Not replying.")
	EndIf
EndScript

Script jdKeyNewChat ()
	jdCancelWait ()
	if !jdPress ("New chat", UIA_HyperlinkControlTypeId) then
		SayMessage (OT_ERROR, "No New chat link.")
		return
	EndIf
	; Pressing the link leaves her on it; the new chat's message box is where she goes next.
	Delay (10)
	jdMessageBox ()
EndScript

Script jdKeyChats ()
	jdCancelWait ()
	gjdPath = "/chat/"
	gjdTitle = "Chats"
	gjdRetried = False
	jdList ()
EndScript

Script jdKeyProjects ()
	jdCancelWait ()
	gjdPath = "/project/"
	gjdTitle = "Projects"
	gjdRetried = False
	jdList ()
EndScript

Script jdKeyHelp ()
	SayMessage (OT_USER_BUFFER, jdHelpText)
EndScript
