@echo off
REM Double-click this to start the LIVE leaderboard for the session.
REM It scores every fork of your repo, rewrites leaderboard.html every 2 minutes,
REM and opens it in your browser (the page refreshes itself). Leave this window open.
cd /d "%~dp0"
echo Starting the live leaderboard...
echo   - it lists every fork of your repo and scores each one
echo   - rescored every 120s; the browser page reloads every 15s
echo   - leave this window open all session; Ctrl+C to stop
echo.
node leaderboard.mjs --forks --watch 120 --open
pause
