; Built from the same nsgo output as the portable release.
[Setup]
AppId=top.codeslife.hopper
AppName=Hopper
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\Hopper
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
UninstallDisplayIcon={app}\Hopper.exe
DisableProgramGroupPage=yes
WizardStyle=modern
Compression=lzma2/ultra64
LZMANumBlockThreads=1
SolidCompression=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zhHans"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[CustomMessages]
en.ExistingSetup=Hopper was installed with the standard installer. Please use the standard installer to update it.
zhHans.ExistingSetup=此电脑已使用标准安装包安装 Hopper，请使用标准安装包升级。

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[Files]
Source: "{#AppSource}\Hopper.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#AppSource}\THIRD_PARTY_NOTICES.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Hopper"; Filename: "{app}\Hopper.exe"
Name: "{userdesktop}\Hopper"; Filename: "{app}\Hopper.exe"; Tasks: desktopicon

[Code]
// nsgo owns the original uninstall entry. Never let two uninstallers manage the same files.
function InitializeSetup(): Boolean;
begin
  Result := not RegKeyExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\top.codeslife.hopper');
  if not Result then
    SuppressibleMsgBox(CustomMessage('ExistingSetup'), mbInformation, MB_OK, IDOK);
end;
