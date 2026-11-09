@echo off
setlocal

:: ============================================================================
:: TrafficEye Demonstration Launcher (Phase 8.2)
:: Safe One-Click Windows Demo Launcher
:: ============================================================================

title TrafficEye Safe Demo Launcher

:: ----------------------------------------------------------------------------
:: Stage 0: Resolve Project Root Reliably from Script Location
:: ----------------------------------------------------------------------------
set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_ROOT=%%~fI"
cd /d "%PROJECT_ROOT%"

echo ======================================================================
echo    TrafficEye Safe Demonstration Launcher (Phase 8.2)
echo ======================================================================
echo Project Root: %PROJECT_ROOT%
echo.

:: ----------------------------------------------------------------------------
:: Stage 1: Check Required System Tools (Node.js & npm)
:: ----------------------------------------------------------------------------
echo [Stage 1/7] Checking required system tools: Node.js and npm...

where node >nul 2>&1
if errorlevel 1 goto :ERR_NO_NODE

set "NPM_CMD=npm.cmd"
where npm.cmd >nul 2>&1
if not errorlevel 1 goto :NPM_FOUND

set "NPM_CMD=npm"
where npm >nul 2>&1
if not errorlevel 1 goto :NPM_FOUND

goto :ERR_NO_NPM

:NPM_FOUND
for /f "tokens=*" %%V in ('node -v 2^>nul') do set "NODE_VER=%%V"
for /f "tokens=*" %%V in ('call %NPM_CMD% -v 2^>nul') do set "NPM_VER=%%V"
echo   [OK] Node.js is available: %NODE_VER%
echo   [OK] npm is available:     v%NPM_VER% using %NPM_CMD%
echo.

:: ----------------------------------------------------------------------------
:: Stage 2: Verify Database Connection and PostGIS Spatial Extension
:: ----------------------------------------------------------------------------
echo [Stage 2/7] Verifying database connection and PostGIS spatial extension...
node "%PROJECT_ROOT%\scripts\verify_db.js"
if errorlevel 1 goto :ERR_DB_FAILED

echo.
echo   [OK] Database and PostGIS verification passed successfully.
echo.

:: ----------------------------------------------------------------------------
:: Stage 3: Verify Citizen App Prebuilt Web Bundle
:: ----------------------------------------------------------------------------
echo [Stage 3/7] Verifying Citizen App web build artifacts...
if not exist "%PROJECT_ROOT%\citizen-app\build\web\index.html" goto :ERR_NO_WEB_BUNDLE

echo   [OK] Citizen App prebuilt web bundle verified at citizen-app\build\web.
echo.

:: ----------------------------------------------------------------------------
:: Stage 4: Check Port Availability (5000, 8080, 3000)
:: ----------------------------------------------------------------------------
echo [Stage 4/7] Checking availability of demo ports 5000, 8080, 3000...

node -e "const cp=require('child_process');const out=cp.execSync('netstat -ano').toString();const ports=[5000,8080,3000];const conflicts=[];for(const p of ports){const reg=new RegExp('[:.]'+p+'\\s+.*LISTENING\\s+(\\d+)','i');const l=out.split('\n').find(x=>reg.test(x));if(l){conflicts.push({p,pid:l.trim().split(/\s+/).pop()});}}if(conflicts.length){console.log('PORT_CONFLICT');conflicts.forEach(c=>console.log('  * Port '+c.p+' is in use by PID '+c.pid));process.exit(1);}else{console.log('  [OK] All demo ports [5000, 8080, 3000] are free.');}"
if errorlevel 1 goto :ERR_PORT_OCCUPIED

echo.

:: ----------------------------------------------------------------------------
:: Stage 5: Launch Server Processes in Separate Persistent Windows
:: ----------------------------------------------------------------------------
echo [Stage 5/7] Launching server processes in separate persistent terminal windows...
echo   1. Launching Backend API on port 5000 [%NPM_CMD% start]...
start "TrafficEye Backend API [Port 5000]" /D "%PROJECT_ROOT%\backend" cmd /k %NPM_CMD% start

echo   2. Launching Citizen Web App Server on port 8080 [node scripts\serve_web.js]...
start "TrafficEye Citizen App Web [Port 8080]" /D "%PROJECT_ROOT%" cmd /k node scripts\serve_web.js

echo   3. Launching Admin Dashboard Vite Server on port 3000 [%NPM_CMD% run dev]...
start "TrafficEye Admin Dashboard [Port 3000]" /D "%PROJECT_ROOT%\admin-dashboard" cmd /k %NPM_CMD% run dev

echo.
echo   [OK] All three server launch commands issued.
echo.

:: ----------------------------------------------------------------------------
:: Stage 6: Wait for Startup and Verify HTTP Readiness (with Auto-Browser Launch)
:: ----------------------------------------------------------------------------
echo [Stage 6/7] Waiting for services to respond and checking HTTP readiness...
echo Polling endpoints up to 30 seconds:
echo   * Backend Health:   http://localhost:5000/api/health
echo   * Citizen Web App:  http://localhost:8080
echo   * Admin Dashboard:  http://localhost:3000
echo.

