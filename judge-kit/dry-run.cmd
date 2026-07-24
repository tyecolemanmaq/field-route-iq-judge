@echo off
REM Double-click to rehearse the leaderboard with a fake field (no GitHub needed).
REM Generates sample submissions, scores them, and opens the board in your browser.
cd /d "%~dp0"
node dry-run.mjs
pause
