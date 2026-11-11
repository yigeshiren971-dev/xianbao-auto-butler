Unicode True
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

Name "闲宝自动管家"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\XianBaoAutoButler"
InstallDirRegKey HKCU "Software\XianBaoAutoButler" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "闲宝自动管家 ${APP_VERSION}"
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "闲宝自动管家"
VIAddVersionKey /LANG=2052 "FileDescription" "闲宝自动管家安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "闲宝自动管家"

!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "本向导将安装闲宝自动管家 ${APP_VERSION}。$\r$\n$\r$\n程序已包含所需运行时，无需另行安装 .NET。支持 Windows 10 / 11（64 位）。$\r$\n$\r$\n升级安装会保留店铺授权及浏览器中的商品配置。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\XianBaoAutoButler.exe"
!define MUI_FINISHPAGE_RUN_TEXT "运行闲宝自动管家"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "请在 64 位 Windows 10 / 11 上安装闲宝自动管家。"
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "闲宝自动管家需要 Windows 10 或更新版本。"
    Abort
  ${EndIf}
FunctionEnd

Section "安装程序"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  ; Upgrades must close the previous host before replacing its executable.
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM XianBaoAutoButler.exe /T /F'
  Pop $0
  File /oname=XianBaoAutoButler.exe "${APP_EXE}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\闲宝自动管家"
  CreateShortcut "$SMPROGRAMS\闲宝自动管家\闲宝自动管家.lnk" "$INSTDIR\XianBaoAutoButler.exe"
  CreateShortcut "$SMPROGRAMS\闲宝自动管家\卸载闲宝自动管家.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\闲宝自动管家.lnk" "$INSTDIR\XianBaoAutoButler.exe"
  WriteRegStr HKCU "Software\XianBaoAutoButler" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "DisplayName" "闲宝自动管家"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "DisplayIcon" "$INSTDIR\XianBaoAutoButler.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "QuietUninstallString" '$\"$INSTDIR\Uninstall.exe$\" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /IM XianBaoAutoButler.exe /T /F'
  Pop $0
  Delete "$DESKTOP\闲宝自动管家.lnk"
  Delete "$SMPROGRAMS\闲宝自动管家\闲宝自动管家.lnk"
  Delete "$SMPROGRAMS\闲宝自动管家\卸载闲宝自动管家.lnk"
  RMDir "$SMPROGRAMS\闲宝自动管家"
  Delete "$INSTDIR\XianBaoAutoButler.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\XianBaoAutoButler"
  DeleteRegKey HKCU "Software\XianBaoAutoButler"
SectionEnd
