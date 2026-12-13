import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  Activity,
  Layers,
  Terminal,
  Zap,
  Play,
  RotateCcw,
} from 'lucide-react';

export default function DashboardView({
  statusData,
  statsData,
  activeTasks,
  recentTasks,
  onCancelTask,
  onQuickDispatch,
  onSelectTaskDetail,
  onGoToDispatch,
}) {
  const tools = statusData?.tools || {};
  const opencode = tools.opencode || {};
  const fcc = tools.free_claude_code || {};
  const fccHealthy = statusData?.fcc_server_healthy;

  const total = statsData?.total_tasks || 0;
  const statusCounts = statsData?.status_counts || {};
  const successCount = statusCounts.success || 0;
  const errorCount = (statusCounts.error || 0) + (statusCounts.timeout || 0);
  const successRate = total > 0 ? Math.round((successCount / total) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* 1. Agent Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* OpenCode Card */}
        <div className="p-5 rounded-2xl bg-gradient-to-b from-slate-900 to-slate-900/60 border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-800/60 flex items-center justify-center text-cyan-400 font-bold font-mono text-sm">
                OC
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 flex items-center gap-2">
                  OpenCode
                  {opencode.installed ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Ready
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-950 text-rose-400 border border-rose-800">
                      Not Found
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{opencode.version || 'v2.2.5'}</p>
              </div>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-800/80 text-slate-300 font-mono">
              CLI Tool
            </span>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Executable Path:</span>
              <span className="font-mono text-[11px] text-slate-300 truncate max-w-[220px]" title={opencode.path}>
                {opencode.path || 'opencode.CMD'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Supported Models:</span>
              <span className="text-cyan-400 font-mono text-[11px]">
                {statusData?.supported_models?.opencode?.length || 5} models available
              </span>
            </div>
          </div>
        </div>

        {/* Free Claude Code Card */}
        <div className="p-5 rounded-2xl bg-gradient-to-b from-slate-900 to-slate-900/60 border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-950 border border-indigo-800/60 flex items-center justify-center text-indigo-400 font-bold font-mono text-sm">
                FCC
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 flex items-center gap-2">
                  Free Claude Code
                  {fcc.installed ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Ready
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-950 text-rose-400 border border-rose-800">
                      Not Found
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{fcc.version || 'v6.16.18'}</p>
              </div>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-800/80 text-slate-300 font-mono flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${fccHealthy ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
              Proxy {fccHealthy ? ':8082 OK' : 'Standby'}
            </span>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Claude Executable:</span>
              <span className="font-mono text-[11px] text-slate-300 truncate max-w-[220px]" title={fcc.fcc_claude_path}>
                {fcc.fcc_claude_path || 'fcc-claude.EXE'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Supported Models:</span>
              <span className="text-indigo-400 font-mono text-[11px]">
                {statusData?.supported_models?.['free-claude-code']?.length || 4} models available
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Key Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Total Tasks</span>
            <Layers className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white font-mono">{total}</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Success Rate</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-400 font-mono">{successRate}%</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Errors / Timeouts</span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-400 font-mono">{errorCount}</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Avg Duration</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-300 font-mono">
            {statsData?.avg_duration_seconds || 0}s
          </div>
        </div>
      </div>

      {/* 3. Active Running Tasks (if any) */}
      {Object.keys(activeTasks).length > 0 && (
        <div className="p-5 rounded-2xl bg-cyan-950/20 border border-cyan-800/60 shadow-lg shadow-cyan-950/20 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-cyan-300 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping"></span>
              Tasks Running Right Now ({Object.keys(activeTasks).length})
            </h3>
            <span className="text-xs text-cyan-400/80">Active in background worker</span>
          </div>

          <div className="space-y-2">
            {Object.values(activeTasks).map((t) => (
              <div
                key={t.task_id}
                className="p-3 rounded-xl bg-slate-900/90 border border-slate-700/60 flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-cyan-950 text-cyan-300 border border-cyan-800">
                    {t.task_id}
                  </span>
                  <span className="text-xs text-slate-300">Executing model prompt...</span>
                </div>
                <button
                  onClick={() => onCancelTask(t.task_id)}
                  className="px-3 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800 text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Quick Dispatch Shortcuts & Recent Activity */}
      <div className="p-5 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-200 text-sm">Recent Task History</h3>
            <p className="text-xs text-slate-400">Latest executed tasks across OpenCode and Free Claude Code</p>
          </div>
          <button
            onClick={onGoToDispatch}
            className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>New Dispatch</span>
          </button>
        </div>

        {recentTasks.length === 0 ? (
          <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
            No tasks recorded in SQLite history yet. Click "New Dispatch" above to trigger your first agent task!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-800 font-mono">
                <tr>
                  <th className="pb-2.5 font-medium">Task ID</th>
                  <th className="pb-2.5 font-medium">Tool</th>
                  <th className="pb-2.5 font-medium">Model</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium">Duration</th>
                  <th className="pb-2.5 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {recentTasks.slice(0, 8).map((task) => (
                  <tr
                    key={task.id}
                    onClick={() => onSelectTaskDetail(task)}
                    className="hover:bg-slate-800/40 cursor-pointer transition"
                  >
                    <td className="py-2.5 font-mono text-cyan-400 font-medium">{task.id}</td>
                    <td className="py-2.5 font-mono text-slate-300">{task.tool}</td>
                    <td className="py-2.5 font-mono text-slate-400 truncate max-w-[150px]">{task.model || '—'}</td>
                    <td className="py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium font-mono ${
                          task.status === 'success'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : task.status === 'running'
                            ? 'bg-cyan-950 text-cyan-400 border border-cyan-800 animate-pulse'
                            : task.status === 'cancelled'
                            ? 'bg-slate-800 text-slate-400 border border-slate-700'
                            : 'bg-rose-950 text-rose-400 border border-rose-800'
                        }`}
                      >
                        {task.status}
                      </span>
                    </td>
                    <td className="py-2.5 font-mono text-slate-400">
                      {task.duration_seconds ? `${task.duration_seconds}s` : '—'}
                    </td>
                    <td className="py-2.5 text-slate-500 font-mono text-[11px]">
                      {task.created_at ? new Date(task.created_at).toLocaleTimeString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
