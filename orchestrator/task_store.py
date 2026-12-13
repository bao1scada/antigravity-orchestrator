"""SQLite Task Store for Antigravity Code Orchestrator.

Provides persistent, thread-safe tracking of task execution history,
batch grouping (concurrent/sequential), real-time status transitions,
process tree PID tracking for cross-process kill, and execution metrics using SQLite WAL mode.
"""

from __future__ import annotations

import datetime
import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Any, Dict, List, Optional, Union

DEFAULT_DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "task_history.db")
_lock = threading.Lock()


def get_db_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    """Create a SQLite connection configured for concurrent WAL operation."""
    path = db_path or DEFAULT_DB_PATH
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


def init_db(db_path: Optional[str] = None) -> None:
    """Initialize SQLite database tables, indices, and migrations if they do not exist."""
    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS tasks (
                        id TEXT PRIMARY KEY,
                        batch_id TEXT,
                        tool TEXT NOT NULL,
                        model TEXT,
                        effort TEXT,
                        prompt TEXT NOT NULL,
                        command TEXT,
                        status TEXT NOT NULL,
                        exit_code INTEGER,
                        output TEXT,
                        error TEXT,
                        duration_seconds REAL,
                        created_at TEXT NOT NULL,
                        completed_at TEXT,
                        pid INTEGER
                    );
                    """
                )
                conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_batch_id ON tasks(batch_id);")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at);")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_tool ON tasks(tool);")

                # Check and add 'pid' column if upgrading from older schema
                cursor = conn.execute("PRAGMA table_info(tasks);")
                columns = [row["name"] for row in cursor.fetchall()]
                if "pid" not in columns:
                    conn.execute("ALTER TABLE tasks ADD COLUMN pid INTEGER;")
        finally:
            conn.close()


def create_task(
    task_id: str,
    batch_id: Optional[str] = None,
    tool: str = "opencode",
    model: Optional[str] = None,
    effort: Optional[str] = None,
    prompt: str = "",
    command: Optional[Union[List[str], str]] = None,
    pid: Optional[int] = None,
    db_path: Optional[str] = None,
) -> None:
    """Record a newly initiated task with 'running' status, process PID, and current timestamp.
    
    Preserves batch_id and command if already set, and prevents resurrecting terminal tasks.
    """
    init_db(db_path)
    created_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    cmd_str = json.dumps(command, ensure_ascii=False) if isinstance(command, (list, dict)) else (command or "")

    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO tasks (
                        id, batch_id, tool, model, effort, prompt, command, status, created_at, pid,
                        output, error, exit_code, duration_seconds, completed_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, NULL, NULL, NULL, NULL, NULL)
                    ON CONFLICT(id) DO UPDATE SET
                        batch_id=COALESCE(excluded.batch_id, tasks.batch_id),
                        tool=excluded.tool,
                        model=COALESCE(excluded.model, tasks.model),
                        effort=COALESCE(excluded.effort, tasks.effort),
                        prompt=CASE WHEN excluded.prompt != '' THEN excluded.prompt ELSE tasks.prompt END,
                        command=CASE WHEN excluded.command != '' THEN excluded.command ELSE tasks.command END,
                        status=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.status ELSE 'running' END,
                        created_at=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.created_at ELSE excluded.created_at END,
                        pid=COALESCE(excluded.pid, tasks.pid),
                        output=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.output ELSE NULL END,
                        error=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.error ELSE NULL END,
                        exit_code=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.exit_code ELSE NULL END,
                        duration_seconds=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.duration_seconds ELSE NULL END,
                        completed_at=CASE WHEN tasks.status IN ('success', 'error', 'cancelled', 'timeout', 'interrupted') THEN tasks.completed_at ELSE NULL END;
                    """,
                    (task_id, batch_id, tool, model, effort, prompt, cmd_str, created_at, pid),
                )
        finally:
            conn.close()


def reconcile_interrupted_tasks(db_path: Optional[str] = None) -> int:
    """Reconcile dangling running tasks on server startup, marking them interrupted."""
    init_db(db_path)
    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                cur = conn.execute(
                    """
                    UPDATE tasks
                    SET status = 'interrupted',
                        error = 'Server restarted while task was running'
                    WHERE status = 'running';
                    """
                )
                return cur.rowcount
        finally:
            conn.close()


def update_task_pid(task_id: str, pid: int, db_path: Optional[str] = None) -> None:
    """Update process PID for a running task."""
    init_db(db_path)
    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                conn.execute("UPDATE tasks SET pid = ? WHERE id = ?;", (pid, task_id))
        finally:
            conn.close()


def update_task_model(task_id: str, model: str, db_path: Optional[str] = None) -> None:
    """Update actual executed model for a task (e.g. after auto-fallback)."""
    init_db(db_path)
    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                conn.execute("UPDATE tasks SET model = ? WHERE id = ?;", (model, task_id))
        finally:
            conn.close()


