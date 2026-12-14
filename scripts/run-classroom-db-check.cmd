@echo off
setlocal
set "NODE_PATH=C:\Users\LENOVO\Documents\Codex\2026-10-15\hie\work\voichat1012\node_modules"
cd /d "C:\Users\LENOVO\Documents\ChatGPT\SUPPORT PAPER\voichat1012"
set "RESULT=%TEMP%\dart-classroom-db-check-result.txt"
echo DART classroom database check. Enter the password at the hidden prompt below.
echo The password will not be stored. Only the diagnostic result is saved locally.
node scripts\check-classroom-db.cjs --host classroomtest.3otlrtx.mongodb.net --user PHANVANKHA > "%RESULT%"
set "STATUS=%ERRORLEVEL%"
echo Exit code: %STATUS%>>"%RESULT%"
type "%RESULT%"
echo.
echo You may close this window after the result appears.
pause
