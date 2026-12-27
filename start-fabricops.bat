@echo off
chcp 65001 >nul
title FabricOps
cd /d "%~dp0backend"
set "BG="
if /i "%~1"=="/bg" set "BG=1"
rem /svc : started by Task Scheduler before anyone logs on (install-server.bat). No questions, no package updates.
set "SVC="
if /i "%~1"=="/svc" set "SVC=1"
if defined SVC set "BG=1"
if defined SVC set "FABRICOPS_KEY_SCOPE=machine"
set "RESETPW="
if /i "%~1"=="/resetpw" set "RESETPW=1"
rem /rotate : make a new session signing key (everyone is logged out) - use after a suspected leak
if /i "%~1"=="/rotate" if exist "%~dp0data\secret.txt" del /q "%~dp0data\secret.txt" && echo [*] Session key rotated. Everyone must log in again.

if defined SVC if not exist ".venv\Scripts\python.exe" (echo [!] Run start-fabricops.bat once by hand first. & exit /b 1)
if exist ".venv\Scripts\python.exe" goto havepy
rem prefer Python from python.org (py launcher): the Microsoft Store version cannot run before logon (install-server.bat)
set "PYX=python"
py -3 -c "import sys;sys.exit(0 if sys.version_info>=(3,11) and 'WindowsApps' not in sys.base_prefix else 1)" >nul 2>nul && set "PYX=py -3"
rem Python check - the Microsoft Store alias "python" exists even when Python is missing, so run it
%PYX% -c "import sys;sys.exit(0 if sys.version_info>=(3,11) else 1)" >nul 2>nul
if errorlevel 1 (
  echo [*] Python 3.11+ not found. Installing Python 3.12 for this user with winget...
  where winget >nul 2>nul || (echo [!] winget is not available. Install Python 3.12 from python.org or Microsoft Store, then run this again. & pause & exit /b 1)
  winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements || (echo [!] Python install failed. Install Python 3.12 manually, then run this again. & pause & exit /b 1)
  set "PATH=%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python312\Scripts;%PATH%"
  python -c "import sys" >nul 2>nul || (echo [!] Python installed. Close this window and run start-fabricops.bat again. & pause & exit /b 0)
)

if not exist ".venv\Scripts\python.exe" (
  echo [1/3] First run: installing packages, please wait...
  %PYX% -m venv .venv || (pause & exit /b 1)
  ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || (pause & exit /b 1)
)
:havepy
if defined SVC goto pkgok
rem reinstall packages whenever requirements.txt changes (security updates are applied on the next start)
".venv\Scripts\python.exe" -c "import hashlib,sys,pathlib;h=hashlib.sha256(pathlib.Path('requirements.txt').read_bytes()).hexdigest();p=pathlib.Path('.venv/req.sha');sys.exit(0 if p.exists() and p.read_text()==h else 1)" 2>nul || (
  echo [*] Updating packages to the versions in requirements.txt ...
  ".venv\Scripts\python.exe" -m pip install --upgrade -r requirements.txt >nul && ".venv\Scripts\python.exe" -c "import hashlib,pathlib;pathlib.Path('.venv/req.sha').write_text(hashlib.sha256(pathlib.Path('requirements.txt').read_bytes()).hexdigest())"
)

:pkgok
if not exist "..\data" mkdir "..\data"
if not exist "..\data\secret.txt" ".venv\Scripts\python.exe" -c "import secrets;print(secrets.token_hex(32))" > "..\data\secret.txt"
rem only this Windows user can read the session key (other local accounts cannot forge a login cookie)
if not defined SVC icacls "..\data\secret.txt" /inheritance:r /grant:r "%USERNAME%:F" >nul 2>nul
set /p SECRET_KEY=<"..\data\secret.txt"
set DATA_DIR=..\data

