@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE=%USERPROFILE%\.workbuddy\binaries\node\versions\22.23.4-6\node.exe"
if not exist "%NODE%" set "NODE=node"
echo.
echo ============================================================
echo   ClassFlow Optimization - Live Demo (A1 + A5)
echo   Student: 2503408061  Yang Chunchun
echo ============================================================
echo.
echo [Step 1/3] Syntax check: src/classflow.js
"%NODE%" --check src\classflow.js
if errorlevel 1 goto FAIL
echo   --^> OK
echo.
echo [Step 2/3] Syntax check: src/classflow-cloud.js
"%NODE%" --check src\classflow-cloud.js
if errorlevel 1 goto FAIL
echo   --^> OK
echo.
echo [Step 3/3] Automated verification (23 assertions)
"%NODE%" tests\verify.cjs
if errorlevel 1 goto FAIL
echo.
echo [Bonus] Git commit history
set "REPO="
if exist "%~dp0..\.git" set "REPO=%~dp0.."
if exist "%~dp0..\isad-classflow-2503408061\.git" set "REPO=%~dp0..\isad-classflow-2503408061"
if defined REPO (
  cd /d "%REPO%"
  git log --oneline -6
) else (
  echo   (skip: git repo not found)
)
echo.
echo ============================================================
echo   DEMO DONE - all checks passed.
echo   Test room: TEST-20261218 (local mock, no production write)
echo ============================================================
goto END
:FAIL
echo.
echo *** FAILED - check Node.js installation and file paths ***
:END
echo.
pause
