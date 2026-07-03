; Custom NSIS macros for SkillHour Setup (electron-builder include)

!macro customHeader
  !define MUI_WELCOMEPAGE_TITLE "Install SkillHour"
  !define MUI_WELCOMEPAGE_TEXT "This wizard installs SkillHour by Viswam Edutech on your PC.$\r$\n$\r$\n• Choose where to install (default: Programs\SkillHour)$\r$\n• A desktop shortcut named SkillHour will be created$\r$\n• Your login and offline downloads are stored in AppData$\r$\n$\r$\nClick Next to continue."
  !define MUI_FINISHPAGE_TITLE "SkillHour is ready"
  !define MUI_FINISHPAGE_TEXT "SkillHour has been installed successfully.$\r$\n$\r$\nYou can open it from the Desktop shortcut or Start Menu → SkillHour.$\r$\n$\r$\nProgram files: $INSTDIR$\r$\nApp data: $APPDATA\viswam-lms-desktop"
!macroend

!macro customInstall
  ; Reserved for future install hooks
!macroend
