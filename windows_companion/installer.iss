; Inno Setup 6 Script for My AI Agent Windows Companion
; Compiles dist\MyAIAgent into a non-admin per-user installer: MyAIAgentSetup.exe
; End users do NOT need Python installed manually when using this compiled installer.

#define MyAppName "ZEVA AI Agent"
#define MyAppVersion "3.0.0"
#define MyAppPublisher "ZEVA AI"
#define MyAppExeName "MyAIAgent.exe"

[Setup]
AppId={{8D4F61C2-3F2A-4D7E-9A55-7B12F3C4E801}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
OutputDir=Output
OutputBaseFilename=MyAIAgentSetup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Never request administrator privileges by default
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "autostart"; Description: "Start ZEVA automatically when I sign in to Windows"; GroupDescription: "Startup:"; Flags: unchecked

[Files]
Source: "dist\MyAIAgent\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "zeva_robot_spec.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "README-HINDI.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "config.example.json"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "ZEVAAIAgent"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
