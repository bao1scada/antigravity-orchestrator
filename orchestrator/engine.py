"""Core orchestration engine for OpenCode and Free Claude Code under Antigravity.

Coordinates concurrent or sequential dispatching of tasks to OpenCode (v2.2.5)
and free-claude-code (v6.16.18, including fcc-claude, fcc-opencode, etc.)
with independent model selection and reasoning effort/effect configurations.
"""

from __future__ import annotations

import asyncio
import dataclasses
from enum import Enum
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from typing import Any, Callable, Dict, List, Optional, Tuple, Union
import urllib.error
import urllib.request
import uuid

try:
    from orchestrator.ui_bridge import ensure_ui_running, post_telemetry_event
except Exception:
    def ensure_ui_running(*args, **kwargs):
        return True
    def post_telemetry_event(*args, **kwargs):
        pass

try:
    from orchestrator import task_store
except Exception:
    task_store = None

# Process Creation Flags to prevent visible CMD console windows on Windows
WIN32_NO_WINDOW: int = 0x08000000

def get_win32_subprocess_kwargs() -> Dict[str, Any]:
    """Return kwargs for subprocess.run/Popen that suppress console windows on Windows."""
    if sys.platform == "win32":
        sui = subprocess.STARTUPINFO()
        sui.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        sui.wShowWindow = 0  # SW_HIDE
        return {"creationflags": WIN32_NO_WINDOW, "startupinfo": sui}
    return {}

# In-memory cache for tool CLI versions to ensure /api/status responds in < 1ms
_CLI_VERSION_CACHE: Dict[str, Optional[str]] = {}

# Regular expression to strip ANSI escape codes from CLI outputs
ANSI_ESCAPE_PATTERN = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")

DEFAULT_OPENCODE_MODEL = "opencode/glm-5.3-flash-free"
DEFAULT_FCC_MODEL = "claude-3-5-sonnet"

OPENCODE_MODELS = [
    "opencode/glm-5.3-flash-free",            # Mặc định #1: Não lập trình & logic mạnh nhất
    "opencode/nemotron-3.5-lightning-free",   # Ưu tiên #2: Tốc độ phản hồi cực nhanh + Tool CLI
    "opencode/minimax-m3.1-flash-free",       # Ưu tiên #3: Rất ổn định, đa ngôn ngữ tốt
    "opencode/mimo-v2.6-flash-free",          # Ưu tiên #4: Nhẹ, script tiện ích
    "opencode/flint-40b-free",                # Ưu tiên #5: 40B tham số, cân bằng
    "opencode/big-pickle",                    # Hỗ trợ Full Cache Read/Write $0
    "opencode/nemotron-3.5-super-vl-free",    # Multimodal Vision (UI / Image to Code)
    "opencode/beam-free",
    "opencode/iceman-free",
    "opencode/longcat-2.5-free",
    "opencode/inkling-2-small-free",
    "opencode/deepseek-v4.1-flash-free",      # Giải thuật cao, fallback khi upstream khả dụng
]

OPENCODE_FALLBACK_CHAIN = [
    "opencode/glm-5.3-flash-free",
    "opencode/nemotron-3.5-lightning-free",
    "opencode/minimax-m3.1-flash-free",
    "opencode/big-pickle",
    "opencode/flint-40b-free",
]

FCC_MODELS = [
    "claude-3-5-sonnet",            # Ưu tiên #1: Chuẩn mực cao nhất về Coding, tool-calling & refactoring
    "gemini-2.5-pro",               # Ưu tiên #2: Suy luận code mạnh, ngữ cảnh 1M+, hiểu toàn bộ codebase
    "nemotron-3-ultra-550b-a55b",   # Ưu tiên #3: Model 550B flagship của NVIDIA NIM, thuật toán phức tạp
    "deepseek-v4.1-flash",          # Ưu tiên #4: Sinh code siêu chuẩn, chạy qua NVIDIA NIM ổn định $0
    "mistral-large-4-1t-a52b",      # Ưu tiên #5: Flagship 1T MoE của Mistral, tối ưu logic lập trình
    "gemini-2.5-flash",             # Ưu tiên #6: Siêu nhanh (1-3s), độ trễ cực thấp cho hàm ngắn & test
    "glm-5.3-flash",                # Ưu tiên #7: Zhipu AI qua NIM, mạnh về thuật toán
    "minimax-m3.1-flash",           # Ưu tiên #8: Tốc độ cao, code thông dụng
    "haiku",                        # Ưu tiên #9: Nhẹ, giải thích và sửa lỗi cú pháp nhanh
]

FCC_FALLBACK_CHAIN = [
    "claude-3-5-sonnet",
    "gemini-2.5-pro",
    "nemotron-3-ultra-550b-a55b",
    "deepseek-v4.1-flash",
    "gemini-2.5-flash",
]


class ToolType(str, Enum):
    OPENCODE = "opencode"
    FCC_OPENCODE = "fcc-opencode"
    FREE_CLAUDE_CODE = "free-claude-code"
    FCC_CLAUDE = "fcc-claude"
    CLAUDE = "claude"


class EffortLevel(str, Enum):
    NONE = "none"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    MAX = "max"


