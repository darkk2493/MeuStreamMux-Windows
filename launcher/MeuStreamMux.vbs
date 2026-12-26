Option Explicit
Dim fso, shell, folder, node, script
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
node = fso.BuildPath(folder, "bin\node.exe")
script = fso.BuildPath(folder, "server.mjs")
If Not fso.FileExists(node) Or Not fso.FileExists(script) Then
    MsgBox "Extraia os arquivos do MeuStreamMux antes de iniciar.", vbExclamation, "MeuStreamMux"
    WScript.Quit 1
End If
shell.CurrentDirectory = folder
shell.Run """" & node & """ """ & script & """", 0, False
