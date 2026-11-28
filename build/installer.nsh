; electron-builder includes build/installer.nsh in the NSIS script. Its installer keeps a copy of itself in
; %LOCALAPPDATA%\villagent-updater (for the next update) that its own uninstaller never deletes: a real uninstall
; removes it, an update (the old uninstaller run with --updated) keeps it.
; "Iniciar con Windows" (app.setLoginItemSettings) writes a value under HKCU\...\CurrentVersion\Run, and Windows' own
; on/off switch for it under ...\Explorer\StartupApproved\Run, both named after the AppUserModelId (Electron's default
; for `name`; main.js sets it to ar.facu.villagent and never passes a name). A real uninstall deletes those two values
; and nothing else; an update keeps them (the setting survives updates).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\villagent-updater"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ar.facu.villagent"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "ar.facu.villagent"
  ${endIf}
!macroend
