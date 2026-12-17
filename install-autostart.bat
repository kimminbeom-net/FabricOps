@echo off
chcp 65001 >nul
rem start FabricOps minimized at Windows logon (Task Scheduler)
if not exist "%~dp0data\admin.json" (echo [!] Run start-fabricops.bat once first to set the admin password. & pause & exit /b 1)
schtasks /Create /F /TN "FabricOps" /SC ONLOGON /RL LIMITED /TR "cmd /c start \"FabricOps\" /min \"%~dp0start-fabricops.bat\" /bg" || (pause & exit /b 1)
echo.
echo [OK] FabricOps will start automatically at the next logon.
echo      To turn off: uninstall-autostart.bat
echo.
choice /c YN /m "Disable sleep while plugged in so monitoring never pauses"
if not errorlevel 2 (powercfg /change standby-timeout-ac 0 & powercfg /change hibernate-timeout-ac 0 & echo [OK] Sleep disabled while plugged in)
pause
