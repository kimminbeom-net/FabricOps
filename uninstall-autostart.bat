@echo off
chcp 65001 >nul
schtasks /Delete /F /TN "FabricOps" && echo [OK] Auto start removed.
pause