@dataclasses.dataclass
class TaskSpec:
    tool: Union[ToolType, str]
    prompt: str
    task_id: Optional[str] = None
    model: Optional[str] = None
    effort: Optional[Union[EffortLevel, str]] = None
    thinking: Optional[bool] = None
    timeout: float = 120.0
    cwd: Optional[str] = None
    files: Optional[List[str]] = None
    extra_args: Optional[List[str]] = None
    env_overrides: Optional[Dict[str, str]] = None

    def __post_init__(self):
        if not self.prompt or not str(self.prompt).strip():
            raise ValueError("Task prompt cannot be empty or whitespace.")
        if not self.task_id:
            self.task_id = f"task_{uuid.uuid4().hex[:8]}"
        else:
            self.task_id = str(self.task_id).strip()

        if isinstance(self.tool, str):
            normalized = self.tool.strip().lower().replace("_", "-")
            try:
                self.tool = ToolType(normalized)
            except ValueError:
                # If tool string isn't an exact enum value, normalize
                if "fcc-open" in normalized:
                    self.tool = ToolType.FCC_OPENCODE
                elif "open" in normalized:
                    self.tool = ToolType.OPENCODE
                elif "claude" in normalized or "fcc" in normalized:
                    self.tool = ToolType.FREE_CLAUDE_CODE
                else:
                    raise ValueError(f"Unsupported tool: {self.tool}")

        if self.effort is not None:
            if isinstance(self.effort, str):
                normalized_effort = self.effort.strip().lower()
                try:
                    self.effort = EffortLevel(normalized_effort)
                except ValueError:
                    self.effort = normalized_effort

        if self.model is not None:
            cleaned_model = str(self.model).strip()
            # Rule 2: TUYỆT ĐỐI KHÔNG nối #low, #medium, #high vào sau tên model cho OpenCode
            if self.tool in (ToolType.OPENCODE, "opencode") or "open" in str(self.tool).lower():
                if "#" in cleaned_model and not self.effort:
                    variant = cleaned_model.split("#")[1].strip().lower()
                    if variant in ("none", "low", "medium", "high", "max"):
                        self.effort = EffortLevel(variant)
                cleaned_model = cleaned_model.split("#")[0].strip()
            self.model = cleaned_model if cleaned_model else None

        if self.cwd is not None:
            cleaned_cwd = str(self.cwd).strip()
            self.cwd = cleaned_cwd if cleaned_cwd else None

        if self.files is not None:
            cleaned_files = [str(f).strip() for f in self.files if f and str(f).strip()]
            self.files = cleaned_files if cleaned_files else None


@dataclasses.dataclass
class TaskResult:
    task_id: str
    tool: str
    command: List[str]
    status: str  # "success", "error", "timeout"
    exit_code: Optional[int]
    duration_seconds: float
    output: str
    raw_stdout: str
    raw_stderr: str
    model: Optional[str] = None
    effort: Optional[str] = None
    error: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return dataclasses.asdict(self)


def strip_ansi(text: str) -> str:
    """Strip terminal escape codes from output."""
    return ANSI_ESCAPE_PATTERN.sub("", text)


def clean_tool_output(output: str, tool: Optional[Union[ToolType, str]] = None) -> str:
    """Clean diagnostic headers, ANSI codes, and server startup banners."""
    text = strip_ansi(output).strip()
    lines = text.splitlines()
    filtered: List[str] = []
    skip_prefixes = (
        "Starting Free Claude Code at",
        "[claude-code:unrecognized_model]",
        "FCC diagnostics copied",
        "> build ·",
        "> build",
        "[System Directive:",
        "[Yêu cầu Reasoning effort =",
        ". : File ",
        "+ . '",
        "+ ~~~",
        "+   ~~~",
        "    + CategoryInfo",
        "    + FullyQualifiedErrorId",
        "At line:",
        "Warning: no stdin data received",
    )
    skip_substrings = (
        "cannot be loaded because running scripts is disabled",
        "about_Execution_Policies",
        "PSSecurityException",
        "UnauthorizedAccess",
    )
    for line in lines:
        stripped = line.strip()
        if any(stripped.startswith(p) for p in skip_prefixes):
            continue
        if any(sub in stripped for sub in skip_substrings):
            continue
        filtered.append(line)
    return "\n".join(filtered).strip()


class ToolResolver:
    """Locate CLI executables on Windows / cross-platform."""

    @staticmethod
    def resolve_executable(name: str) -> Optional[str]:
        # Direct check with shutil.which
        found = shutil.which(name)
        if found:
            return found

        # Fallback well-known paths on this environment
        user_home = Path.home()
        candidates = [
            user_home / ".local" / "bin" / f"{name}.exe",
            user_home / ".local" / "bin" / name,
            user_home / "AppData" / "Roaming" / "npm" / f"{name}.cmd",
            user_home / "AppData" / "Roaming" / "npm" / name,
            Path("C:/Users/baom8/.local/bin") / f"{name}.exe",
            Path("C:/Users/baom8/AppData/Roaming/npm") / f"{name}.cmd",
        ]
        for c in candidates:
            if c.is_file():
                return str(c)
        return None

    @classmethod
    def get_opencode_cmd(cls, use_fcc: bool = False) -> str:
        if not use_fcc:
            # Rule 3: Dùng đúng binary opencode gốc (không dùng fcc-opencode)
            native_exe = shutil.which("opencode.cmd") or shutil.which("opencode")
            if native_exe:
                return native_exe
        name = "fcc-opencode" if use_fcc else "opencode"
        exe = cls.resolve_executable(name)
        if not exe:
            raise FileNotFoundError(f"OpenCode executable '{name}' could not be resolved.")
        return exe

    @classmethod
    def get_free_claude_code_cmd(cls) -> str:
        # Prefer fcc-claude, fallback to claude
        for name in ("fcc-claude", "claude"):
            exe = cls.resolve_executable(name)
            if exe:
                return exe
        raise FileNotFoundError("free-claude-code executable ('fcc-claude' or 'claude') could not be resolved.")


