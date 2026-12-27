' Starts `node --optimize-for-size --max-semi-space-size=2 cli.mjs notifier` (the flags of NODE_FLAGS in mcp/lib/notifier.mjs) with no window and waits for it, so the scheduled task reads "running" for as long as the notifier lives
' (the task's MultipleInstances = IgnoreNew then never starts a second one). Usage: wscript //B //Nologo notifier.vbs "<node.exe>" "<cli.mjs>"
Set a = WScript.Arguments
If a.Count < 2 Then WScript.Quit 2
WScript.Quit CreateObject("WScript.Shell").Run("""" & a(0) & """ --optimize-for-size --max-semi-space-size=2 """ & a(1) & """ notifier", 0, True)
