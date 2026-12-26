#define AppName "MeuStreamMux"
#define AppVersion "1.6.2"

[Setup]
AppId=MeuStreamMux-Windows
AppName={#AppName}
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}.0
VersionInfoProductVersion={#AppVersion}.0
DefaultDirName={localappdata}\Programs\MeuStreamMux
DefaultGroupName=MeuStreamMux
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=MeuStreamMux-Setup
SetupIconFile=..\assets\meustreammux.ico
UninstallDisplayIcon={app}\MeuStreamMux.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar um atalho na Área de Trabalho"
Name: "startup"; Description: "Iniciar o MeuStreamMux junto com o Windows"; Flags: unchecked

[Files]
Source: "..\dist\installer-payload\version.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\MeuStreamMux.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\server.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\configure.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\logo.svg"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\logo.png"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\INICIAR.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\MeuStreamMux.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\installer-payload\bin\node.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\dist\installer-payload\bin\ffmpeg.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\dist\installer-payload\bin\ffprobe.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\dist\installer-payload\assets\meustreammux.ico"; DestDir: "{app}\assets"; Flags: ignoreversion


[Icons]
Name: "{group}\MeuStreamMux"; Filename: "{app}\MeuStreamMux.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\MeuStreamMux"; Filename: "{app}\MeuStreamMux.exe"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{userstartup}\MeuStreamMux"; Filename: "{app}\MeuStreamMux.exe"; WorkingDir: "{app}"; Tasks: startup

[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""MeuStreamMux v1.5 TCP 7000 LAN"" dir=in action=allow protocol=TCP localport=7000 profile=private remoteip=localsubnet"; Verb: "runas"; Flags: shellexec runhidden waituntilterminated; StatusMsg: "Liberando porta 7000 na rede local..."
Filename: "{app}\MeuStreamMux.exe"; Description: "Abrir o MeuStreamMux"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""MeuStreamMux v1.5 TCP 7000 LAN"" dir=in profile=private"; Verb: "runas"; Flags: shellexec runhidden waituntilterminated; RunOnceId: "RemoveMeuStreamMuxLanFirewall"
