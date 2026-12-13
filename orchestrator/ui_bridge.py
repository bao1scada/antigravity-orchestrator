"""UI Bridge & Auto-Launch Daemon for Antigravity Code Orchestrator.

Ensures the Mission Control UI server is running in the background and
automatically opens the default web browser when no client sessions are active.
Transmits telemetry and live streaming events across processes to the FastAPI daemon.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
from typing import Any, Dict, Optional
import urllib.error
import urllib.request
import webbrowser

HOST = "127.0.0.1"
PORT = 8765
SERVER_URL = f"http://{HOST}:{PORT}"


def is_ui_server_running(host: str = HOST, port: int = PORT, timeout: float = 2.0) -> bool:
    """Check if the FastAPI Mission Control server is actively listening."""
    url = f"http://{host}:{port}/api/health"
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


def get_connected_clients_count(host: str = HOST, port: int = PORT, timeout: float = 0.5) -> int:
    """Retrieve the number of active browser WebSocket clients connected to the server."""
    url = f"http://{host}:{port}/api/ws/clients-count"
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                return int(data.get("count", 0))
    except Exception:
        pass
    return 0


def start_ui_server_detached(host: str = HOST, port: int = PORT) -> bool:
    """Launch the FastAPI server as a completely detached background daemon."""
    python_exe = sys.executable or "python"
    if not os.path.isabs(python_exe) or "WindowsApps" in python_exe or not os.path.exists(python_exe):
        miniconda_py = r"C:\Users\baom8\miniconda3\python.exe"
        if os.path.exists(miniconda_py):
            python_exe = miniconda_py

    workspace_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    cmd = [
        python_exe,
        "-m",
        "uvicorn",
        "orchestrator.api_server:app",
        "--host",
        host,
        "--port",
        str(port),
    ]

    creationflags = 0
    startupinfo = None
    if sys.platform == "win32":
        # DETACHED_PROCESS (0x00000008) | CREATE_NEW_PROCESS_GROUP (0x00000200) | CREATE_NO_WINDOW (0x08000000)
        creationflags = 0x08000000 | 0x00000200 | 0x00000008
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startupinfo.wShowWindow = 0  # SW_HIDE

    try:
        subprocess.Popen(
            cmd,
            cwd=workspace_dir,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
            startupinfo=startupinfo,
        )
        return True
    except Exception as exc:
        print(f"[ui_bridge] Failed to spawn UI server: {exc}", file=sys.stderr)
        return False


def open_browser_if_needed(host: str = HOST, port: int = PORT) -> None:
    """Open default browser to Mission Control UI only if no tab is currently connected."""
    client_count = get_connected_clients_count(host=host, port=port)
    if client_count == 0:
        url = f"http://{host}:{port}"
        try:
            webbrowser.open(url)
        except Exception:
            pass


def ensure_ui_running(auto_open_browser: bool = True, timeout: float = 4.0) -> bool:
    """Ensure the Mission Control daemon is running; spawn and open browser if necessary.
    
    Respects ORCHESTRATOR_NO_UI=1 and ORCHESTRATOR_AUTO_OPEN_BROWSER=0 environment variables.
    """
    if os.environ.get("ORCHESTRATOR_NO_UI", "").lower() in ("1", "true", "yes"):
        return False

    should_open_browser = auto_open_browser and (
        os.environ.get("ORCHESTRATOR_AUTO_OPEN_BROWSER", "1").lower() not in ("0", "false", "no")
    )

    if not is_ui_server_running():
        start_ui_server_detached()
        # Poll until server is ready
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if is_ui_server_running():
                break
            time.sleep(0.3)

    ready = is_ui_server_running()
    if ready and should_open_browser:
        # Give a moment for potential re-connections before checking count
        time.sleep(0.4)
        open_browser_if_needed()

    return ready


def post_telemetry_event(event_type: str, data: Dict[str, Any]) -> None:
    """Send telemetry event to the local FastAPI server in background thread (fire-and-forget)."""
    def _worker():
        if not is_ui_server_running(timeout=0.2):
            return
        url = f"{SERVER_URL}/api/internal/event"
        payload = json.dumps({"event": event_type, "data": data}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=1.0):
                pass
        except Exception:
            pass

    threading.Thread(target=_worker, daemon=True).start()
