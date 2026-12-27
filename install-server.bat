@echo off
chcp 65001 >nul
rem Start FabricOps when Windows boots, even if nobody logs on (monitoring server / always-on PC).
rem It runs as LOCAL SERVICE, a built-in account with few rights. For a laptop use install-autostart.bat instead.
setlocal
cd /d "%~dp0"
if /i "%~1"=="/admin" goto admin
if not exist "data\admin.json" (echo [!] Run start-fabricops.bat once first to set the admin password. & pause & exit /b 1)
if not exist "backend\.venv\Scripts\python.exe" (echo [!] Run start-fabricops.bat once first to install the packages. & pause & exit /b 1)
for /f "usebackq delims=" %%p in (`"backend\.venv\Scripts\python.exe" -c "import sys;print(sys.base_prefix)"`) do set "BASEPY=%%p"
echo "%BASEPY%"| findstr /i /c:"\WindowsApps\" >nul && (
  echo [!] This folder uses Python from the Microsoft Store, which cannot run before logon.
  echo     1. Install Python 3.12 from python.org and choose "Install for all users".
  echo     2. Delete the folder backend\.venv ^(your data folder is not touched^).
  echo     3. Run start-fabricops.bat once, close it, then run this file again.
  pause
  exit /b 1
)
echo This will start FabricOps at boot, before anyone logs on.
echo   - Close the running FabricOps window first.
echo   - Best placed in a folder like C:\FabricOps, with Python installed for all users.
echo   - The key for stored passwords will open for this PC instead of this Windows user, so the data folder is locked to
echo     administrators, you, and the service account.
echo.
choice /c YN /m "Continue"
if errorlevel 2 exit /b 0
"backend\.venv\Scripts\python.exe" backend\svckey.py data machine || (pause & exit /b 1)
set "FO_SELF=%~f0"
echo [*] Asking for administrator rights...
powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath $env:FO_SELF -ArgumentList ('/admin \"'+$env:USERDOMAIN+'\'+$env:USERNAME+'\"')" || (echo [!] Cancelled. & "backend\.venv\Scripts\python.exe" backend\svckey.py data user & pause & exit /b 1)
exit /b 0

:admin
net session >nul 2>nul || (echo [!] Administrator rights are needed. & pause & exit /b 1)
set "FO_DIR=%~dp0"
for /f "usebackq delims=" %%p in (`"backend\.venv\Scripts\python.exe" -c "import sys;print(sys.base_prefix)"`) do set "BASEPY=%%p"
echo [1/4] Folder rights
icacls "%~dp0." /grant "*S-1-5-19:(OI)(CI)RX" /C /Q >nul
icacls "%BASEPY%" /grant "*S-1-5-19:(OI)(CI)RX" /C /Q >nul
icacls "data" /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "%~2:(OI)(CI)F" "*S-1-5-19:(OI)(CI)M" /C /Q >nul || (echo [!] Could not set rights on the data folder. & pause & exit /b 1)
for %%f in ("data\secret.txt" "data\tls\key.pem") do if exist "%%~f" icacls "%%~f" /reset /Q >nul
echo [2/4] Startup task
schtasks /Delete /F /TN "FabricOps" >nul 2>nul
powershell -NoProfile -Command "$ErrorActionPreference='Stop';$a=New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c call \"'+$env:FO_DIR+'start-fabricops.bat\" /svc') -WorkingDirectory $env:FO_DIR;$t=New-ScheduledTaskTrigger -AtStartup;$t.Delay='PT20S';$p=New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount -RunLevel Limited;$s=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable;Register-ScheduledTask -TaskName 'FabricOps Server' -Action $a -Trigger $t -Principal $p -Settings $s -Force|Out-Null;Start-ScheduledTask -TaskName 'FabricOps Server'" || (echo [!] Could not create the task. & pause & exit /b 1)
set "PORT=8080" & set "HTTPS=1" & set "LISTEN=127.0.0.1"
if exist "data\env.txt" for /f "usebackq eol=# tokens=1,* delims==" %%a in ("data\env.txt") do (if /i "%%a"=="PORT" set "PORT=%%b") & (if /i "%%a"=="HTTPS" set "HTTPS=%%b") & (if /i "%%a"=="LISTEN" set "LISTEN=%%b")
echo %PORT%| findstr /r "^[0-9][0-9]*$" >nul || set "PORT=8080"
echo [3/4] Firewall
if "%LISTEN%"=="127.0.0.1" (echo       Only this PC can open FabricOps. Set LISTEN=0.0.0.0 and ALLOW_NETS in data\env.txt to allow others.) else (
  netsh advfirewall firewall show rule name="FabricOps Web" >nul 2>nul || netsh advfirewall firewall add rule name="FabricOps Web" dir=in action=allow protocol=TCP localport=%PORT% >nul
)
set "SCHEME=http"
if "%HTTPS%"=="1" set "SCHEME=https"
echo [4/4] Checking (up to 90 seconds)
for /l %%i in (1,1,45) do (
  curl.exe -ks -o NUL --max-time 2 "%SCHEME%://127.0.0.1:%PORT%/api/health" && goto good
  ping -n 3 127.0.0.1 >nul
)
echo [!] FabricOps did not answer. See data\server.log. To undo: uninstall-server.bat
pause
exit /b 1
:good
echo.
echo [OK] FabricOps is running at %SCHEME%://localhost:%PORT% and starts with Windows. Messages: data\server.log
echo      To update: stop it with uninstall-server.bat, replace the files, run start-fabricops.bat once, then run this again.
choice /c YN /m "Disable sleep so monitoring never pauses"
if not errorlevel 2 (powercfg /change standby-timeout-ac 0 & powercfg /change hibernate-timeout-ac 0)
pause
exit /b 0
