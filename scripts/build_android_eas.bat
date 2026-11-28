@echo off
setlocal
:: Route EAS temp workspace to D:\Temp to avoid ENOSPC on C: drive
set "TEMP=D:\Temp"
set "TMP=D:\Temp"
:: Support both old and new nuracare repo paths
if exist "D:\Projects\Markova Projects\nuracare\apps\mobile" (
  pushd "D:\Projects\Markova Projects\nuracare\apps\mobile"
) else if exist "C:\Users\darik\Downloads\nuracare-v2\apps\mobile" (
  pushd "C:\Users\darik\Downloads\nuracare-v2\apps\mobile"
) else (
  echo ERROR: Could not find nuracare mobile directory.
  exit /b 1
)
call eas whoami
call eas build --platform android --profile production-apk --non-interactive --no-wait
popd