def is_fcc_server_healthy(host: str = "127.0.0.1", port: int = 8082, timeout: float = 1.0) -> bool:
    """Check whether the FCC local proxy server is running and healthy."""
    url = f"http://{host}:{port}/health"
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return 200 <= resp.status < 300
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


async def ensure_fcc_server_ready(timeout: float = 15.0) -> bool:
    """Pre-warm FCC server if not running, avoiding race conditions during concurrent runs."""
    if is_fcc_server_healthy():
        return True

    # Try triggering fcc-doctor or fcc-claude --version to start the server once
    fcc_claude = ToolResolver.resolve_executable("fcc-claude")
    if not fcc_claude:
        return False

    cmd = ["cmd.exe", "/c", fcc_claude, "--version"]
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=WIN32_NO_WINDOW if sys.platform == "win32" else 0,
        )
        await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except Exception:
        pass

    # Wait for health
    deadline = time.monotonic() + 5.0
    while time.monotonic() < deadline:
        if is_fcc_server_healthy():
            return True
        await asyncio.sleep(0.5)
    return is_fcc_server_healthy()


OPENCODE_EFFORT_DIRECTIVES: Dict[str, str] = {
    EffortLevel.NONE.value: (
        "[Yêu cầu Reasoning effort = NONE: Trả lời trực tiếp giải pháp/mã nguồn, bỏ qua khối suy luận <think> để tối ưu tốc độ tối đa] -> "
    ),
    EffortLevel.LOW.value: (
        "[Yêu cầu Reasoning effort = LOW: Hãy suy luận ngắn gọn 2-3 dòng trong khối <think>...</think> rồi trả lời ngay] -> "
    ),
    EffortLevel.MEDIUM.value: (
        "[Yêu cầu Reasoning effort = MEDIUM: Hãy phân tích cân bằng các bước chính trong khối <think>...</think> trước khi đưa ra câu trả lời] -> "
    ),
    EffortLevel.HIGH.value: (
        "[Yêu cầu Reasoning effort = HIGH: Bắt buộc suy luận sâu từng bước trong khối <think>...</think> (phân tích kiến trúc, kiểm tra edge cases, tối ưu code) trước khi xuất kết quả] -> "
    ),
    EffortLevel.MAX.value: (
        "[Yêu cầu Reasoning effort = MAX: Bắt buộc suy luận toàn diện và chuyên sâu trong khối <think>...</think> (kiểm tra toàn bộ edge cases, tối ưu thuật toán) trước khi xuất kết quả] -> "
    ),
}


def get_opencode_effort_directive(
    effort: Optional[Union[EffortLevel, str]],
    thinking: Optional[bool] = None,
) -> str:
    """Map effort level to a prompt directive for OpenCode models."""
    if effort is None:
        if thinking is True:
            effort_str = EffortLevel.MEDIUM.value
        elif thinking is False:
            effort_str = EffortLevel.NONE.value
        else:
            return ""
    elif isinstance(effort, EffortLevel):
        effort_str = effort.value
    else:
        effort_str = str(effort).strip().lower()

    return OPENCODE_EFFORT_DIRECTIVES.get(effort_str, "")


