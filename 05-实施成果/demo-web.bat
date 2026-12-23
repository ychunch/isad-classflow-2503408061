@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PAGE="
for /d %%D in ("%~dp0web\html*") do if exist "%%~fD\index.html" set "PAGE=%%~fD\index.html"
echo.
echo ============================================================
echo   ClassFlow on ISAD Textbook - Web Demo
echo   Student: 2503408061  Yang Chunchun
echo ============================================================
echo.
if not defined PAGE (
  echo   [ERROR] Textbook index.html not found under web\html*
  goto END
)
echo   Opening: %PAGE%
echo   Local mock mode - test room TEST-20261218, NO production write.
echo.
echo   Click "ClassFlow" dock at bottom-right, then try:
echo     1 Roster import  2 Attendance  3 JSON / GitHub upload
echo     4 Cloud danmaku  5 Publish quiz  6 Submit answer
echo     7 Quiz stats     8 Answer isolation  9 Local danmaku / Practice
echo.
start "" "%PAGE%"
echo   Browser opened. Press any key to close this window.
:END
echo.
pause