rem defaults - override with KEY=VALUE lines in data\env.txt (LISTEN, PORT, HTTPS, SESSION_IDLE_MIN, SYSLOG_PORT, MONITOR_INTERVAL ...)
set LISTEN=127.0.0.1
set PORT=8080
set SYSLOG_PORT=514
set HTTPS=1
set SESSION_IDLE_MIN=30
rem only known option names are accepted (a line like PATH=... or PYTHONPATH=... in env.txt is ignored)
if exist "..\data\env.txt" for /f "usebackq eol=# tokens=1,* delims==" %%a in ("..\data\env.txt") do call :setenv "%%a" "%%b"
rem only accept the browser's Host names for this PC when listening on loopback (blocks DNS-rebinding pages)
if "%LISTEN%"=="127.0.0.1" if not defined ALLOWED_HOSTS set "ALLOWED_HOSTS=localhost,127.0.0.1,[::1]"
if not "%LISTEN%"=="127.0.0.1" if not "%HTTPS%"=="1" echo [!] WARNING: LISTEN=%LISTEN% with HTTPS=0 sends passwords in clear text over the network. Use HTTPS=1.

rem admin web password: typed twice, 10+ characters with 3 kinds (upper/lower/digit/symbol).
rem Only the hash is stored in data\admin.json.  Forgot it?  run:  start-fabricops.bat /resetpw
set "ADMIN_PASSWORD="
if defined RESETPW (
  echo.
  echo [*] Reset the admin web password
  ".venv\Scripts\python.exe" setpw.py "..\data" || (pause & exit /b 1)
)
if not exist "..\data\admin.json" (
  if defined BG (echo [!] Run start-fabricops.bat once by hand to set the admin password. & exit /b 1)
  echo.
  echo [2/3] Choose the web login password for user admin
  ".venv\Scripts\python.exe" setpw.py "..\data" || (pause & exit /b 1)
)

rem HTTPS (on by default): self-signed certificate in data\tls.
rem Have a company certificate?  Replace data\tls\cert.pem and key.pem.   Turn off: HTTPS=0 in data\env.txt
set "SCHEME=http"
set "SSLARGS="
rem older versions made a CA-capable certificate; if that was trusted, a leaked key.pem could sign any website. Replace it.
set "OLDCA="
if "%HTTPS%"=="1" if exist "..\data\tls\cert.pem" for /f %%f in ('"".venv\Scripts\python.exe" mkcert.py "..\data\tls" --check"') do set "OLDCA=%%f"
if defined OLDCA certutil -user -delstore Root %OLDCA% >nul 2>nul
if defined OLDCA del /q "..\data\tls\cert.pem" "..\data\tls\key.pem"
if defined OLDCA echo [*] Old CA-capable HTTPS certificate removed from the trust store and replaced with a server-only certificate.
if "%HTTPS%"=="1" (
  if not exist "..\data\tls\cert.pem" (
    ".venv\Scripts\python.exe" mkcert.py "..\data\tls" || (pause & exit /b 1)
    if not defined SVC icacls "..\data\tls\key.pem" /inheritance:r /grant:r "%USERNAME%:F" >nul 2>nul
    if not defined BG (
      choice /c YN /m "Trust this certificate on this PC so the browser shows no warning"
      if not errorlevel 2 certutil -user -addstore Root "..\data\tls\cert.pem" >nul
    )
  )
  set "SCHEME=https"
  set "COOKIE_SECURE=true"
  set "SSLARGS=--ssl-keyfile ..\data\tls\key.pem --ssl-certfile ..\data\tls\cert.pem"
)

rem open the Windows Firewall for syslog once (asks for administrator rights)
if not "%SYSLOG_PORT%"=="0" (
  netsh advfirewall firewall show rule name="FabricOps Syslog" >nul 2>nul || (
    if not defined BG (
      echo.
      choice /c YN /m "Open UDP %SYSLOG_PORT% in Windows Firewall to receive device syslog"
      if not errorlevel 2 powershell -NoProfile -Command "Start-Process netsh -Verb RunAs -WindowStyle Hidden -ArgumentList 'advfirewall firewall add rule name=\"FabricOps Syslog\" dir=in action=allow protocol=UDP localport=%SYSLOG_PORT%'"
    )
  )
)