def build_command_for_task(task: TaskSpec) -> Tuple[List[str], Dict[str, str]]:
    """Build the command line and environment dictionary for a task."""
    env = dict(os.environ)
    if task.env_overrides:
        env.update(task.env_overrides)

    cmd: List[str] = []

    if task.tool in (ToolType.OPENCODE, ToolType.FCC_OPENCODE):
        use_fcc = (task.tool == ToolType.FCC_OPENCODE)
        if task.model and any(
            task.model.startswith(p) for p in ("nvidia_nim/", "gemini/", "free-claude-code/", "openai/")
        ):
            use_fcc = True

        exe = ToolResolver.get_opencode_cmd(use_fcc=use_fcc)
        cmd.append(exe)
        cmd.append("run")

        # When running native OpenCode, clean proxy and conflicting FCC API variables
        # while preserving essential environment (USERPROFILE, APPDATA, PATH, etc.)
        if not use_fcc:
            for var in (
                "ANTHROPIC_BASE_URL",
                "OPENAI_BASE_URL",
                "DEEPSEEK_API_KEY",
                "ANTHROPIC_API_KEY",
                "OPENAI_API_KEY",
                "FCC_API_KEY",
                "CLAUDE_BASE_URL",
            ):
                env.pop(var, None)

        # Model configuration: pass the clean model string directly
        if task.model:
            model_raw = str(task.model).strip()
            clean_m = model_raw.split("#")[0].strip()
            if use_fcc and not (clean_m.startswith("free-claude-code/") or clean_m.startswith("opencode/")):
                model_str = f"free-claude-code/{clean_m}"
            elif not use_fcc:
                if "/" not in clean_m:
                    model_str = f"opencode/{clean_m}"
                else:
                    model_str = clean_m
            else:
                model_str = clean_m
        elif use_fcc:
            model_str = f"free-claude-code/{DEFAULT_FCC_MODEL}"
        else:
            model_str = DEFAULT_OPENCODE_MODEL

        # Never append #variant, #effort, or --thinking to opencode/* models
        if model_str:
            clean_model = model_str.split("#")[0].strip()
            cmd.extend(["-m", clean_model])

        if task.files:
            for f in task.files:
                cmd.extend(["-f", str(f)])

        if task.extra_args:
            # Filter out any unsupported flags (--thinking, --effort, -s, --session)
            for arg in task.extra_args:
                if arg not in ("--thinking", "--effort") and not str(arg).startswith("-s") and not str(arg).startswith("--session"):
                    cmd.append(arg)

        # Smart Effort Mapping for OpenCode: prepend reasoning directive to effective prompt
        directive = get_opencode_effort_directive(task.effort, task.thinking)
        effective_prompt = f"{directive}{task.prompt}" if directive else task.prompt
        cmd.append(effective_prompt)

    elif task.tool in (ToolType.FREE_CLAUDE_CODE, ToolType.FCC_CLAUDE, ToolType.CLAUDE):
        exe = ToolResolver.get_free_claude_code_cmd()
        cmd.append(exe)
        cmd.append("-p")  # Non-interactive print mode
        cmd.append("--dangerously-skip-permissions")

        # Model configuration
        claude_model = task.model
        if not claude_model or claude_model.startswith("opencode/") or "deepseek-v4-pro" in claude_model.lower():
            claude_model = DEFAULT_FCC_MODEL
        cmd.extend(["--model", claude_model])

        # Effort / effect configuration for Free Claude Code
        effort_str = None
        if task.effort is not None:
            effort_str = task.effort.value if isinstance(task.effort, EffortLevel) else str(task.effort).lower()
        elif task.thinking is True:
            effort_str = "medium"

        if effort_str in ("low", "medium", "high", "max"):
            cmd.extend(["--effort", effort_str])

        if task.extra_args:
            cmd.extend(task.extra_args)

        # File attachments for Claude Code: prepend @file references if files are provided
        prompt_text = task.prompt
        if task.files:
            file_refs = " ".join(f'@"{f}"' if " " in str(f) else f"@{f}" for f in task.files if str(f).strip())
            prompt_text = f"{file_refs}\n\n{task.prompt}"

        cmd.append(prompt_text)

    else:
        raise ValueError(f"Unsupported tool: {task.tool}")

    return cmd, env


async def terminate_process_tree(pid: int) -> None:
    """Terminate a Windows process tree cleanly."""
    if sys.platform == "win32":
        try:
            kill_proc = await asyncio.create_subprocess_exec(
                "taskkill", "/F", "/T", "/PID", str(pid),
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                creationflags=WIN32_NO_WINDOW if sys.platform == "win32" else 0,
            )
            await kill_proc.communicate()
        except Exception:
            pass
    else:
        try:
            os.kill(pid, 9)
        except OSError:
            pass


