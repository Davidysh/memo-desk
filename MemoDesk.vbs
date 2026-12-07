' MemoDesk launcher (ASCII only: WSH reads .vbs as ANSI, Chinese text would break it).
' Double-click to start. Calls the Electron runtime directly; no npm / nvm / Node needed.
Option Explicit
Dim sh, fso, root, exe, env
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = "E:\memo-desk"
exe = root & "\app\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "Electron runtime not found:" & vbCrLf & exe & vbCrLf & vbCrLf & _
         "Run npm install in " & root & "\app first.", 48, "MemoDesk"
  WScript.Quit 1
End If
' Some hosts set ELECTRON_RUN_AS_NODE; it must be cleared or electron.exe acts as plain Node.
Set env = sh.Environment("Process")
On Error Resume Next
env.Remove "ELECTRON_RUN_AS_NODE"
On Error GoTo 0
sh.CurrentDirectory = root & "\app"
sh.Run """" & exe & """ """ & root & "\app""", 0, False