rem NetFlow / IPFIX (UDP 2055) and sFlow (UDP 6343) for the Traffic screen
if not defined FLOW_PORT set FLOW_PORT=2055
if not defined SFLOW_PORT set SFLOW_PORT=6343
netsh advfirewall firewall show rule name="FabricOps Flow" >nul 2>nul || (
  if not defined BG (
    choice /c YN /m "Open UDP %FLOW_PORT% and %SFLOW_PORT% in Windows Firewall to receive NetFlow/sFlow"
    if not errorlevel 2 powershell -NoProfile -Command "Start-Process netsh -Verb RunAs -WindowStyle Hidden -ArgumentList 'advfirewall firewall add rule name=\"FabricOps Flow\" dir=in action=allow protocol=UDP localport=%FLOW_PORT%,%SFLOW_PORT%'"
  )
)

rem X-Forwarded-For is ignored so nobody can fake their address. Behind a reverse proxy on this PC: BEHIND_PROXY=1 in data\env.txt
set "PROXYARGS=--no-proxy-headers"
if "%BEHIND_PROXY%"=="1" set "PROXYARGS=--proxy-headers --forwarded-allow-ips 127.0.0.1"
rem service mode has no window, so keep the messages in data\server.log (one old copy is kept)
set "LOGTO="
if defined SVC (
  if exist "..\data\server.log" move /y "..\data\server.log" "..\data\server.old.log" >nul
  set "LOGTO=>>..\data\server.log 2>&1"
)
set PYTHONWARNINGS=ignore
set PYTHONIOENCODING=utf-8
echo.
echo [3/3] FabricOps running ... %SCHEME%://localhost:%PORT%
echo       Closing this window stops monitoring. Auto start at logon: install-autostart.bat
if not defined BG start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){curl.exe -ks -o NUL --max-time 2 '%SCHEME%://127.0.0.1:%PORT%/api/health'; if($LASTEXITCODE -eq 0){Start-Process '%SCHEME%://localhost:%PORT%'; break}; Start-Sleep -Seconds 1}"
:run
".venv\Scripts\python.exe" -W ignore -m uvicorn app:app --host %LISTEN% --port %PORT% %SSLARGS% --no-server-header --ws-max-size 1048576 --limit-concurrency 400 --timeout-keep-alive 5 %PROXYARGS% %LOGTO%
rem restart automatically if it stops unexpectedly
echo [!] FabricOps stopped. Restarting in 10 seconds... (close this window to quit)
ping -n 11 127.0.0.1 >nul
goto run

:setenv
set "K=%~1"
echo ;LISTEN;PORT;HTTPS;SESSION_IDLE_MIN;CONSOLE_IDLE_MIN;SESSION_MAX_HOURS;SYSLOG_PORT;SYSLOG_ALARM_LEVEL;SYSLOG_RATE;SYSLOG_KNOWN_ONLY;SYSLOG_ALARM_CAP;MONITOR_INTERVAL;FAIL_THRESHOLD;CHECK_METHOD;CHECK_CONCURRENCY;LOGIN_LOCK_FAILS;LOGIN_LOCK_MIN;FLOW_PORT;SFLOW_PORT;FLOW_KNOWN_ONLY;NVD_API_KEY;ZABBIX_URL;ZABBIX_TOKEN;METRICS_TOKEN;ZABBIX_VERIFY_TLS;SSH_KNOWN_HOSTS;TRUSTED_ORIGINS;MAX_BODY_MB;REGEX_TIMEOUT;ADMIN_USER;MAX_NODES;REQUIRE_2FA;PASSWORD_MAX_DAYS;ALLOW_NETS;ALLOWED_HOSTS;AUDIT_SYSLOG;AUDIT_MIN_ROLE;BACKUP_ENCRYPT;SESSION_LOG_DAYS;OUTBOUND_ALLOW_PRIVATE;OUTBOUND_ALLOW_LOOPBACK;LOGIN_LOCK_GLOBAL;BEHIND_PROXY;TFTP_PORT;SCP_PORT;FILES_BIND;FILES_MAX_MB;SERIAL_REMOTE;SNAP_WAIT;BIG_BODY_MB;RESTORE_MAX_MB;FLOW_MAX_EXPORTERS;FLOW_MAX_KEYS; | findstr /i /c:";%K%;" >nul && (set "%K%=%~2") || echo [!] data\env.txt: unknown option "%K%" ignored
exit /b 0