node -e "const cp=require('child_process');async function poll(){const eps=[{key:'BACKEND',name:'Backend Health API',url:'http://localhost:5000/api/health',openUrl:null},{key:'CITIZEN',name:'Citizen Web App',url:'http://localhost:8080',openUrl:'http://localhost:8080'},{key:'ADMIN',name:'Admin Dashboard',url:'http://localhost:3000',openUrl:'http://localhost:3000'}];const res={};const opened={};for(let i=1;i<=30;i++){for(const ep of eps){if(!res[ep.key]){try{const r=await fetch(ep.url,{signal:AbortSignal.timeout(1500)});if(r.status>=200&&r.status<400){res[ep.key]=r.status;console.log('  [READY] '+ep.name+' is UP [HTTP '+r.status+'] at '+ep.url);if(ep.openUrl&&!opened[ep.key]){opened[ep.key]=true;console.log('          Opening '+ep.openUrl+' in default browser...');try{cp.exec('start '+ep.openUrl);}catch(e){}}}}catch(err){}}}if(res.BACKEND&&res.CITIZEN&&res.ADMIN)break;await new Promise(r=>setTimeout(r,1000));}const all=res.BACKEND&&res.CITIZEN&&res.ADMIN;console.log('\n======================================================================');console.log('                     SERVICE READINESS SUMMARY');console.log('======================================================================');eps.forEach(ep=>{const st=res[ep.key]?'[READY] [HTTP '+res[ep.key]+']':'[FAILED / TIMEOUT]';console.log('  '+st.padEnd(24)+' '+ep.name.padEnd(20)+' '+ep.url);});console.log('======================================================================');if(!all){process.exit(1);}}poll();"
if errorlevel 1 goto :ERR_READINESS_FAILED

:: ----------------------------------------------------------------------------
:: Stage 7: Demonstration Ready Summary
:: ----------------------------------------------------------------------------
echo.
echo ======================================================================
echo           TRAFFICEYE DEMONSTRATION LAUNCH SUCCESSFUL!
echo ======================================================================
echo All components are verified and operational:
echo.
echo   * Backend API:        http://localhost:5000/api/health
echo   * Citizen Web App:    http://localhost:8080
echo   * Admin Dashboard:    http://localhost:3000
echo.
echo Demonstration Guidelines:
echo   - The three server terminal windows MUST remain open while demonstrating.
echo   - Both web applications have been opened in your default browser.
echo   - To test the citizen workflow, use the Citizen Web App tab.
echo   - To test administrative moderation, use the Admin Dashboard tab.
echo.
echo To cleanly stop the demo when finished:
echo   Close each of the three server terminal windows, or press Ctrl+C in each.
echo ======================================================================
echo.
echo Press any key to close this launcher window [servers remain running]...
pause >nul
exit /b 0

:: ============================================================================
:: Error Handlers
:: ============================================================================
:ERR_NO_NODE
echo.
echo ======================================================================
echo [ERROR] Node.js was not found in your system PATH!
echo ======================================================================
echo Node.js v18 or newer is required to run the TrafficEye demo.
echo Please download and install Node.js from: https://nodejs.org/
echo After installing, restart your terminal or computer and try again.
echo ======================================================================
goto :ABORT

:ERR_NO_NPM
echo.
echo ======================================================================
echo [ERROR] npm was not found in your system PATH!
echo ======================================================================
echo npm is required to run the TrafficEye backend and admin dashboard.
echo Please ensure npm is installed and added to your system PATH.
echo ======================================================================
goto :ABORT

:ERR_DB_FAILED
echo.
echo ======================================================================
echo [ERROR] Database verification failed!
echo ======================================================================
echo The database check reported errors above. The launcher will NOT proceed
echo with starting server processes to avoid cascading startup failures.
echo.
echo Safe instructions to resolve database issues:
echo   1. Ensure the PostgreSQL service is running on your machine.
echo   2. Verify DB credentials in "%PROJECT_ROOT%\.env".
echo   3. Ensure the PostGIS extension is active on the database:
echo        psql -U postgres -d trafficeye -c "CREATE EXTENSION IF NOT EXISTS postgis;"
echo   4. Re-run: node scripts\verify_db.js
echo.
echo Note: The launcher will NEVER automatically reset, truncate, or migrate
echo your database.
echo ======================================================================
goto :ABORT

:ERR_NO_WEB_BUNDLE
echo.
echo ======================================================================
echo [ERROR] Citizen App web build bundle is missing!
echo ======================================================================
echo Expected entry file not found:
echo   "%PROJECT_ROOT%\citizen-app\build\web\index.html"
echo.
echo Safe instructions to compile the Citizen App web bundle:
echo   1. Ensure Flutter SDK is installed and available in your PATH.
echo   2. Open a terminal in "%PROJECT_ROOT%\citizen-app".
echo   3. Run the following commands:
echo        flutter pub get
echo        flutter build web --release
echo.
echo Note: The launcher will NOT silently run builds or modify project
echo dependencies. Please compile the web bundle manually and re-run.
echo ======================================================================
goto :ABORT

:ERR_PORT_OCCUPIED
echo.
echo ======================================================================
echo [ERROR] Required port[s] are already occupied by another process!
echo ======================================================================
echo Safe instructions to resolve port conflicts:
echo   1. The launcher will NEVER terminate existing processes automatically.
echo   2. If previous TrafficEye server terminal windows are still open,
echo      switch to them and close them or press Ctrl+C.
echo   3. To inspect which application owns an occupied port, run:
echo        netstat -ano ^| findstr :^<PORT^>
echo        tasklist /FI "PID eq ^<PID^>"
echo   4. Once the occupying processes have been cleanly stopped, re-run
echo      scripts\start_demo.bat.
echo ======================================================================
goto :ABORT

:ERR_READINESS_FAILED
echo.
echo ======================================================================
echo [WARNING] One or more services did not become ready within 30 seconds!
echo ======================================================================
echo Please inspect the opened terminal windows to review server logs or errors:
echo   - TrafficEye Backend API [Port 5000]
echo   - TrafficEye Citizen App Web [Port 8080]
echo   - TrafficEye Admin Dashboard [Port 3000]
echo ======================================================================
goto :ABORT

:ABORT
echo.
echo Launcher aborted. No services were started or modified.
echo Press any key to close this window...
pause >nul
exit /b 1
