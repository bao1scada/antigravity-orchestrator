"""Command-line interface for Antigravity Code Orchestrator."""

import argparse
import asyncio
import json
import os
import sys
from typing import Any, Dict, List, Optional, Tuple

from orchestrator.engine import (
    EffortLevel,
    TaskResult,
    TaskSpec,
    ToolType,
    dispatch_concurrent,
    dispatch_sequential,
    execute_task,
    get_orchestration_status,
)


def format_result(res: TaskResult, as_json: bool = False) -> str:
    if as_json:
        return json.dumps(res.to_dict(), indent=2, ensure_ascii=False)
    lines = [
        f"[{res.status.upper()}] Task: {res.task_id} | Tool: {res.tool} | Exit code: {res.exit_code} | Duration: {res.duration_seconds}s",
        f"Model: {res.model or 'default'} | Effort: {res.effort or 'default'}",
        "-" * 60,
        res.output if res.status == "success" else f"ERROR: {res.error or res.raw_stderr}",
    ]
    return "\n".join(lines)


async def handle_dispatch(args: argparse.Namespace) -> int:
    task = TaskSpec(
        tool=args.tool,
        prompt=args.prompt,
        task_id=args.task_id,
        model=args.model,
        effort=args.effort,
        thinking=args.thinking,
        timeout=args.timeout,
        cwd=args.cwd,
        files=args.files,
    )
    result = await execute_task(task)
    print(format_result(result, as_json=args.json))
    return 0 if result.status == "success" else 1


def load_tasks_from_file(
    filepath: str,
    default_timeout: float = 120.0,
    default_cwd: Optional[str] = None,
    default_files: Optional[List[str]] = None,
) -> Tuple[Optional[List[TaskSpec]], Optional[str]]:
    if not os.path.isfile(filepath):
        return None, f"Tasks file '{filepath}' not found."
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as exc:
        return None, f"Failed to parse tasks file '{filepath}': {exc}"

    if isinstance(data, dict):
        data = data.get("tasks", [])

    if not isinstance(data, list):
        return None, f"Tasks file '{filepath}' must contain a JSON array or an object with a 'tasks' list."

    tasks: List[TaskSpec] = []
    for idx, item in enumerate(data):
        if not isinstance(item, dict):
            continue
        prompt = item.get("prompt", "")
        if not prompt or not str(prompt).strip():
            continue
        tasks.append(
            TaskSpec(
                tool=item.get("tool", "opencode"),
                prompt=prompt,
                task_id=item.get("task_id"),
                model=item.get("model"),
                effort=item.get("effort"),
                thinking=item.get("thinking"),
                timeout=float(item.get("timeout", default_timeout)),
                cwd=item.get("cwd", default_cwd),
                files=item.get("files", default_files),
            )
        )
    return tasks, None


async def handle_concurrent(args: argparse.Namespace) -> int:
    tasks: List[TaskSpec] = []
    if args.tasks_file:
        loaded, err = load_tasks_from_file(
            args.tasks_file,
            default_timeout=args.timeout,
            default_cwd=args.cwd,
            default_files=args.files,
        )
        if err:
            print(f"Error: {err}", file=sys.stderr)
            return 1
        tasks = loaded or []
    else:
        # Quick dual dispatch if opencode_prompt and claude_prompt given
        if args.opencode_prompt:
            tasks.append(
                TaskSpec(
                    tool=ToolType.OPENCODE,
                    prompt=args.opencode_prompt,
                    task_id="opencode_task",
                    model=args.opencode_model,
                    effort=args.opencode_effort,
                    timeout=args.timeout,
                    cwd=args.cwd,
                    files=args.files,
                )
            )
        if args.claude_prompt:
            tasks.append(
                TaskSpec(
                    tool=ToolType.FREE_CLAUDE_CODE,
                    prompt=args.claude_prompt,
                    task_id="claude_task",
                    model=args.claude_model,
                    effort=args.claude_effort,
                    timeout=args.timeout,
                    cwd=args.cwd,
                    files=args.files,
                )
            )

    if not tasks:
        print("Error: No tasks specified. Use --tasks-file or --opencode-prompt / --claude-prompt.", file=sys.stderr)
        return 1

    results = await dispatch_concurrent(tasks)
    if args.json:
        print(json.dumps([r.to_dict() for r in results], indent=2, ensure_ascii=False))
    else:
        for r in results:
            print(format_result(r))
            print("=" * 60)

    all_success = all(r.status == "success" for r in results)
    return 0 if all_success else 1


