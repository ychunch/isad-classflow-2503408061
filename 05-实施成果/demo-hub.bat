@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PAGE="
for /d %%D in ("%~dp0web\html*") do if exist "%%~fD\实验综合.html" set "PAGE=%%~fD\实验综合.html"
echo.
echo ============================================================
echo   ISAD Experiment Hub - Combined Lab Overview
echo   Student: 2503408061  Yang Chunchun
echo ============================================================
echo.
if not defined PAGE (
  echo   [ERROR] 实验综合.html not found under web\html*
  goto END
)
echo   Opening: %PAGE%
echo   Local mock mode - test room TEST-20261218, NO production write.
echo.
echo   This page combines:
echo     - 9 textbook chapters + lab framework + 3 project packs
echo     - 8 deliverables D1-D8 and 9 textbook UI features F1-F9
echo   Click "ClassFlow" dock at bottom-right to try F1-F9 live.
echo.
start "" "%PAGE%"
echo   Browser opened. Press any key to close this window.
:END
echo.
pause
