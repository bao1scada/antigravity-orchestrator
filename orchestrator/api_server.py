"""FastAPI & WebSocket Server for Antigravity Code Orchestrator.

Provides REST endpoints, real-time WebSocket streaming, internal cross-process telemetry ingestion,
and static frontend hosting for the Mission Control Dashboard at http://localhost:8765.
"""

from __future__ import annotations

import asyncio
from collections import deque
from contextlib import asynccontextmanager
import datetime
import json
import os
import platform
import sys
import threading
import time
from typing import Any, Dict, List, Optional, Set
import uuid

# Ensure Windows Proactor event loop for asynchronous subprocesses
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Ensure workspace root is in path
WORKSPACE_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if WORKSPACE_ROOT not in sys.path:
    sys.path.insert(0, WORKSPACE_ROOT)

from orchestrator import task_store
from orchestrator.engine import (
    DEFAULT_OPENCODE_MODEL,
    DEFAULT_FCC_MODEL,
    OPENCODE_MODELS,
    FCC_MODELS,
    EffortLevel,
    TaskResult,
    TaskSpec,
    ToolResolver,
    ToolType,
    build_command_for_task,
    clean_tool_output,
    ensure_fcc_server_ready,
    execute_task,
    get_orchestration_status,
    is_fcc_server_healthy,
    terminate_process_tree,
)


# -------------------------------------------------------------------------
# Debug Logging & Diagnostic Subsystem
# -------------------------------------------------------------------------
SERVER_DEBUG_LOG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "server_debug.log")
_log_file_lock = threading.Lock()
debug_ring_buffer: deque = deque(maxlen=1000)
SERVER_START_TIME = datetime.datetime.now(datetime.timezone.utc)


def append_to_debug_file(entry: Dict[str, Any]) -> None:
    """Safely append a structured log entry to server_debug.log."""
    try:
        with _log_file_lock:
            ts = entry.get("timestamp", datetime.datetime.now(datetime.timezone.utc).isoformat())
            lvl = str(entry.get("level", "info")).upper()
            cat = str(entry.get("category", "server")).upper()
            msg = entry.get("message", "")
            ctx = entry.get("context")
            task_id = entry.get("task_id")

            parts = [f"[{ts}]", f"[{lvl}]", f"[{cat}]"]
            if task_id:
                parts.append(f"[task:{task_id}]")
            parts.append(msg)
            if ctx:
                try:
                    parts.append(f"| context={json.dumps(ctx, ensure_ascii=False)}")
                except Exception:
                    parts.append(f"| context={str(ctx)}")

            line = " ".join(parts) + "\n"
            os.makedirs(os.path.dirname(SERVER_DEBUG_LOG_PATH), exist_ok=True)
            with open(SERVER_DEBUG_LOG_PATH, "a", encoding="utf-8", errors="replace") as f:
                f.write(line)
    except Exception:
        # Logging errors should never interrupt server operations
        pass


def log_debug_event(
    level: str,
    message: str,
    category: str = "server",
    context: Optional[Dict[str, Any]] = None,
    task_id: Optional[str] = None,
    write_to_file: Optional[bool] = None,
) -> Dict[str, Any]:
    """Record an event into the in-memory ring buffer (maxlen=1000) and conditionally write to server_debug.log."""
    entry: Dict[str, Any] = {
        "id": f"log_{uuid.uuid4().hex[:8]}",
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "level": level.lower(),
        "category": category,
        "message": message,
        "task_id": task_id,
        "context": context or {},
    }
    debug_ring_buffer.append(entry)

    # Persist critical events, errors, warnings, client reports, or explicit write_to_file
    should_write = write_to_file
    if should_write is None:
        should_write = (
            entry["level"] in ("error", "critical", "warn")
            or category in ("client", "lifecycle", "exception")
        )

    if should_write:
        append_to_debug_file(entry)

    return entry


