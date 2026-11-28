; electron-builder includes build/installer.nsh in the NSIS script. Its installer keeps a copy of itself in
; %LOCALAPPDATA%\villagent-updater (for the next update) that its own uninstaller never deletes: a real uninstall
; removes it, an update (the old uninstaller run with --updated) keeps it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\villagent-updater"
  ${endIf}
!macroend