async def execute_task(
    task: TaskSpec,
    on_stdout: Optional[Callable[[str], None]] = None,
    on_stderr: Optional[Callable[[str], None]] = None,
    _attempted_models: Optional[List[str]] = None,
) -> TaskResult:
    """Execute a single task asynchronously with process isolation, live streaming, and timeout diagnostics."""
    start_time = time.monotonic()
    process: Optional[asyncio.subprocess.Process] = None
    stdout_chunks: List[str] = []
    stderr_chunks: List[str] = []
    cmd: List[str] = []
    status: str = "error"
    error_msg: Optional[str] = None
    clean_out: str = ""
    exit_code: Optional[int] = 1

    # Auto-ensure UI server & browser are active (only on initial invocation, not retries; skipped if ORCHESTRATOR_NO_UI=1)
    if not _attempted_models and os.environ.get("ORCHESTRATOR_NO_UI", "").lower() not in ("1", "true", "yes"):
        try:
            ensure_ui_running()
        except Exception:
            pass

    try:
        # Validate working directory if specified
        cwd = task.cwd or str(Path.cwd())
        if task.cwd and not os.path.isdir(task.cwd):
            raise FileNotFoundError(f"Working directory '{task.cwd}' does not exist.")

        cmd, env = build_command_for_task(task)
        # Compute clean display command for UI, SQLite DB, and TaskResult (preserving user's raw prompt)
        display_cmd = list(cmd[:-1]) + [task.prompt]

        # Pre-warm FCC server if using FCC tools
        if task.tool in (ToolType.FREE_CLAUDE_CODE, ToolType.FCC_CLAUDE, ToolType.FCC_OPENCODE) or any(
            c for c in cmd if "fcc-" in os.path.basename(c).lower()
        ):
            await ensure_fcc_server_ready()

        # Real-time state detection for live UI indicators
        model_state_tracker = {
            "current_state": "running",
            "thinking_start": 0.0,
        }

        def _detect_and_emit_model_state(raw_line: str) -> None:
            clean = ANSI_ESCAPE_PATTERN.sub("", raw_line).strip()
            if not clean:
                return

            clean_lower = clean.lower()

            # 1. Thinking block detection
            if any(m in clean_lower for m in ("<think>", "<thinking>", "thinking process:", "* thinking:")):
                if model_state_tracker["current_state"] != "thinking":
                    model_state_tracker["current_state"] = "thinking"
                    model_state_tracker["thinking_start"] = time.monotonic()
                    try:
                        post_telemetry_event(
                            "model_state",
                            {
                                "task_id": task.task_id,
                                "state": "thinking",
                                "detail": "Reasoning & Analyzing...",
                            },
                        )
                    except Exception:
                        pass
            elif any(m in clean_lower for m in ("</think>", "</thinking>")):
                dur = round(time.monotonic() - model_state_tracker["thinking_start"], 1) if model_state_tracker["thinking_start"] else 0
                model_state_tracker["current_state"] = "generating"
                try:
                    post_telemetry_event(
                        "model_state",
                        {
                            "task_id": task.task_id,
                            "state": "generating",
                            "detail": f"Thought finished ({dur}s)",
                            "duration": dur,
                        },
                    )
                except Exception:
                    pass

            # 2. Tool call detection
            elif any(clean_lower.startswith(prefix) for prefix in (
                "tool:", "tool call:", "running tool:", "calling tool:", "executing:", "action:"
            )) or (clean.startswith("> ") and len(clean) > 2):
                detail = clean[:80]
                model_state_tracker["current_state"] = "tool_call"
                try:
                    post_telemetry_event(
                        "model_state",
                        {
                            "task_id": task.task_id,
                            "state": "tool_call",
                            "detail": detail,
                        },
                    )
                except Exception:
                    pass
            elif model_state_tracker["current_state"] == "running" and len(clean) > 0 and not clean.startswith("["):
                model_state_tracker["current_state"] = "generating"
                try:
                    post_telemetry_event(
                        "model_state",
                        {
                            "task_id": task.task_id,
                            "state": "generating",
                            "detail": "Streaming response...",
                        },
                    )
                except Exception:
                    pass

        async def _read_stream(
            stream: asyncio.StreamReader,
            chunks: List[str],
            callback: Optional[Callable[[str], None]],
            is_stderr: bool = False,
        ) -> None:
            try:
                while True:
                    try:
                        line_bytes = await stream.readline()
                    except ValueError:
                        # Chunk overrun: read chunk directly without failing or dropping
                        line_bytes = await stream.read(65536)
                    if not line_bytes:
                        break
                    line_str = line_bytes.decode("utf-8", errors="replace")
                    chunks.append(line_str)
                    _detect_and_emit_model_state(line_str)
                    if callback:
                        try:
                            callback(line_str)
                        except Exception:
                            pass
                    try:
                        post_telemetry_event("stderr" if is_stderr else "stdout", {"task_id": task.task_id, "line": line_str})
                    except Exception:
                        pass
            except Exception:
                pass

        timed_out = False
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=cwd,
            env=env,
            creationflags=WIN32_NO_WINDOW if sys.platform == "win32" else 0,
        )

        if process and process.pid:
            try:
                post_telemetry_event(
                    "task_start",
                    {
                        "task_id": task.task_id,
                        "pid": process.pid,
                        "tool": task.tool.value if isinstance(task.tool, ToolType) else str(task.tool),
                        "model": task.model,
                        "effort": task.effort.value if isinstance(task.effort, EffortLevel) else str(task.effort or "none"),
                        "prompt": task.prompt,
                        "cwd": cwd,
                        "timeout": task.timeout,
                        "files": task.files or [],
                    },
                )
                if task_store and task.task_id:
                    task_store.create_task(
                        task_id=task.task_id,
                        tool=task.tool.value if isinstance(task.tool, ToolType) else str(task.tool),
                        model=task.model,
                        effort=task.effort.value if isinstance(task.effort, EffortLevel) else str(task.effort or "none"),
                        prompt=task.prompt,
                        command=display_cmd,
                        pid=process.pid,
                    )
            except Exception:
                pass

        out_reader = asyncio.create_task(_read_stream(process.stdout, stdout_chunks, on_stdout, is_stderr=False))
        err_reader = asyncio.create_task(_read_stream(process.stderr, stderr_chunks, on_stderr, is_stderr=True))

        try:
            await asyncio.wait_for(process.wait(), timeout=task.timeout)
        except asyncio.TimeoutError:
            timed_out = True
            if process and process.pid:
                await terminate_process_tree(process.pid)
                try:
                    await asyncio.wait_for(process.wait(), timeout=2.0)
                except Exception:
                    pass
        except asyncio.CancelledError:
            if process and process.pid:
                await terminate_process_tree(process.pid)
                try:
                    await asyncio.wait_for(process.wait(), timeout=2.0)
                except Exception:
                    pass
            out_reader.cancel()
            err_reader.cancel()
            raise

        # Ensure remaining buffered streams are completely drained
        await asyncio.gather(out_reader, err_reader, return_exceptions=True)

        duration = time.monotonic() - start_time
        exit_code = process.returncode

        raw_stdout = "".join(stdout_chunks)
        raw_stderr = "".join(stderr_chunks)
        clean_out = clean_tool_output(raw_stdout, task.tool)
        clean_err = clean_tool_output(raw_stderr, task.tool)

        # Detect if the explicitly requested model was flagged as unrecognized in FCC diagnostics
        unrecognized_model = False
        if "[claude-code:unrecognized_model]" in (raw_stderr + raw_stdout):
            unrecognized_model = True

        if timed_out:
            status = "timeout"
            error_msg = f"Task timed out after {task.timeout} seconds"
        elif exit_code == 0:
            if unrecognized_model and not clean_out:
                status = "error"
                error_msg = f"Model '{task.model or 'specified'}' was not recognized or supported by Free Claude Code."
            elif not clean_out:
                status = "error"
                error_msg = f"Tool exited with code 0 but produced no output. Diagnostics: {clean_err}" if clean_err else "Tool exited with code 0 but produced no output."
            else:
                status = "success"
                error_msg = None
        else:
            # Non-zero exit code
            error_msg = clean_err or clean_out or f"Process exited with code {exit_code}"
            combined_error = f"{raw_stderr}\n{raw_stdout}\n{clean_err}\n{clean_out}"

            # Auto-fallback: check for HTTP 402, HTTP 429, or quota / insufficient balance errors
            is_quota_or_balance_error = any(
                pattern in combined_error
                for pattern in (
                    "HTTP 402",
                    "insufficient_balance_error",
                    "Insufficient Balance",
                    "HTTP 429",
                    "Free usage limit reached",
                    "Model unavailable",
                    "Variant unavailable",
                )
            )

            # If variant is unavailable for the selected model, retry immediately without variant
            if "Variant unavailable" in combined_error and task.model and "#" in task.model:
                base_m = task.model.split("#")[0]
                no_variant_task = dataclasses.replace(task, model=base_m, effort=None)
                return await execute_task(
                    no_variant_task,
                    on_stdout=on_stdout,
                    on_stderr=on_stderr,
                    _attempted_models=_attempted_models,
                )

            current_m = task.model or DEFAULT_OPENCODE_MODEL
            base_current_m = current_m.split("#")[0]

            attempted = list(_attempted_models or [])
            if base_current_m not in attempted:
                attempted.append(base_current_m)
            if current_m not in attempted:
                attempted.append(current_m)

            if is_quota_or_balance_error and task.tool == ToolType.OPENCODE:
                # Find next model in OPENCODE_FALLBACK_CHAIN
                next_fallback_model = None
                for candidate in OPENCODE_FALLBACK_CHAIN:
                    if candidate not in attempted and candidate != base_current_m:
                        next_fallback_model = candidate
                        break

                if next_fallback_model:
                    fallback_msg = (
                        f"[AUTO-FALLBACK] Model '{current_m}' gặp lỗi HTTP 402/Quota, "
                        f"đang chuyển sang '{next_fallback_model}'..."
                    )
                    # Broadcast to live UI Terminal & callbacks
                    if on_stderr:
                        try:
                            on_stderr(f"\n{fallback_msg}\n")
                        except Exception:
                            pass
                    try:
                        post_telemetry_event(
                            "stderr",
                            {"task_id": task.task_id, "line": fallback_msg},
                        )
                    except Exception:
                        pass

                    # Preserve reasoning effort if present, but never for native opencode/* models
                    effort_suffix = ""
                    if not next_fallback_model.startswith("opencode/"):
                        if "#" in current_m:
                            effort_suffix = "#" + current_m.split("#")[1]
                        elif task.effort and str(task.effort).lower() not in (EffortLevel.NONE.value, "none"):
                            effort_val = task.effort.value if isinstance(task.effort, EffortLevel) else str(task.effort).lower()
                            effort_suffix = f"#{effort_val}"

                    retry_model = f"{next_fallback_model}{effort_suffix}"
                    try:
                        post_telemetry_event(
                            "model_fallback",
                            {
                                "task_id": task.task_id,
                                "from_model": current_m,
                                "to_model": retry_model,
                                "reason": "HTTP 402 / Quota Exceeded",
                            },
                        )
                        if task_store:
                            task_store.update_task_model(task.task_id, retry_model)
                    except Exception:
                        pass

                    fallback_task = dataclasses.replace(task, model=retry_model)
                    return await execute_task(
                        fallback_task,
                        on_stdout=on_stdout,
                        on_stderr=on_stderr,
                        _attempted_models=attempted,
                    )

                # Fallback to Free Claude Code if all OpenCode native free models were exhausted
                if task.tool == ToolType.OPENCODE:
                    fcc_msg = (
                        f"[AUTO-FALLBACK] Toàn bộ free model OpenCode đã đạt giới hạn quota. "
                        f"Tự động chuyển tiếp sang Free Claude Code ({DEFAULT_FCC_MODEL})..."
                    )
                    if on_stderr:
                        try:
                            on_stderr(f"\n{fcc_msg}\n")
                        except Exception:
                            pass
                    try:
                        post_telemetry_event(
                            "stderr",
                            {"task_id": task.task_id, "line": fcc_msg},
                        )
                        post_telemetry_event(
                            "model_fallback",
                            {
                                "task_id": task.task_id,
                                "from_model": current_m,
                                "to_model": DEFAULT_FCC_MODEL,
                                "reason": "All OpenCode Models Exhausted",
                            },
                        )
                        if task_store:
                            task_store.update_task_model(task.task_id, DEFAULT_FCC_MODEL)
                    except Exception:
                        pass
                    fcc_fallback_task = dataclasses.replace(
                        task,
                        tool=ToolType.FREE_CLAUDE_CODE,
                        model=DEFAULT_FCC_MODEL,
                    )
                    return await execute_task(fcc_fallback_task, on_stdout=on_stdout, on_stderr=on_stderr)

            # Fallback for Free Claude Code if an error / quota / uncredited model occurs
            if is_quota_or_balance_error and task.tool in (ToolType.FREE_CLAUDE_CODE, ToolType.FCC_CLAUDE):
                next_fcc_model = None
                for cand in FCC_FALLBACK_CHAIN:
                    if cand not in attempted and cand != (task.model or DEFAULT_FCC_MODEL):
                        next_fcc_model = cand
                        break

                if next_fcc_model:
                    claude_fb_msg = (
                        f"[AUTO-FALLBACK] Model Claude '{task.model}' gặp lỗi hoặc hết quota. "
                        f"Tự động chuyển sang '{next_fcc_model}'..."
                    )
                    if on_stderr:
                        try:
                            on_stderr(f"\n{claude_fb_msg}\n")
                        except Exception:
                            pass
                    try:
                        post_telemetry_event(
                            "stderr",
                            {"task_id": task.task_id, "line": claude_fb_msg},
                        )
                        post_telemetry_event(
                            "model_fallback",
                            {
                                "task_id": task.task_id,
                                "from_model": task.model,
                                "to_model": next_fcc_model,
                                "reason": "Claude Upstream Error / Quota",
                            },
                        )
                        if task_store:
                            task_store.update_task_model(task.task_id, next_fcc_model)
                    except Exception:
                        pass
                    fallback_task = dataclasses.replace(task, model=next_fcc_model)
                    return await execute_task(
                        fallback_task,
                        on_stdout=on_stdout,
                        on_stderr=on_stderr,
                        _attempted_models=attempted,
                    )

            status = "error"

        try:
            if task_store:
                task_store.complete_task(
                    task_id=task.task_id,
                    status=status,
                    exit_code=exit_code,
                    output=clean_out,
                    error=error_msg,
                    duration_seconds=round(duration, 3),
                    model=task.model,
                    command=display_cmd,
                )
            post_telemetry_event(
                "completed",
                {
                    "task_id": task.task_id,
                    "status": status,
                    "exit_code": exit_code,
                    "duration_seconds": round(duration, 3),
                    "output_summary": clean_out[:200] if clean_out else "",
                    "model": task.model,
                },
            )
        except Exception:
            pass

        return TaskResult(
            task_id=task.task_id or "",
            tool=task.tool.value if isinstance(task.tool, ToolType) else str(task.tool),
            command=display_cmd,
            status=status,
            exit_code=exit_code,
            duration_seconds=round(duration, 3),
            output=clean_out,
            raw_stdout=raw_stdout,
            raw_stderr=raw_stderr,
            model=task.model,
            effort=task.effort.value if isinstance(task.effort, EffortLevel) else task.effort,
            error=error_msg,
        )

    except asyncio.CancelledError:
        duration = time.monotonic() - start_time
        if process and process.pid:
            await terminate_process_tree(process.pid)
            try:
                await asyncio.wait_for(process.wait(), timeout=2.0)
            except Exception:
                pass
        if "out_reader" in locals() and not out_reader.done():
            out_reader.cancel()
        if "err_reader" in locals() and not err_reader.done():
            err_reader.cancel()
        raise

    except Exception as exc:
        duration = time.monotonic() - start_time
        if process and process.pid:
            await terminate_process_tree(process.pid)
            try:
                await asyncio.wait_for(process.wait(), timeout=2.0)
            except Exception:
                pass
        try:
            post_telemetry_event(
                "completed",
                {
                    "task_id": task.task_id,
                    "status": status,
                    "exit_code": exit_code,
                    "duration_seconds": round(duration, 3),
                    "output_summary": clean_out[:200] if clean_out else "",
                },
            )
        except Exception:
            pass

        return TaskResult(
            task_id=task.task_id or "",
            tool=task.tool.value if isinstance(task.tool, ToolType) else str(task.tool),
            command=cmd,
            status="error",
            exit_code=None,
            duration_seconds=round(duration, 3),
            output="",
            raw_stdout="".join(stdout_chunks),
            raw_stderr="".join(stderr_chunks),
            model=task.model,
            effort=task.effort.value if isinstance(task.effort, EffortLevel) else task.effort,
            error=str(exc),
        )