class ConnectionManager:
    """Manage active WebSocket connections and broadcasting."""

    def __init__(self):
        self.active_connections: Set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        async with self._lock:
            self.active_connections.add(websocket)
            count = len(self.active_connections)
        log_debug_event("info", f"WebSocket client connected. Active connections: {count}", category="websocket")

    async def disconnect(self, websocket: WebSocket):
        async with self._lock:
            self.active_connections.discard(websocket)
            count = len(self.active_connections)
        log_debug_event("info", f"WebSocket client disconnected. Active connections: {count}", category="websocket")

    async def broadcast(self, message: Dict[str, Any]):
        """Broadcast payload to all connected clients."""
        async with self._lock:
            dead_connections = set()
            for connection in self.active_connections:
                try:
                    await connection.send_json(message)
                except Exception:
                    dead_connections.add(connection)
            for dead in dead_connections:
                self.active_connections.discard(dead)
            if dead_connections:
                log_debug_event("warn", f"Pruned {len(dead_connections)} dead WebSocket connection(s)", category="websocket")


ws_manager = ConnectionManager()
active_tasks: Dict[str, Dict[str, Any]] = {}
active_processes: Dict[str, asyncio.subprocess.Process] = {}
task_pids: Dict[str, int] = {}  # Cross-process task PID mapping
running_asyncio_tasks: Dict[str, asyncio.Task] = {}  # Active asyncio tasks for clean cancellation


async def broadcast_event(
    event: str,
    task_id: str,
    data: Any,
    batch_id: Optional[str] = None,
):
    """Broadcast standardized event across WebSocket."""
    payload = {
        "event": event,
        "task_id": task_id,
        "batch_id": batch_id,
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "data": data,
    }
    await ws_manager.broadcast(payload)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: ensure DB and pre-warm FCC server if available
    log_debug_event("info", "Server startup initiated: initializing SQLite DB", category="lifecycle")
    task_store.init_db()
    reconciled = task_store.reconcile_interrupted_tasks()
    if reconciled:
        log_debug_event("info", f"Reconciled {reconciled} interrupted task(s) on startup", category="lifecycle")
    asyncio.create_task(ensure_fcc_server_ready())
    log_debug_event("info", "FCC server pre-warm scheduled", category="lifecycle")
    yield
    # Shutdown: terminate any active subprocesses cleanly
    log_debug_event("info", "Server shutdown initiated: terminating active process trees", category="lifecycle")
    for pid in list(task_pids.values()):
        if pid:
            try:
                await terminate_process_tree(pid)
                log_debug_event("info", f"Terminated active process tree PID {pid}", category="lifecycle")
            except Exception as exc:
                log_debug_event("error", f"Error terminating process tree PID {pid}: {exc}", category="lifecycle")


app = FastAPI(
    title="Antigravity Code Orchestrator Mission Control API",
    version="2.0.0",
    lifespan=lifespan,
)

