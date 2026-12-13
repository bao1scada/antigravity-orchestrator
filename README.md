# Antigravity Code Orchestrator & Mission Control Dashboard

A multi-agent orchestration suite for dispatching, monitoring, and coordinating AI coding tasks across **OpenCode** and **Free Claude Code (FCC)** via a FastAPI + WebSocket backend, an MCP stdio server, a CLI, and a real-time React Mission Control Dashboard.

---

## Key Features

- **Unified Orchestration Engine (`orchestrator/engine.py`)**: Dispatches tasks concurrently or sequentially to OpenCode and Free Claude Code (`opencode`, `free-claude-code`, `fcc-claude`, `fcc-opencode`) with independent model selection and reasoning effort levels (`none`, `low`, `medium`, `high`, `max`).
- **Mission Control Dashboard (`dashboard/`)**: React 19 + Vite + Tailwind CSS + Recharts web UI hosted at `http://localhost:8765` with live WebSocket log streaming (`ws://localhost:8765/ws/stream`), split-view multi-terminal panels, visual pipeline graphs, analytics, and persistent execution history.
- **MCP Server (`orchestrator/mcp_server.py`)**: Standard JSON-RPC 2.0 stdio Model Context Protocol server exposing `orchestrate_dispatch`, `orchestrate_concurrent`, `orchestrate_sequential`, and `orchestrate_status`.
- **CLI Runner (`orchestrator/cli.py`)**: Command-line interface for single dispatch, concurrent/sequential batches, JSON task lists, and status checks.
- **SQLite Task Persistence (`orchestrator/task_store.py`)**: Stores task runs, prompts, durations, and outputs locally.
- **Windows Console Suppression**: Uses `WIN32_NO_WINDOW` (`0x08000000`) flags and hidden `STARTUPINFO` to prevent console window flashing when polling background CLIs on Windows.

---

## Project Structure

```text
antigravity-orchestrator/
├── orchestrator/
│   ├── __init__.py
│   ├── api_server.py       # FastAPI REST + WebSocket server & static dashboard host (:8765)
│   ├── cli.py              # Command-line dispatcher
│   ├── engine.py           # Core concurrent/sequential execution engine
│   ├── mcp_server.py       # JSON-RPC 2.0 stdio MCP server
│   ├── task_store.py       # SQLite task history persistence
│   └── ui_bridge.py        # Cross-process telemetry bridge
├── dashboard/
│   ├── index.html
│   ├── package.json        # React 19, Vite, Tailwind CSS, Lucide icons, Recharts
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       ├── index.css
│       ├── components/     # DashboardView, DispatchView, VisualPipelineGraph, MultiTerminalSplitView, etc.
│       └── utils/ansi.jsx
├── run_dashboard.bat       # Windows batch launcher for Mission Control (:8765)
├── run_dashboard.ps1       # PowerShell launcher for Mission Control (:8765)
├── run_orchestrator.bat    # Windows batch wrapper for orchestrator CLI
└── run_orchestrator.ps1    # PowerShell wrapper for orchestrator CLI
```

---

## Prerequisites

- **Python 3.10+** with `fastapi`, `uvicorn`, `pydantic` installed
- **Node.js 18+** & **npm** (for building or developing the React dashboard)
- **OpenCode CLI** and/or **Free Claude Code** installed and accessible on your `PATH`

---

## Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/<your-username>/antigravity-orchestrator.git
   cd antigravity-orchestrator
   ```

2. **Install Python backend dependencies**:
   ```bash
   pip install fastapi uvicorn pydantic
   ```

3. **Install & build the Mission Control frontend**:
   ```bash
   cd dashboard
   npm install
   npm run build
   cd ..
   ```

---

## Usage

### 1. Launch the Mission Control Dashboard & API Server
Start the FastAPI server (which also serves the built dashboard on port `8765`):

```powershell
# Using the PowerShell launcher on Windows
powershell -ExecutionPolicy Bypass -File .\run_dashboard.ps1
```

Or run directly via `uvicorn`:
```bash
python -m uvicorn orchestrator.api_server:app --host 127.0.0.1 --port 8765
```

Then open `http://localhost:8765` in your browser.

For frontend development with hot reload:
```bash
cd dashboard
npm run dev
```

### 2. Run via CLI
```powershell
# Check available tools and status
python -m orchestrator.cli status

# Dispatch a single task
python -m orchestrator.cli dispatch --tool opencode --prompt "Write a Python binary search helper" --effort high

# Or using the PowerShell helper on Windows
.\run_orchestrator.ps1 status
```

### 3. Run as an MCP Server
Configure your MCP client to launch `python -m orchestrator.mcp_server` with `PYTHONPATH` set to the repository root.
