@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if /i "%~1"=="/admin" goto admin
set "FO_SELF=%~f0"
echo [*] Asking for administrator rights...
powershell -NoProfile -Command "Start-Process -Wait -Verb RunAs -FilePath $env:FO_SELF -ArgumentList '/admin'" || (echo [!] Cancelled. & pause & exit /b 1)
rem the key goes back to this Windows user only
if exist "backend\.venv\Scripts\python.exe" "backend\.venv\Scripts\python.exe" backend\svckey.py data user
echo [OK] FabricOps no longer starts at boot. Use start-fabricops.bat to run it by hand.
pause
exit /b 0

:admin
net session >nul 2>nul || (echo [!] Administrator rights are needed. & pause & exit /b 1)
schtasks /End /TN "FabricOps Server" >nul 2>nul
schtasks /Delete /F /TN "FabricOps Server" >nul 2>nul
rem stop only the python that belongs to this folder
set "FO_PY=%~dp0backend\.venv"
powershell -NoProfile -Command "$m=@(Get-CimInstance Win32_Process -Filter \"Name like 'python%%'\");$a=@($m|Where-Object{$_.ExecutablePath -like ($env:FO_PY+'\*')});@($a)+@($m|Where-Object{$a.ProcessId -contains $_.ParentProcessId})|Where-Object{$_}|ForEach-Object{Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue}"
icacls "%~dp0." /remove:g "*S-1-5-19" /C /Q >nul
icacls "data" /remove:g "*S-1-5-19" /T /C /Q >nul
netsh advfirewall firewall delete rule name="FabricOps Web" >nul 2>nul
exit /b 0