# Restrict CORS to local origins for security
ALLOWED_CORS_ORIGINS = [
    "http://127.0.0.1:8765",
    "http://localhost:8765",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -------------------------------------------------------------------------
# Request / Response Models
# -------------------------------------------------------------------------
class SingleTaskPayload(BaseModel):
    tool: str = Field(..., description="'opencode' or 'free-claude-code'")
    prompt: str = Field(..., description="Task instructions or prompt")
    model: Optional[str] = None
    effort: Optional[str] = None
    thinking: Optional[bool] = None
    timeout: Optional[float] = 120.0
    cwd: Optional[str] = None
    files: Optional[List[str]] = None
    task_id: Optional[str] = None


class ConcurrentPayload(BaseModel):
    tasks: List[SingleTaskPayload]
    batch_id: Optional[str] = None


class SequentialPayload(BaseModel):
    tasks: List[SingleTaskPayload]
    chain_output: Optional[bool] = False
    batch_id: Optional[str] = None


class InternalEventPayload(BaseModel):
    event: str
    data: Dict[str, Any]


class ClientDebugLogPayload(BaseModel):
    level: str = Field("info", description="'info' | 'warn' | 'error'")
    message: str = Field(..., description="Client log message")
    context: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Arbitrary context metadata")


# -------------------------------------------------------------------------
# Background Worker Engine
# -------------------------------------------------------------------------
async def run_task_background(spec: TaskSpec, batch_id: Optional[str] = None):
    """Execute a task in background, streaming stdout/stderr to WebSocket and storing results."""
    task_id = spec.task_id or f"task_{uuid.uuid4().hex[:8]}"
    spec.task_id = task_id
    final_status = "error"
    exit_code = 1
    output = ""
    error = None
    duration = 0.0
    actual_model = spec.model

    try:
        cmd, env = build_command_for_task(spec)

        log_debug_event(
            "info",
            f"Task {task_id} initiated ({spec.tool})",
            category="task",
            task_id=task_id,
            context={"batch_id": batch_id, "tool": str(spec.tool), "model": spec.model, "prompt_preview": spec.prompt[:120]},
        )

        task_store.create_task(
            task_id=task_id,
            batch_id=batch_id,
            tool=str(spec.tool.value if isinstance(spec.tool, ToolType) else spec.tool),
            model=spec.model,
            effort=str(spec.effort.value if isinstance(spec.effort, EffortLevel) else spec.effort or ""),
            prompt=spec.prompt,
            command=cmd,
        )

        active_tasks[task_id] = {
            "task_id": task_id,
            "batch_id": batch_id,
            "tool": str(spec.tool.value if isinstance(spec.tool, ToolType) else spec.tool),
            "model": spec.model,
            "effort": str(spec.effort.value if isinstance(spec.effort, EffortLevel) else spec.effort or ""),
            "prompt": spec.prompt,
            "cwd": spec.cwd,
            "timeout": spec.timeout,
            "status": "running",
            "start_time": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }

        await broadcast_event("task_start", task_id, active_tasks[task_id], batch_id)
        await broadcast_event("status", task_id, "running", batch_id)

        def on_stdout(line: str):
            stripped = line.strip()
            if stripped:
                log_debug_event("info", f"[{task_id}] stdout: {stripped[:250]}", category="tool", task_id=task_id)
            asyncio.create_task(broadcast_event("stdout", task_id, line, batch_id))

        def on_stderr(line: str):
            stripped = line.strip()
            if stripped:
                log_debug_event("warn", f"[{task_id}] stderr: {stripped[:250]}", category="tool", task_id=task_id)
            asyncio.create_task(broadcast_event("stderr", task_id, line, batch_id))

        try:
            result = await execute_task(spec, on_stdout=on_stdout, on_stderr=on_stderr)
            final_status = result.status
            exit_code = result.exit_code
            output = result.output
            error = result.error
            duration = result.duration_seconds
            actual_model = result.model or spec.model
        except asyncio.CancelledError:
            final_status = "cancelled"
            exit_code = -1
            output = ""
            error = "Task cancelled by user"
            duration = 0.0
            log_debug_event("warn", f"Task {task_id} cancelled by user", category="task", task_id=task_id)
        except Exception as exc:
            final_status = "error"
            exit_code = 1
            output = ""
            error = str(exc)
            duration = 0.0
            log_debug_event("error", f"Task {task_id} execution exception: {exc}", category="exception", task_id=task_id)

        # Before saving complete_task, verify if task was already marked cancelled in DB
        db_rec = task_store.get_task(task_id)
        if db_rec and db_rec.get("status") == "cancelled":
            final_status = "cancelled"
            error = db_rec.get("error") or "Task cancelled by user"

        task_store.complete_task(
            task_id=task_id,
            status=final_status,
            exit_code=exit_code,
            output=output,
            error=error,
            duration_seconds=duration,
            model=actual_model,
        )

        log_debug_event(
            "info" if final_status == "success" else "error",
            f"Task {task_id} finished: status={final_status}, exit_code={exit_code}, duration={duration:.2f}s (model={actual_model})",
            category="task",
            task_id=task_id,
            context={"error": error, "output_preview": output[:150] if output else ""},
        )

        await broadcast_event("status", task_id, final_status, batch_id)
        await broadcast_event(
            "completed",
            task_id,
            {
                "exit_code": exit_code,
                "duration_seconds": duration,
                "status": final_status,
                "model": actual_model,
                "output_summary": output[:200] if output else "",
            },
            batch_id,
        )
        return result if "result" in locals() else None

    finally:
        running_asyncio_tasks.pop(task_id, None)
        active_tasks.pop(task_id, None)
        active_processes.pop(task_id, None)
        task_pids.pop(task_id, None)


# -------------------------------------------------------------------------
# REST Endpoints
# -------------------------------------------------------------------------
@app.get("/api/health")
async def health_check():
    """Ultra-fast, zero-overhead health check endpoint for ui_bridge."""
    return {"status": "ok", "timestamp": time.time()}


@app.get("/api/status")
async def get_status():
    """Return health and discovery details of OpenCode, FCC, and model configurations."""
    raw_status = get_orchestration_status()
    return {
        "fcc_server_healthy": raw_status.get("fcc_server_healthy", False),
        "tools": raw_status.get("tools", {}),
        "supported_models": {
            "opencode": OPENCODE_MODELS,
            "free-claude-code": FCC_MODELS,
        },
        "default_models": {
            "opencode": DEFAULT_OPENCODE_MODEL,
            "free-claude-code": DEFAULT_FCC_MODEL,
        },
        "supported_efforts": ["none", "low", "medium", "high", "max"],
    }


@app.get("/api/ws/clients-count")
async def get_clients_count():
    """Return number of actively connected WebSocket clients."""
    return {"count": len(ws_manager.active_connections)}


@app.post("/api/internal/event")
async def receive_internal_event(payload: InternalEventPayload):
    """Receive cross-process events from engine.py (CLI / MCP invocation) and broadcast to UI."""
    ev = payload.event
    data = payload.data
    task_id = data.get("task_id", f"task_{uuid.uuid4().hex[:8]}")
    batch_id = data.get("batch_id")

    if ev == "task_start":
        pid = data.get("pid")
        if pid:
            task_pids[task_id] = pid

        existing_rec = task_store.get_task(task_id)
        if existing_rec and existing_rec.get("status") in ("success", "error", "cancelled", "timeout", "interrupted"):
            return {"status": "ignored", "reason": "Task already in terminal state"}

        eff_batch_id = batch_id or (existing_rec.get("batch_id") if existing_rec else None)
        try:
            task_store.create_task(
                task_id=task_id,
                batch_id=eff_batch_id,
                tool=data.get("tool", "opencode"),
                model=data.get("model"),
                effort=data.get("effort"),
                prompt=data.get("prompt", ""),
                pid=pid,
            )
        except Exception:
            pass
        active_tasks[task_id] = {
            "task_id": task_id,
            "batch_id": eff_batch_id,
            "tool": data.get("tool", "opencode"),
            "model": data.get("model"),
            "effort": data.get("effort"),
            "prompt": data.get("prompt"),
            "cwd": data.get("cwd"),
            "timeout": data.get("timeout"),
            "status": "running",
            "start_time": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        log_debug_event("info", f"Internal event task_start: {task_id} (PID {pid or 'N/A'})", category="internal", task_id=task_id)
        await broadcast_event("task_start", task_id, active_tasks[task_id], eff_batch_id)
        await broadcast_event("status", task_id, "running", eff_batch_id)

    elif ev == "model_state":
        await broadcast_event("model_state", task_id, data, batch_id)

    elif ev == "model_fallback":
        to_model = data.get("to_model")
        if to_model:
            task_store.update_task_model(task_id, to_model)
            if task_id in active_tasks:
                active_tasks[task_id]["model"] = to_model
        log_debug_event("warn", f"Task {task_id} fallback: {data.get('from_model')} -> {to_model}", category="task", task_id=task_id)
        await broadcast_event("model_fallback", task_id, data, batch_id)

    elif ev in ("stdout", "stderr"):
        line = data.get("line", "")
        if line.strip():
            log_debug_event("info" if ev == "stdout" else "warn", f"[{task_id}] {ev}: {line.strip()[:200]}", category="tool", task_id=task_id)
        await broadcast_event(ev, task_id, line, batch_id)

    elif ev == "completed":
        active_tasks.pop(task_id, None)
        task_pids.pop(task_id, None)
        status_val = data.get("status", "success")
        actual_model = data.get("model")
        if actual_model:
            try:
                task_store.update_task_model(task_id, actual_model)
            except Exception:
                pass
        log_debug_event(
            "info" if status_val == "success" else "error",
            f"Internal event completed: task {task_id} status={status_val}",
            category="internal",
            task_id=task_id,
            context=data,
        )
        await broadcast_event("status", task_id, status_val, batch_id)
        await broadcast_event("completed", task_id, data, batch_id)

    return {"status": "ok"}


@app.post("/api/dispatch", status_code=202)
async def dispatch_task(payload: SingleTaskPayload):
    """Dispatch a single task asynchronously."""
    if not payload.prompt or not payload.prompt.strip():
        raise HTTPException(status_code=422, detail="Task prompt cannot be empty")

    task_id = payload.task_id or f"task_{uuid.uuid4().hex[:8]}"
    spec = TaskSpec(
        tool=payload.tool,
        prompt=payload.prompt,
        task_id=task_id,
        model=payload.model,
        effort=payload.effort,
        thinking=payload.thinking,
        timeout=payload.timeout or 120.0,
        cwd=payload.cwd,
        files=payload.files,
    )

    log_debug_event("info", f"Dispatched single task {task_id} ({payload.tool})", category="dispatch", task_id=task_id)
    t = asyncio.create_task(run_task_background(spec))
    running_asyncio_tasks[task_id] = t
    return {
        "task_id": task_id,
        "batch_id": None,
        "status": "pending",
        "message": "Task queued and started",
    }


@app.post("/api/concurrent", status_code=202)
async def dispatch_concurrent_tasks(payload: ConcurrentPayload):
    """Dispatch multiple tasks concurrently after upfront validation."""
    if not payload.tasks:
        raise HTTPException(status_code=422, detail="Tasks list cannot be empty")

    for i, item in enumerate(payload.tasks):
        if not item.prompt or not item.prompt.strip():
            raise HTTPException(status_code=422, detail=f"Task at index {i} has empty prompt")
        normalized_tool = item.tool.strip().lower().replace("_", "-")
        if not any(normalized_tool.startswith(t) for t in ("opencode", "free-claude-code", "fcc", "claude")):
            raise HTTPException(status_code=422, detail=f"Task at index {i} has unsupported tool '{item.tool}'")

    batch_id = payload.batch_id or f"batch_{uuid.uuid4().hex[:8]}"
    task_ids: List[str] = []

    for item in payload.tasks:
        t_id = item.task_id or f"task_{uuid.uuid4().hex[:8]}"
        task_ids.append(t_id)
        spec = TaskSpec(
            tool=item.tool,
            prompt=item.prompt,
            task_id=t_id,
            model=item.model,
            effort=item.effort,
            thinking=item.thinking,
            timeout=item.timeout or 120.0,
            cwd=item.cwd,
            files=item.files,
        )
        t = asyncio.create_task(run_task_background(spec, batch_id=batch_id))
        running_asyncio_tasks[t_id] = t

    log_debug_event("info", f"Dispatched concurrent batch {batch_id} ({len(task_ids)} tasks)", category="dispatch", context={"task_ids": task_ids})
    return {
        "batch_id": batch_id,
        "task_ids": task_ids,
        "status": "pending",
        "count": len(task_ids),
    }


@app.post("/api/sequential", status_code=202)
async def dispatch_sequential_tasks(payload: SequentialPayload):
    """Dispatch tasks sequentially in background pipeline after upfront validation."""
    if not payload.tasks:
        raise HTTPException(status_code=422, detail="Tasks list cannot be empty")

    for i, item in enumerate(payload.tasks):
        if not item.prompt or not item.prompt.strip():
            raise HTTPException(status_code=422, detail=f"Task at index {i} has empty prompt")
        normalized_tool = item.tool.strip().lower().replace("_", "-")
        if not any(normalized_tool.startswith(t) for t in ("opencode", "free-claude-code", "fcc", "claude")):
            raise HTTPException(status_code=422, detail=f"Task at index {i} has unsupported tool '{item.tool}'")

    batch_id = payload.batch_id or f"batch_{uuid.uuid4().hex[:8]}"
    task_ids: List[str] = []
    specs: List[TaskSpec] = []

    for item in payload.tasks:
        t_id = item.task_id or f"task_{uuid.uuid4().hex[:8]}"
        task_ids.append(t_id)
        specs.append(
            TaskSpec(
                tool=item.tool,
                prompt=item.prompt,
                task_id=t_id,
                model=item.model,
                effort=item.effort,
                thinking=item.thinking,
                timeout=item.timeout or 120.0,
                cwd=item.cwd,
                files=item.files,
            )
        )

    async def _run_sequential_pipeline():
        previous_output = ""
        for spec in specs:
            if payload.chain_output and previous_output:
                replaced = False
                for placeholder in ("{previous_output}", "{last_output}", "{PREVIOUS_OUTPUT}", "{LAST_OUTPUT}"):
                    if placeholder in spec.prompt:
                        spec.prompt = spec.prompt.replace(placeholder, previous_output)
                        replaced = True
                if not replaced:
                    spec.prompt = f"{spec.prompt}\n\n[Context from previous step]:\n{previous_output}"
            res = await run_task_background(spec, batch_id=batch_id)
            if res and res.output:
                previous_output = res.output

    pipeline_task = asyncio.create_task(_run_sequential_pipeline())
    running_asyncio_tasks[batch_id] = pipeline_task
    log_debug_event("info", f"Dispatched sequential batch {batch_id} ({len(task_ids)} tasks)", category="dispatch", context={"task_ids": task_ids})

    return {
        "batch_id": batch_id,
        "task_ids": task_ids,
        "status": "pending",
        "count": len(task_ids),
    }


@app.post("/api/tasks/{task_id}/cancel")
async def cancel_task(task_id: str):
    """Cancel and terminate a running task's process tree across processes."""
    # 1. Verify existence in SQLite DB
    task_rec = task_store.get_task(task_id)
    if not task_rec:
        raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found")

    if task_rec.get("status") in ("success", "error", "cancelled", "timeout", "interrupted"):
        raise HTTPException(
            status_code=409,
            detail=f"Task '{task_id}' is already in terminal state '{task_rec.get('status')}'"
        )

    # 2. Cancel in-memory asyncio.Task if active
    async_task = running_asyncio_tasks.get(task_id)
    if async_task and not async_task.done():
        async_task.cancel()

    # 3. Check in-process active process
    proc = active_processes.get(task_id)
    if proc and proc.pid:
        await terminate_process_tree(proc.pid)

    # 4. Check tracked PID mapping or SQLite PID
    pid = task_pids.get(task_id) or task_rec.get("pid")
    if pid:
        await terminate_process_tree(pid)

    task_store.complete_task(
        task_id=task_id,
        status="cancelled",
        exit_code=-1,
        error="Task cancelled by user via API/UI Kill Switch",
    )
    active_tasks.pop(task_id, None)
    active_processes.pop(task_id, None)
    task_pids.pop(task_id, None)
    running_asyncio_tasks.pop(task_id, None)

    log_debug_event("warn", f"Task {task_id} cancelled via Kill Switch (PID {pid or 'N/A'})", category="task", task_id=task_id)
    await broadcast_event("status", task_id, "cancelled")

    return {
        "task_id": task_id,
        "status": "cancelled",
        "message": f"Process tree (PID {pid or 'N/A'}) terminated cleanly",
    }


@app.get("/api/stats")
async def get_stats():
    """Retrieve aggregated task history metrics."""
    return task_store.get_stats()


@app.get("/api/history")
async def get_history(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    tool: Optional[str] = None,
    status: Optional[str] = None,
    batch_id: Optional[str] = None,
):
    """Query paginated and filtered execution history."""
    return task_store.get_history(
        limit=limit,
        offset=offset,
        tool=tool,
        status=status,
        batch_id=batch_id,
    )


@app.get("/api/history/{task_id}")
async def get_task_detail(task_id: str):
    """Retrieve full record of a specific task."""
    record = task_store.get_task(task_id)
    if not record:
        raise HTTPException(status_code=404, detail="Task not found")
    return record


# -------------------------------------------------------------------------
# WebSocket Stream
# -------------------------------------------------------------------------
@app.websocket("/ws/stream")
async def websocket_stream(websocket: WebSocket):
    """Real-time log streaming and status broadcasting."""
    await ws_manager.connect(websocket)
    try:
        # Rule 2: Immediately send init_sync with all currently running tasks
        await websocket.send_json(
            {
                "event": "init_sync",
                "running_tasks": list(active_tasks.values()),
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            }
        )

        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception as exc:
        log_debug_event("error", f"WebSocket streaming exception: {exc}", category="websocket")
        await ws_manager.disconnect(websocket)


# -------------------------------------------------------------------------
# Bug Reporting and Debug Logging Subsystem Routes
# -------------------------------------------------------------------------
@app.get("/api/debug/diagnostic")
async def get_debug_diagnostic():
    """Returns full diagnostic snapshot including system info, SQLite stats, tool health status, active tasks count, connected WS clients count, and the last 100 log entries."""
    now = datetime.datetime.now(datetime.timezone.utc)
    uptime_seconds = round((now - SERVER_START_TIME).total_seconds(), 2)

    # 1. System info (OS, Python version, platform, working dir)
    system_info = {
        "os": os.name,
        "platform": platform.platform(),
        "system": platform.system(),
        "release": platform.release(),
        "architecture": platform.machine(),
        "python_version": sys.version,
        "python_executable": sys.executable,
        "working_dir": os.getcwd(),
        "workspace_root": WORKSPACE_ROOT,
        "server_pid": os.getpid(),
        "server_start_time": SERVER_START_TIME.isoformat(),
        "uptime_seconds": uptime_seconds,
    }

    # 2. SQLite stats
    db_path = task_store.DEFAULT_DB_PATH
    db_exists = os.path.isfile(db_path)
    db_size = os.path.getsize(db_path) if db_exists else 0
    try:
        store_stats = task_store.get_stats()
    except Exception as exc:
        store_stats = {"error": str(exc)}

    sqlite_stats = {
        "db_path": db_path,
        "file_exists": db_exists,
        "file_size_bytes": db_size,
        "total_tasks": store_stats.get("total_tasks", 0),
        "status_counts": store_stats.get("status_counts", {}),
        "tool_counts": store_stats.get("tool_counts", {}),
        "model_counts": store_stats.get("model_counts", {}),
        "avg_duration_seconds": store_stats.get("avg_duration_seconds", 0.0),
    }

    # 3. Tool health status (OpenCode, FCC, proxy)
    raw_status = get_orchestration_status()
    fcc_healthy = raw_status.get("fcc_server_healthy", False)
    tools = raw_status.get("tools", {})
    tool_health = {
        "opencode": tools.get("opencode", {}),
        "free_claude_code": tools.get("free_claude_code", {}),
        "proxy": {
            "healthy": fcc_healthy,
            "port": 8082,
            "url": "http://127.0.0.1:8082/health",
        },
        "fcc_server_healthy": fcc_healthy,
    }

    # 4. Active tasks count & Connected WS clients count
    active_count = len(active_tasks)
    ws_clients_count = len(ws_manager.active_connections)

    # 5. Last 100 log entries from the in-memory ring buffer
    logs_slice = list(debug_ring_buffer)[-100:]

    return {
        "timestamp": now.isoformat(),
        "status": "healthy",
        "system_info": system_info,
        "sqlite_stats": sqlite_stats,
        "tool_health": tool_health,
        "active_tasks_count": active_count,
        "active_tasks": list(active_tasks.values()),
        "connected_ws_clients_count": ws_clients_count,
        "total_logged_entries": len(debug_ring_buffer),
        "logs": logs_slice,
    }


@app.post("/api/debug/log")
async def post_client_debug_log(payload: ClientDebugLogPayload):
    """Accepts client-side log reports (from frontend React app) with { level: "info"|"warn"|"error", message: str, context: dict } and appends to the log buffer and file."""
    entry = log_debug_event(
        level=payload.level,
        message=payload.message,
        category="client",
        context=payload.context,
        write_to_file=True,
    )
    return {"status": "ok", "entry": entry}


@app.get("/api/debug/logs")
async def get_debug_logs(
    limit: int = Query(100, ge=1, le=1000),
    level: Optional[str] = None,
    category: Optional[str] = None,
):
    """Retrieve filtered logs from the in-memory ring buffer."""
    entries = list(debug_ring_buffer)
    if level:
        entries = [e for e in entries if e.get("level") == level.lower()]
    if category:
        entries = [e for e in entries if e.get("category") == category.lower()]
    return {
        "total": len(entries),
        "limit": limit,
        "logs": entries[-limit:],
    }


@app.get("/api/debug/export")
async def export_debug_bundle():
    """Exports the complete diagnostic bundle as JSON file download (Content-Disposition: attachment; filename="orchestrator-debug-<timestamp>.json")."""
    now = datetime.datetime.now(datetime.timezone.utc)
    timestamp_slug = now.strftime("%Y%m%d_%H%M%S")
    filename = f"orchestrator-debug-{timestamp_slug}.json"

    file_logs = ""
    if os.path.isfile(SERVER_DEBUG_LOG_PATH):
        try:
            with open(SERVER_DEBUG_LOG_PATH, "r", encoding="utf-8", errors="replace") as f:
                file_logs = f.read()
        except Exception as exc:
            file_logs = f"Error reading log file: {exc}"

    uptime_seconds = round((now - SERVER_START_TIME).total_seconds(), 2)
    db_path = task_store.DEFAULT_DB_PATH
    db_exists = os.path.isfile(db_path)
    db_size = os.path.getsize(db_path) if db_exists else 0
    try:
        store_stats = task_store.get_stats()
    except Exception as exc:
        store_stats = {"error": str(exc)}

    raw_status = get_orchestration_status()
    fcc_healthy = raw_status.get("fcc_server_healthy", False)
    tools = raw_status.get("tools", {})

    bundle = {
        "export_metadata": {
            "version": "2.0.0",
            "exported_at": now.isoformat(),
            "filename": filename,
        },
        "system_info": {
            "os": os.name,
            "platform": platform.platform(),
            "system": platform.system(),
            "release": platform.release(),
            "architecture": platform.machine(),
            "python_version": sys.version,
            "python_executable": sys.executable,
            "working_dir": os.getcwd(),
            "workspace_root": WORKSPACE_ROOT,
            "server_pid": os.getpid(),
            "server_start_time": SERVER_START_TIME.isoformat(),
            "uptime_seconds": uptime_seconds,
        },
        "sqlite_stats": {
            "db_path": db_path,
            "file_exists": db_exists,
            "file_size_bytes": db_size,
            "total_tasks": store_stats.get("total_tasks", 0),
            "status_counts": store_stats.get("status_counts", {}),
            "tool_counts": store_stats.get("tool_counts", {}),
            "model_counts": store_stats.get("model_counts", {}),
            "avg_duration_seconds": store_stats.get("avg_duration_seconds", 0.0),
        },
        "tool_health": {
            "raw_status": raw_status,
            "opencode": tools.get("opencode", {}),
            "free_claude_code": tools.get("free_claude_code", {}),
            "fcc_server_healthy": fcc_healthy,
            "proxy_healthy": fcc_healthy,
            "proxy_port": 8082,
            "proxy_url": "http://127.0.0.1:8082/health",
        },
        "orchestrator_state": {
            "active_tasks_count": len(active_tasks),
            "active_tasks": list(active_tasks.values()),
            "connected_ws_clients_count": len(ws_manager.active_connections),
            "task_pids": task_pids,
        },
        "ring_buffer_logs": list(debug_ring_buffer),
        "server_debug_log_file": file_logs,
    }

    content_str = json.dumps(bundle, indent=2, ensure_ascii=False)
    return Response(
        content=content_str,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Type": "application/json; charset=utf-8",
        },
    )


# -------------------------------------------------------------------------
# Rule 1: Static Files Mount (MUST be placed at the very end of api_server.py)
# -------------------------------------------------------------------------
class NoCacheStaticFiles(StaticFiles):
    """Custom StaticFiles handler ensuring no-cache on HTML and CORS headers for assets."""

    async def get_response(self, path: str, scope: Any) -> Response:
        response = await super().get_response(path, scope)
        response.headers["Access-Control-Allow-Origin"] = "*"
        if path == "." or path == "" or path.endswith(".html"):
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        return response


dist_path = os.path.join(WORKSPACE_ROOT, "dashboard", "dist")
if os.path.isdir(dist_path):
    app.mount("/", NoCacheStaticFiles(directory=dist_path, html=True), name="static")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("orchestrator.api_server:app", host="127.0.0.1", port=8765, reload=False)
