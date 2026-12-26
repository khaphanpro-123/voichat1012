@echo off
REM Wrapper cho Windows Task Scheduler — chay daily_export_dq.sh moi ngay.
REM Log append vao research\data\export\cron.log (gitignored).
setlocal
set "BASH=C:\Program Files\Git\bin\bash.exe"
set "REPO=D:\CODE\voichat1012_extracted\voichat1012"
if not exist "%REPO%\research\data\export" mkdir "%REPO%\research\data\export"
"%BASH%" -lc "cd '%REPO%' && bash research/daily_export_dq.sh >> research/data/export/cron.log 2>&1"
endlocal