def complete_task(
    task_id: str,
    status: str = "success",
    exit_code: Optional[int] = 0,
    output: Optional[str] = "",
    error: Optional[str] = None,
    duration_seconds: Optional[float] = 0.0,
    model: Optional[str] = None,
    command: Optional[Union[List[str], str]] = None,
    db_path: Optional[str] = None,
) -> None:
    """Update a task record upon completion, failure, timeout, or cancellation."""
    init_db(db_path)
    completed_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    cmd_str = json.dumps(command, ensure_ascii=False) if isinstance(command, (list, dict)) else (command or None)

    with _lock:
        conn = get_db_connection(db_path)
        try:
            with conn:
                if command is not None:
                    conn.execute(
                        """
                        UPDATE tasks
                        SET status = ?,
                            exit_code = ?,
                            output = ?,
                            error = ?,
                            duration_seconds = ?,
                            completed_at = ?,
                            model = COALESCE(?, model),
                            command = ?
                        WHERE id = ?;
                        """,
                        (status, exit_code, output, error, duration_seconds, completed_at, model, cmd_str, task_id),
                    )
                elif model:
                    conn.execute(
                        """
                        UPDATE tasks
                        SET status = ?,
                            exit_code = ?,
                            output = ?,
                            error = ?,
                            duration_seconds = ?,
                            completed_at = ?,
                            model = ?
                        WHERE id = ?;
                        """,
                        (status, exit_code, output or "", error, duration_seconds or 0.0, completed_at, model, task_id),
                    )
                else:
                    conn.execute(
                        """
                        UPDATE tasks
                        SET status = ?,
                            exit_code = ?,
                            output = ?,
                            error = ?,
                            duration_seconds = ?,
                            completed_at = ?
                        WHERE id = ?;
                        """,
                        (status, exit_code, output or "", error, duration_seconds or 0.0, completed_at, task_id),
                    )
        finally:
            conn.close()


def get_task(task_id: str, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Retrieve details of a single task by ID."""
    init_db(db_path)
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("SELECT * FROM tasks WHERE id = ?;", (task_id,))
        row = cur.fetchone()
        if not row:
            return None
        res = dict(row)
        res["task_id"] = res.get("id")
        if res.get("command"):
            try:
                res["command"] = json.loads(res["command"])
            except Exception:
                pass
        return res
    finally:
        conn.close()


def get_history(
    limit: int = 50,
    offset: int = 0,
    tool: Optional[str] = None,
    status: Optional[str] = None,
    batch_id: Optional[str] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Retrieve paginated and filtered task history."""
    init_db(db_path)
    conn = get_db_connection(db_path)
    try:
        where_clauses: List[str] = []
        params: List[Any] = []

        if tool:
            where_clauses.append("tool = ?")
            params.append(tool)
        if status:
            where_clauses.append("status = ?")
            params.append(status)
        if batch_id:
            where_clauses.append("batch_id = ?")
            params.append(batch_id)

        where_sql = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

        # Count total
        count_cur = conn.execute(f"SELECT COUNT(*) as total FROM tasks {where_sql};", params)
        total = count_cur.fetchone()["total"]

        # Fetch items
        query_sql = f"""
            SELECT * FROM tasks
            {where_sql}
            ORDER BY created_at DESC
            LIMIT ? OFFSET ?;
        """
        query_params = list(params) + [limit, offset]
        rows = conn.execute(query_sql, query_params).fetchall()

        items: List[Dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["task_id"] = item.get("id")
            if item.get("command"):
                try:
                    item["command"] = json.loads(item["command"])
                except Exception:
                    pass
            items.append(item)

        return {"total": total, "items": items}
    finally:
        conn.close()


def get_stats(db_path: Optional[str] = None) -> Dict[str, Any]:
    """Calculate aggregated metrics and distributions across all tasks."""
    init_db(db_path)
    conn = get_db_connection(db_path)
    try:
        summary_row = conn.execute(
            """
            SELECT 
                COUNT(*) as total_tasks,
                AVG(CASE WHEN duration_seconds > 0 THEN duration_seconds ELSE NULL END) as avg_duration
            FROM tasks;
            """
        ).fetchone()

        total_tasks = summary_row["total_tasks"] or 0
        avg_duration = round(float(summary_row["avg_duration"] or 0.0), 2)

        status_counts = {"success": 0, "error": 0, "timeout": 0, "cancelled": 0, "running": 0}
        for row in conn.execute("SELECT status, COUNT(*) as c FROM tasks GROUP BY status;"):
            s = row["status"]
            if s in status_counts:
                status_counts[s] = row["c"]
            else:
                status_counts[s] = row["c"]

        tool_counts = {"opencode": 0, "free-claude-code": 0}
        for row in conn.execute("SELECT tool, COUNT(*) as c FROM tasks GROUP BY tool;"):
            t = row["tool"]
            tool_counts[t] = row["c"]

        model_counts: Dict[str, int] = {}
        for row in conn.execute("SELECT model, COUNT(*) as c FROM tasks WHERE model IS NOT NULL GROUP BY model;"):
            m = row["model"]
            if m:
                model_counts[m] = row["c"]

        return {
            "total_tasks": total_tasks,
            "status_counts": status_counts,
            "tool_counts": tool_counts,
            "model_counts": model_counts,
            "avg_duration_seconds": avg_duration,
        }
    finally:
        conn.close()


# Auto-initialize DB and migrations on import
init_db()
