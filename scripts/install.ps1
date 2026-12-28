#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Install and launch Dreamland Office on Windows (loopback-only, Node.js 18+).
.PARAMETER Port
  Port for live Codex session monitoring (default: 8793; leaves 8791 free for Pixel Office).
.PARAMETER Demo
  Launch in synthetic demo mode instead of live Codex session tailing.
.PARAMETER Agents
  Number of agents when -Demo is specified (default: 30).
.PARAMETER OpenBrowser
  Automatically open the Dreamland Office URL in your default browser.
#>
[CmdletBinding()]
param(
  [int]$Port = 8793,
  [switch]$Demo,
  [int]$Agents = 30,
  [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Error "Node.js 18+ is required. Install from https://nodejs.org/ and re-run."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$serverPath = Join-Path $repoRoot "server\server.mjs"
if (-not (Test-Path $serverPath)) {
  Write-Error "Could not locate server\server.mjs at $serverPath"
}

$logDir = Join-Path $env:LOCALAPPDATA "DreamlandOffice"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stdoutLog = Join-Path $logDir "bridge-$Port.log"
$stderrLog = Join-Path $logDir "bridge-$Port.err.log"

# Stop any prior Dreamland Office instance bound to the same port
$existing = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like "*$serverPath*" -and $_.CommandLine -match "--port\s+$Port(?:\s|$)" }
foreach ($proc in $existing) {
  Write-Host "Stopping existing Dreamland Office process (PID $($proc.ProcessId)) on port $Port..."
  Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
}

$argsList = @("`"$serverPath`"", "--port", "$Port")
if ($Demo) {
  $argsList += @("--demo", "--agents", "$Agents")
}

Write-Host "Starting Dreamland Office on http://127.0.0.1:$Port/ ..."
$proc = Start-Process -FilePath $nodeCmd.Source -ArgumentList $argsList `
  -WindowStyle Hidden `
  -RedirectStandardOutput $stdoutLog `
  -RedirectStandardError $stderrLog `
  -PassThru

$url = "http://127.0.0.1:$Port/"
$ready = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 300
  try {
    $state = Invoke-RestMethod -Uri "${url}api/state" -TimeoutSec 2
    $ready = $true
    Write-Host "Dreamland Office is LIVE (PID $($proc.Id)) -> $url"
    Write-Host "Session: $($state.sessionLabel) | Agents: $(@($state.agents).Count) | Demo: $($state.demo)"
    break
  } catch { }
}

if (-not $ready) {
  Write-Warning "Bridge did not respond within 6s. Check $stderrLog for details."
  exit 1
}

if ($OpenBrowser) {
  Start-Process $url
}
