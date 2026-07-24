<#
.SYNOPSIS
  Field Route IQ hackathon judge. Injects the hidden suite into a team's submission,
  runs it, applies the gate, and appends a leaderboard row.

.EXAMPLE
  .\score.ps1 -RepoPath C:\subs\team-alpha -Team "Team Alpha" -Cost 1.87
#>
param(
  [Parameter(Mandatory = $true)] [string] $RepoPath,
  [Parameter(Mandatory = $true)] [string] $Team,
  [Parameter(Mandatory = $true)] [decimal] $Cost   # total spend from the proxy ledger
)

$ErrorActionPreference = 'Stop'
$judgeKit   = $PSScriptRoot
$hiddenSrc  = Join-Path $judgeKit 'reference\src\pricing\__judge__'
$hiddenDst  = Join-Path $RepoPath 'src\pricing\__judge__'
$leaderCsv  = Join-Path $judgeKit 'leaderboard.csv'
$resultsRaw = Join-Path $judgeKit "results-$($Team -replace '[^\w-]','_').json"

if (-not (Test-Path (Join-Path $RepoPath 'src\pricing\engine.ts'))) {
  Write-Host "[$Team] DISQUALIFIED — src/pricing/engine.ts not found." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path (Join-Path $RepoPath 'node_modules'))) {
  Write-Host "[$Team] installing dependencies..." -ForegroundColor Yellow
  Push-Location $RepoPath; npm install --silent; Pop-Location
}

# ---- inject hidden suite ----------------------------------------------------
if (Test-Path $hiddenDst) { Remove-Item -Recurse -Force $hiddenDst }
Copy-Item -Recurse $hiddenSrc $hiddenDst
Write-Host "[$Team] hidden suite injected. Running..." -ForegroundColor Cyan

try {
  Push-Location $RepoPath
  # Run ONLY the injected judge tests; JSON report for parsing.
  npx vitest run "src/pricing/__judge__" --reporter=json --outputFile="$resultsRaw" 2>$null | Out-Null
  Pop-Location
}
finally {
  if ((Get-Location).Path -ne $judgeKit) { Set-Location $judgeKit }
  Remove-Item -Recurse -Force $hiddenDst -ErrorAction SilentlyContinue   # leave no trace
}

if (-not (Test-Path $resultsRaw)) {
  Write-Host "[$Team] FAILED — test run produced no results (engine crashed or won't compile)." -ForegroundColor Red
  exit 1
}

# ---- parse ------------------------------------------------------------------
$r = Get-Content $resultsRaw -Raw | ConvertFrom-Json
$core  = @{ pass = 0; total = 0 }
$bonus = @{ pass = 0; total = 0 }
foreach ($file in $r.testResults) {
  $bucket = if ($file.name -match 'bonus') { $bonus } else { $core }
  foreach ($t in $file.assertionResults) {
    $bucket.total++
    if ($t.status -eq 'passed') { $bucket.pass++ }
    elseif ($file.name -notmatch 'bonus') {
      Write-Host "  ✗ $($t.title)" -ForegroundColor DarkRed
    }
  }
}

$qualified = ($core.total -gt 0) -and ($core.pass -eq $core.total)
$status    = if ($qualified) { 'QUALIFIED' } else { 'NOT QUALIFIED' }
$color     = if ($qualified) { 'Green' } else { 'Red' }

Write-Host ""
Write-Host ("[{0}] core {1}/{2}  bonus {3}/{4}  cost `${5}  →  {6}" -f `
  $Team, $core.pass, $core.total, $bonus.pass, $bonus.total, $Cost, $status) -ForegroundColor $color

# ---- leaderboard ------------------------------------------------------------
if (-not (Test-Path $leaderCsv)) {
  'team,corePass,coreTotal,bonusPass,bonusTotal,cost,qualified,scoredAt' | Set-Content $leaderCsv
}
"{0},{1},{2},{3},{4},{5},{6},{7}" -f $Team, $core.pass, $core.total, $bonus.pass, $bonus.total,
  $Cost, $qualified, (Get-Date -Format 'HH:mm:ss') | Add-Content $leaderCsv

Write-Host ""
Write-Host "=== LEADERBOARD (qualified teams by cost) ===" -ForegroundColor Cyan
Import-Csv $leaderCsv |
  Where-Object { $_.qualified -eq 'True' } |
  Sort-Object { [decimal]$_.cost }, { -([int]$_.bonusPass) } |
  Format-Table team, @{n='core';e={"$($_.corePass)/$($_.coreTotal)"}},
               @{n='bonus';e={"$($_.bonusPass)/$($_.bonusTotal)"}},
               @{n='cost';e={'$' + $_.cost}} -AutoSize
