"""Model Context Protocol (MCP) Server for Antigravity Code Orchestrator.

Provides standard JSON-RPC 2.0 stdio interface allowing Antigravity agents
to dispatch and coordinate tasks across OpenCode and Free Claude Code.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from typing import Any, Dict, List, Optional

# Ensure standard streams use UTF-8 on Windows to prevent UnicodeEncodeError with non-ASCII text
if hasattr(sys.stdin, "reconfigure"):
    try:
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# Add workspace directory to sys.path to ensure module imports
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PARENT_DIR = os.path.dirname(CURRENT_DIR)
if PARENT_DIR not in sys.path:
    sys.path.insert(0, PARENT_DIR)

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

TOOLS_METADATA = [
    {
        "name": "orchestrate_dispatch",
        "description": "Dispatch a task to OpenCode or Free Claude Code with configurable model and reasoning effort/effect.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "tool": {
                    "type": "string",
                    "enum": ["opencode", "fcc-opencode", "free-claude-code", "fcc-claude", "claude"],
                    "description": "Tool to execute the task: 'opencode' (direct) or 'free-claude-code' (via FCC proxy).",
                },
                "prompt": {
                    "type": "string",
                    "description": "Task instruction or prompt to execute.",
                },
                "model": {
                    "type": "string",
                    "description": "Optional model ID (e.g. 'opencode/nemotron-3.5-lightning-free', 'nemotron-3-ultra-550b-a55b', etc.).",
                },
                "effort": {
                    "type": "string",
                    "enum": ["none", "low", "medium", "high", "max"],
                    "description": "Reasoning effort / thinking level for the model.",
                },
                "thinking": {
                    "type": "boolean",
                    "description": "Explicitly enable thinking blocks (OpenCode).",
                },
                "timeout": {
                    "type": "number",
                    "default": 120.0,
                    "description": "Execution timeout in seconds.",
                },
                "cwd": {
                    "type": "string",
                    "description": "Working directory for the tool execution.",
                },
                "task_id": {
                    "type": "string",
                    "description": "Optional task identifier for tracking.",
                },
                "files": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional file paths to attach to the task.",
                },
            },
            "required": ["tool", "prompt"],
        },
    },
    {
        "name": "orchestrate_concurrent",
        "description": "Dispatch multiple tasks simultaneously to OpenCode and Free Claude Code without process collision.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "tasks": {
                    "type": "array",
                    "description": "List of tasks to execute concurrently.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "tool": {
                                "type": "string",
                                "enum": ["opencode", "fcc-opencode", "free-claude-code", "fcc-claude", "claude"],
                            },
                            "prompt": {"type": "string"},
                            "model": {"type": "string"},
                            "effort": {
                                "type": "string",
                                "enum": ["none", "low", "medium", "high", "max"],
                            },
                            "thinking": {"type": "boolean"},
                            "timeout": {"type": "number", "default": 120.0},
                            "cwd": {"type": "string"},
                            "files": {
                                "type": "array",
                                "items": {"type": "string"},
                            },
                            "task_id": {"type": "string"},
                        },
                        "required": ["tool", "prompt"],
                    },
                },
            },
            "required": ["tasks"],
        },
    },
    {
        "name": "orchestrate_sequential",
        "description": "Dispatch multiple tasks sequentially to OpenCode and Free Claude Code, with optional output chaining.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "tasks": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "tool": {
                                "type": "string",
                                "enum": ["opencode", "fcc-opencode", "free-claude-code", "fcc-claude", "claude"],
                            },
                            "prompt": {"type": "string"},
                            "model": {"type": "string"},
                            "effort": {
                                "type": "string",
                                "enum": ["none", "low", "medium", "high", "max"],
                            },
                            "thinking": {"type": "boolean"},
                            "timeout": {"type": "number", "default": 120.0},
                            "cwd": {"type": "string"},
                            "files": {
                                "type": "array",
                                "items": {"type": "string"},
                            },
                            "task_id": {"type": "string"},
                        },
                        "required": ["tool", "prompt"],
                    },
                },
                "chain_output": {
                    "type": "boolean",
                    "default": False,
                    "description": "Whether to append earlier task outputs as context to subsequent prompts.",
                },
            },
            "required": ["tasks"],
        },
    },
    {
        "name": "orchestrate_status",
        "description": "Retrieve status and version information for OpenCode, Free Claude Code, and FCC proxy server.",
        "inputSchema": {
            "type": "object",
            "properties": {},
        },
    },
]


class MCPServer:
    """Stdio JSON-RPC 2.0 Model Context Protocol Server."""

    def __init__(self) -> None:
        self.running = True

    async def handle_request(self, request: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        req_id = request.get("id")
        method = request.get("method")
        params = request.get("params", {})

        if method == "initialize":
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {}},
                    "serverInfo": {
                        "name": "antigravity-code-orchestrator",
                        "version": "1.0.0",
                    },
                },
            }

        elif method == "notifications/initialized":
            return None

        elif method == "ping":
            return {"jsonrpc": "2.0", "id": req_id, "result": {}}

        elif method == "tools/list":
            return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS_METADATA}}

        elif method == "tools/call":
            tool_name = params.get("name")
            args = params.get("arguments", {})

            try:
                res_data = await self.call_tool(tool_name, args)
                is_error = False
                if isinstance(res_data, dict) and res_data.get("status") in ("error", "timeout"):
                    is_error = True
                elif isinstance(res_data, list) and any(
                    isinstance(r, dict) and r.get("status") in ("error", "timeout") for r in res_data
                ):
                    is_error = True

                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": json.dumps(res_data, indent=2, ensure_ascii=False),
                            }
                        ],
                        "isError": is_error,
                    },
                }
            except Exception as exc:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": f"Error executing tool '{tool_name}': {type(exc).__name__}: {exc}",
                            }
                        ],
                        "isError": True,
                    },
                }

        else:
            if req_id is not None:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {
                        "code": -32601,
                        "message": f"Method '{method}' not found",
                    },
                }
            return None

    async def call_tool(self, name: str, args: Dict[str, Any]) -> Any:
        if name == "orchestrate_dispatch":
            task = TaskSpec(
                tool=args["tool"],
                prompt=args["prompt"],
                task_id=args.get("task_id"),
                model=args.get("model"),
                effort=args.get("effort"),
                thinking=args.get("thinking"),
                timeout=float(args.get("timeout", 120.0)),
                cwd=args.get("cwd"),
                files=args.get("files"),
                extra_args=args.get("extra_args"),
                env_overrides=args.get("env_overrides"),
            )
            res = await execute_task(task)
            return res.to_dict()

        elif name == "orchestrate_concurrent":
            raw_tasks = args.get("tasks", [])
            if not raw_tasks:
                raise ValueError("No tasks provided for concurrent execution.")
            tasks: List[TaskSpec] = []
            for item in raw_tasks:
                if not isinstance(item, dict):
                    continue
                tasks.append(
                    TaskSpec(
                        tool=item.get("tool", "opencode"),
                        prompt=item.get("prompt", ""),
                        task_id=item.get("task_id"),
                        model=item.get("model"),
                        effort=item.get("effort"),
                        thinking=item.get("thinking"),
                        timeout=float(item.get("timeout", 120.0)),
                        cwd=item.get("cwd"),
                        files=item.get("files"),
                        extra_args=item.get("extra_args"),
                        env_overrides=item.get("env_overrides"),
                    )
                )
            results = await dispatch_concurrent(tasks)
            return [r.to_dict() for r in results]

        elif name == "orchestrate_sequential":
            raw_tasks = args.get("tasks", [])
            if not raw_tasks:
                raise ValueError("No tasks provided for sequential execution.")
            tasks = [
                TaskSpec(
                    tool=item.get("tool", "opencode"),
                    prompt=item.get("prompt", ""),
                    task_id=item.get("task_id"),
                    model=item.get("model"),
                    effort=item.get("effort"),
                    thinking=item.get("thinking"),
                    timeout=float(item.get("timeout", 120.0)),
                    cwd=item.get("cwd"),
                    files=item.get("files"),
                    extra_args=item.get("extra_args"),
                    env_overrides=item.get("env_overrides"),
                )
                for item in raw_tasks
                if isinstance(item, dict)
            ]
            chain = bool(args.get("chain_output", False))
            results = await dispatch_sequential(tasks, chain_output=chain)
            return [r.to_dict() for r in results]

        elif name == "orchestrate_status":
            return get_orchestration_status()

        else:
            raise ValueError(f"Unknown tool name: {name}")

    async def run(self) -> None:
        """Read standard input line by line and dispatch requests."""
        while self.running:
            line = await asyncio.to_thread(sys.stdin.readline)
            if not line:
                break

            line = line.strip()
            if not line:
                continue

            try:
                request = json.loads(line)
            except json.JSONDecodeError:
                continue

            try:
                response = await self.handle_request(request)
                if response is not None:
                    out_line = json.dumps(response, ensure_ascii=False) + "\n"
                    sys.stdout.write(out_line)
                    sys.stdout.flush()
            except Exception as exc:
                if request.get("id") is not None:
                    err_resp = {
                        "jsonrpc": "2.0",
                        "id": request.get("id"),
                        "error": {"code": -32603, "message": f"Internal error: {exc}"},
                    }
                    sys.stdout.write(json.dumps(err_resp, ensure_ascii=False) + "\n")
                    sys.stdout.flush()


def main() -> None:
    server = MCPServer()
    try:
        asyncio.run(server.run())
    except (KeyboardInterrupt, SystemExit):
        pass


if __name__ == "__main__":
    main()
