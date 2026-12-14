<#
.SYNOPSIS
  Runs a k6 benchmark scenario against one architecture and exports JSON + CSV + HTML results.

.EXAMPLE
  .\run-all.ps1 -Arch monolith -Scenario 02-steady-state -BaseUrl http://20.1.2.3:3000
  .\run-all.ps1 -Arch microservices -Scenario 02-steady-state -BaseUrl http://20.1.2.4
  .\run-all.ps1 -Arch serverless -Scenario 02-steady-state -BaseUrl https://mgl870-dev-func.azurewebsites.net/api
#>
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("monolith", "microservices", "serverless")]
  [string]$Arch,

  [Parameter(Mandatory = $true)]
  [ValidateSet("01-cold-start", "02-steady-state", "03-burst-spike", "04-hot-sku-contention")]
  [string]$Scenario,

  [Parameter(Mandatory = $true)]
  [string]$BaseUrl,

  [switch]$SkipSeed
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$resultsDir = Join-Path $scriptDir "results"
New-Item -ItemType Directory -Force -Path $resultsDir | Out-Null

$scriptPath = Join-Path $scriptDir "$Scenario.js"
$summaryJson = Join-Path $resultsDir "$Scenario-$Arch.json"
$rawCsv = Join-Path $resultsDir "$Scenario-$Arch.csv"
$htmlReport = Join-Path $resultsDir "$Scenario-$Arch.html"

Write-Host "Running [$Scenario] against [$Arch] ($BaseUrl)..." -ForegroundColor Cyan

$env:K6_WEB_DASHBOARD = "true"
$env:K6_WEB_DASHBOARD_EXPORT = $htmlReport

$k6Args = @(
  "run",
  "-e", "BASE_URL=$BaseUrl",
  "--summary-export=$summaryJson",
  "--out", "csv=$rawCsv"
)

if ($SkipSeed) {
  $k6Args += @("-e", "SKIP_SEED=true")
}

$k6Args += $scriptPath

& k6 @k6Args

Remove-Item Env:K6_WEB_DASHBOARD -ErrorAction SilentlyContinue
Remove-Item Env:K6_WEB_DASHBOARD_EXPORT -ErrorAction SilentlyContinue

Write-Host "Saved:" -ForegroundColor Green
Write-Host "  Summary JSON : $summaryJson"
Write-Host "  Raw CSV      : $rawCsv"
Write-Host "  HTML Report  : $htmlReport"