async def dispatch_concurrent(tasks: List[TaskSpec]) -> List[TaskResult]:
    """Execute multiple tasks concurrently with full process isolation."""
    if not tasks:
        return []

    # Ensure FCC proxy is pre-warmed so concurrent tasks do not collide on server startup
    needs_fcc = any(
        t.tool in (ToolType.FREE_CLAUDE_CODE, ToolType.FCC_CLAUDE, ToolType.FCC_OPENCODE)
        for t in tasks
    )
    if needs_fcc:
        await ensure_fcc_server_ready()

    coros = [execute_task(t) for t in tasks]
    raw_results = await asyncio.gather(*coros, return_exceptions=True)
    results: List[TaskResult] = []
    for idx, r in enumerate(raw_results):
        if isinstance(r, Exception):
            results.append(
                TaskResult(
                    task_id=tasks[idx].task_id or f"task_{idx}",
                    tool=tasks[idx].tool.value if isinstance(tasks[idx].tool, ToolType) else str(tasks[idx].tool),
                    command=[],
                    status="error",
                    exit_code=None,
                    duration_seconds=0.0,
                    output="",
                    raw_stdout="",
                    raw_stderr="",
                    model=tasks[idx].model,
                    effort=tasks[idx].effort.value if isinstance(tasks[idx].effort, EffortLevel) else tasks[idx].effort,
                    error=f"Uncaught task exception: {type(r).__name__}: {r}",
                )
            )
        else:
            results.append(r)
    return results


