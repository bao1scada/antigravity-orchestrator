<#
.SYNOPSIS
    Antigravity Code Orchestrator Runner Script (OpenCode & Free Claude Code)
.DESCRIPTION
    Runs the orchestrator CLI for dispatching tasks to OpenCode and Free Claude Code
    with configurable model, effort/effect, and concurrency.
.EXAMPLE
    .\run_orchestrator.ps1 status
    .\run_orchestrator.ps1 dispatch --tool opencode --prompt "Write a python function" --model opencode/deepseek-v4.1-flash-free --effort high
    .\run_orchestrator.ps1 concurrent --opencode-prompt "Task 1" --claude-prompt "Task 2"
#>

[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$CliArgs
)

$pythonExe = "C:\Users\baom8\miniconda3\python.exe"
if (-not (Test-Path $pythonExe)) {
    $pythonExe = "python"
}

$env:PYTHONPATH = "d:\Antigravitypj;" + $env:PYTHONPATH

& $pythonExe -m orchestrator.cli @CliArgs
exit $LASTEXITCODE