async def handle_sequential(args: argparse.Namespace) -> int:
    tasks: List[TaskSpec] = []
    if args.tasks_file:
        loaded, err = load_tasks_from_file(
            args.tasks_file,
            default_timeout=args.timeout,
            default_cwd=args.cwd,
            default_files=args.files,
        )
        if err:
            print(f"Error: {err}", file=sys.stderr)
            return 1
        tasks = loaded or []
    else:
        if args.opencode_prompt:
            tasks.append(
                TaskSpec(
                    tool=ToolType.OPENCODE,
                    prompt=args.opencode_prompt,
                    task_id="opencode_task",
                    model=args.opencode_model,
                    effort=args.opencode_effort,
                    timeout=args.timeout,
                    cwd=args.cwd,
                    files=args.files,
                )
            )
        if args.claude_prompt:
            tasks.append(
                TaskSpec(
                    tool=ToolType.FREE_CLAUDE_CODE,
                    prompt=args.claude_prompt,
                    task_id="claude_task",
                    model=args.claude_model,
                    effort=args.claude_effort,
                    timeout=args.timeout,
                    cwd=args.cwd,
                    files=args.files,
                )
            )

    if not tasks:
        print("Error: No tasks specified. Use --tasks-file or --opencode-prompt / --claude-prompt.", file=sys.stderr)
        return 1

    results = await dispatch_sequential(tasks, chain_output=args.chain_output)
    if args.json:
        print(json.dumps([r.to_dict() for r in results], indent=2, ensure_ascii=False))
    else:
        for r in results:
            print(format_result(r))
            print("=" * 60)

    all_success = all(r.status == "success" for r in results)
    return 0 if all_success else 1


def handle_status(args: argparse.Namespace) -> int:
    status = get_orchestration_status()
    print(json.dumps(status, indent=2, ensure_ascii=False))
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Antigravity Code Orchestrator (OpenCode & Free Claude Code)")
    subparsers = parser.add_subparsers(dest="command", required=True)

    # Subcommand: dispatch
    p_dispatch = subparsers.add_parser("dispatch", help="Dispatch a single task")
    p_dispatch.add_argument("--tool", "-t", required=True, choices=["opencode", "fcc-opencode", "free-claude-code", "fcc-claude", "claude"])
    p_dispatch.add_argument("--prompt", "-p", required=True, help="Task prompt")
    p_dispatch.add_argument("--model", "-m", help="Model name or ID")
    p_dispatch.add_argument("--effort", "-e", help="Reasoning effort level (low, medium, high, max, none)")
    p_dispatch.add_argument("--thinking", action="store_true", help="Explicitly enable thinking blocks (OpenCode)")
    p_dispatch.add_argument("--timeout", type=float, default=120.0, help="Execution timeout in seconds")
    p_dispatch.add_argument("--cwd", help="Working directory")
    p_dispatch.add_argument("--files", "-f", nargs="*", help="Optional file paths to attach to task")
    p_dispatch.add_argument("--task-id", help="Optional task identifier")
    p_dispatch.add_argument("--json", action="store_true", help="Output results as JSON")

    # Subcommand: concurrent
    p_concurrent = subparsers.add_parser("concurrent", help="Dispatch concurrent tasks")
    p_concurrent.add_argument("--tasks-file", help="Path to JSON file with task definitions")
    p_concurrent.add_argument("--opencode-prompt", help="Prompt for OpenCode task")
    p_concurrent.add_argument("--opencode-model", help="Model for OpenCode")
    p_concurrent.add_argument("--opencode-effort", help="Effort for OpenCode")
    p_concurrent.add_argument("--claude-prompt", help="Prompt for Free Claude Code task")
    p_concurrent.add_argument("--claude-model", help="Model for Free Claude Code")
    p_concurrent.add_argument("--claude-effort", help="Effort for Free Claude Code")
    p_concurrent.add_argument("--timeout", type=float, default=120.0, help="Timeout in seconds")
    p_concurrent.add_argument("--cwd", help="Working directory")
    p_concurrent.add_argument("--files", "-f", nargs="*", help="Optional file paths to attach")
    p_concurrent.add_argument("--json", action="store_true", help="Output results as JSON")

    # Subcommand: sequential
    p_seq = subparsers.add_parser("sequential", help="Dispatch sequential tasks")
    p_seq.add_argument("--tasks-file", help="Path to JSON file with task definitions")
    p_seq.add_argument("--opencode-prompt", help="Prompt for OpenCode task")
    p_seq.add_argument("--opencode-model", help="Model for OpenCode")
    p_seq.add_argument("--opencode-effort", help="Effort for OpenCode")
    p_seq.add_argument("--claude-prompt", help="Prompt for Free Claude Code task")
    p_seq.add_argument("--claude-model", help="Model for Free Claude Code")
    p_seq.add_argument("--claude-effort", help="Effort for Free Claude Code")
    p_seq.add_argument("--chain-output", action="store_true", help="Pass previous output to next prompt")
    p_seq.add_argument("--timeout", type=float, default=120.0, help="Timeout in seconds")
    p_seq.add_argument("--cwd", help="Working directory")
    p_seq.add_argument("--files", "-f", nargs="*", help="Optional file paths to attach")
    p_seq.add_argument("--json", action="store_true", help="Output results as JSON")

    # Subcommand: status
    subparsers.add_parser("status", help="Inspect orchestrator status and tool availability")

    parsed_args = parser.parse_args()

    if parsed_args.command == "status":
        sys.exit(handle_status(parsed_args))
    elif parsed_args.command == "dispatch":
        sys.exit(asyncio.run(handle_dispatch(parsed_args)))
    elif parsed_args.command == "concurrent":
        sys.exit(asyncio.run(handle_concurrent(parsed_args)))
    elif parsed_args.command == "sequential":
        sys.exit(asyncio.run(handle_sequential(parsed_args)))


if __name__ == "__main__":
    main()