async def dispatch_sequential(tasks: List[TaskSpec], chain_output: bool = False) -> List[TaskResult]:
    """Execute tasks sequentially, optionally injecting earlier output into subsequent tasks."""
    if not tasks:
        return []

    results: List[TaskResult] = []
    last_output = ""
    for task in tasks:
        if chain_output and last_output:
            replaced = False
            for placeholder in ("{previous_output}", "{last_output}", "{PREVIOUS_OUTPUT}", "{LAST_OUTPUT}"):
                if placeholder in task.prompt:
                    task.prompt = task.prompt.replace(placeholder, last_output)
                    replaced = True
            if not replaced:
                task.prompt = f"{task.prompt}\n\n[Context from previous task]:\n{last_output}"
        res = await execute_task(task)
        results.append(res)
        if res.status == "success":
            candidate = res.output or res.raw_stdout.strip()
            if candidate:
                last_output = candidate
    return results


def get_orchestration_status() -> Dict[str, Any]:
    """Inspect environment, tool paths, versions, and proxy health."""
    global _CLI_VERSION_CACHE
    status: Dict[str, Any] = {
        "fcc_server_healthy": is_fcc_server_healthy(),
        "tools": {},
    }

    # OpenCode check
    opencode_path = ToolResolver.resolve_executable("opencode")
    cached_opencode_ver = _CLI_VERSION_CACHE.get("opencode")
    status["tools"]["opencode"] = {
        "installed": opencode_path is not None,
        "path": opencode_path,
        "version": cached_opencode_ver,
    }
    if opencode_path and "opencode" not in _CLI_VERSION_CACHE:
        try:
            res = subprocess.run(
                ["cmd.exe", "/c", opencode_path, "--version"],
                capture_output=True,
                text=True,
                timeout=5,
                **get_win32_subprocess_kwargs(),
            )
            if res.returncode == 0:
                _CLI_VERSION_CACHE["opencode"] = res.stdout.strip()
                status["tools"]["opencode"]["version"] = _CLI_VERSION_CACHE["opencode"]
            else:
                _CLI_VERSION_CACHE["opencode"] = None
        except Exception:
            _CLI_VERSION_CACHE["opencode"] = None

    # free-claude-code check
    fcc_claude_path = ToolResolver.resolve_executable("fcc-claude")
    claude_path = ToolResolver.resolve_executable("claude")
    fcc_doctor_path = ToolResolver.resolve_executable("fcc-doctor")

    cached_fcc_ver = _CLI_VERSION_CACHE.get("fcc_server")
    status["tools"]["free_claude_code"] = {
        "installed": (fcc_claude_path is not None or claude_path is not None),
        "fcc_claude_path": fcc_claude_path,
        "claude_path": claude_path,
        "fcc_doctor_path": fcc_doctor_path,
        "version": cached_fcc_ver,
    }

    fcc_server_path = ToolResolver.resolve_executable("fcc-server")
    if fcc_server_path and "fcc_server" not in _CLI_VERSION_CACHE:
        try:
            res = subprocess.run(
                ["cmd.exe", "/c", fcc_server_path, "--version"],
                capture_output=True,
                text=True,
                timeout=5,
                **get_win32_subprocess_kwargs(),
            )
            if res.returncode == 0:
                _CLI_VERSION_CACHE["fcc_server"] = res.stdout.strip()
                status["tools"]["free_claude_code"]["version"] = _CLI_VERSION_CACHE["fcc_server"]
            else:
                _CLI_VERSION_CACHE["fcc_server"] = None
        except Exception:
            _CLI_VERSION_CACHE["fcc_server"] = None

    status["supported_models"] = {
        "opencode": OPENCODE_MODELS,
        "free-claude-code": FCC_MODELS,
    }
    status["default_models"] = {
        "opencode": DEFAULT_OPENCODE_MODEL,
        "free-claude-code": DEFAULT_FCC_MODEL,
    }
    status["supported_efforts"] = ["none", "low", "medium", "high", "max"]

    return status
