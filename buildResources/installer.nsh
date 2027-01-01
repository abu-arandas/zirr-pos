; Takes away the copy that versions before 1.2.0 put in Program Files.
;
; Those were installed for the whole computer. This one installs for the Windows user who runs the
; till, because only there can it update itself without an administrator. Left alone, the old copy
; would stay on the desktop beside the new one and open the same sales with older code.
;
; The old copy's own uninstaller does the work, and Windows asks for an administrator for it, once.
; It never touches %APPDATA%\EA POS, where the sales, products, staff and settings are. It goes
; first: whoever says no to Windows is left with the old version, working as before.
!macro customInit
  ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
  ${if} $R0 != ""
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION|MB_TOPMOST "هذه النسخة تحدّث نفسها، وتحل محل النسخة القديمة على هذا الجهاز. أغلق Zirr POS أولاً، ثم وافق عندما يطلب ويندوز إذن المسؤول. تبقى المبيعات والأصناف والموظفون والإعدادات كما هي.$\r$\n$\r$\nThis version updates itself, and takes the place of the old one on this computer. Close Zirr POS first, then say yes when Windows asks for an administrator. Sales, products, staff and settings stay as they are." /SD IDOK IDOK removeOldCopy
    Quit

    removeOldCopy:
    ; "C:\...\Uninstall Zirr POS.exe" /allusers: the path is what stands between the quotes.
    StrCpy $R1 $R0 "" 1
    StrCpy $R2 0
    ${Do}
      StrCpy $R3 $R1 1 $R2
      ${if} $R3 == '"'
      ${orIf} $R3 == ""
        ${Break}
      ${endIf}
      IntOp $R2 $R2 + 1
    ${Loop}
    StrCpy $R1 $R1 $R2

    ClearErrors
    ExecShellWait "runas" "$R1" "/S /allusers"
    ${ifNot} ${Errors}
      ; An uninstaller hands over to a copy of itself and returns at once. Its last act is to take
      ; its entry out of the registry.
      StrCpy $R2 0
      ${Do}
        ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
        ${if} $R0 == ""
        ${orIf} $R2 > 240
          ${Break}
        ${endIf}
        Sleep 500
        IntOp $R2 $R2 + 1
      ${Loop}
    ${endIf}

    ${if} $R0 != ""
      MessageBox MB_OK|MB_ICONEXCLAMATION|MB_TOPMOST "لم تُحذف النسخة القديمة، فلم يتغير شيء. شغّل هذا الملف مرة أخرى ووافق عندما يطلب ويندوز إذن المسؤول.$\r$\n$\r$\nThe old version is still there, so nothing was changed. Run this file again and say yes when Windows asks for an administrator." /SD IDOK
      SetErrorLevel 2
      Quit
    ${endIf}
  ${endIf}
!macroend
