; Extra installer steps for ClayStudio (included automatically by electron-builder).

; The default check treats every program whose path merely *starts with* the
; install folder as "ClayStudio is running" and then blocks the setup with
; "ClayStudio cannot be closed". That also hits other programs (for example a
; folder called "ClayStudio AI Trainer") and can never be solved by the user.
; Here only ClayStudio.exe itself inside the install folder is closed, and the
; setup always continues.
!macro customCheckAppRunning
  DetailPrint "Closing ClayStudio if it is open …"
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -C "Get-CimInstance -ClassName Win32_Process | ? { $$_.Name -eq '${APP_EXECUTABLE_FILENAME}' -and $$_.Path -and $$_.Path.StartsWith('$INSTDIR\', 'CurrentCultureIgnoreCase') } | % { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0"`
  Pop $0
  ; give Windows a moment to release the files
  Sleep 800
!macroend
