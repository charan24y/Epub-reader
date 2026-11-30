Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strDir

' Start background pythonw server without any console window (0 = hidden)
WshShell.Run "pythonw.exe """ & strDir & "\server.py"" --no-browser", 0, False

' Brief pause to allow socket to bind
WScript.Sleep 600

' Launch borderless standalone app window via Edge or Chrome
edgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
If fso.FileExists(edgePath) Then
    WshShell.Run """" & edgePath & """ --app=http://localhost:8085/index.html", 1, False
Else
    WshShell.Run "http://localhost:8085/index.html", 1, False
End If
