import React from 'react';
import {
  Cpu,
  RefreshCw,
  BarChart3,
  PlusCircle,
  Layers,
  Activity,
  CheckCircle2,
  Clock,
  Radio,
  Bug,
  ShieldCheck,
  Zap,
} from 'lucide-react';

export default function MissionHeader({
  wsConnected,
  statusData,
  statsData,
  activeCount,
  onRefresh,
  refreshing,
  onOpenDispatch,
  onOpenAnalytics,
  onOpenBugReport,
  errorCount = 0,
}) {
  const tools = statusData?.tools || {};
  const opencode = tools.opencode || {};
  const fcc = tools.free_claude_code || {};
  const fccHealthy = statusData?.fcc_server_healthy;

  const total = statsData?.total_tasks || 0;
  const statusCounts = statsData?.status_counts || {};
  const successCount = statusCounts.success || 0;
  const successRate = total > 0 ? Math.round((successCount / total) * 100) : 0;
  const avgDuration = statsData?.avg_duration_seconds || 0;

  return (
    <header className="h-16 border-b border-slate-800/80 bg-[#0B0F19]/90 backdrop-blur-md px-5 flex items-center justify-between shrink-0 select-none sticky top-0 z-40 shadow-xl shadow-black/40">
      {/* Brand & Agent Status Badges */}
      <div className="flex items-center gap-5">
        <div className="flex items-center gap-2.5">
          <div className="relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-500 to-indigo-600 rounded-xl blur opacity-35 group-hover:opacity-75 transition duration-300"></div>
            <div className="relative w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
              <Cpu className="w-5 h-5 text-white" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm tracking-tight text-white font-sans bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-100 to-slate-300">
                MISSION CONTROL
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-950/80 text-cyan-400 border border-cyan-800/80 font-mono font-semibold tracking-wider shadow-sm shadow-cyan-500/10">
                ORCHESTRATOR
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">OpenCode & FCC Dual Supervisor</p>
          </div>
        </div>

        {/* Vertical Divider */}
        <div className="h-7 w-[1px] bg-slate-800 hidden sm:block"></div>

        {/* Live Agent Status Pills */}
        <div className="hidden md:flex items-center gap-2.5">
          {/* OpenCode Pill */}
          <div className="group flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs transition shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]"></span>
            </span>
            <span className="font-semibold text-slate-200 group-hover:text-cyan-300 transition">OpenCode</span>
            <span className="text-[10px] font-mono text-slate-500 bg-slate-950/60 px-1.5 py-0.5 rounded border border-slate-800">
              {opencode.version || 'v2.2.5'}
            </span>
          </div>

          {/* Free Claude Code Pill */}
          <div className="group flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/40 text-xs transition shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-60"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]"></span>
            </span>
            <span className="font-semibold text-slate-200 group-hover:text-indigo-300 transition">Free Claude Code</span>
            <span className="text-[10px] font-mono text-slate-500 bg-slate-950/60 px-1.5 py-0.5 rounded border border-slate-800">
              {fcc.version || 'v6.16.18'}
            </span>
          </div>

          {/* FCC Proxy Health Pill */}
          <div className="group flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-slate-800 text-xs font-mono transition shadow-sm">
            <span className="relative flex h-2 w-2">
              {fccHealthy && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  fccHealthy ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-amber-400'
                }`}
              ></span>
            </span>
            <span className="text-slate-400">Proxy :8082</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                fccHealthy ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-800' : 'bg-amber-950/70 text-amber-400 border border-amber-800'
              }`}
            >
              {fccHealthy ? 'HEALTHY' : 'STANDBY'}
            </span>
          </div>
        </div>
      </div>

      {/* Mini Metrics & Action Controls */}
      <div className="flex items-center gap-3">
        {/* 4 Mini Metrics */}
        <div className="hidden lg:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-900/70 backdrop-blur-sm border border-slate-800/80 text-xs font-mono">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span>
              Total: <strong className="text-white">{total}</strong>
            </span>
          </div>
          <div className="w-[1px] h-4 bg-slate-800"></div>

          <div className="flex items-center gap-1.5">
            <Activity className={`w-3.5 h-3.5 ${activeCount > 0 ? 'text-cyan-400 animate-pulse' : 'text-slate-600'}`} />
            <span>
              Active: <strong className={activeCount > 0 ? 'text-cyan-300' : 'text-slate-500'}>{activeCount}</strong>
            </span>
          </div>
          <div className="w-[1px] h-4 bg-slate-800"></div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Pass: <strong className="text-emerald-400">{successRate}%</strong>
            </span>
          </div>
          <div className="w-[1px] h-4 bg-slate-800"></div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Avg: <strong className="text-amber-300">{avgDuration}s</strong>
            </span>
          </div>
        </div>

        {/* WebSocket Status Indicator */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs font-mono shadow-sm">
          <span className="relative flex h-2 w-2">
            {wsConnected && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                wsConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-rose-500'
              }`}
            ></span>
          </span>
          <span className={wsConnected ? 'text-emerald-400 text-[11px] font-bold' : 'text-rose-400 text-[11px] font-bold'}>
            {wsConnected ? 'LIVE WS' : 'DISCONNECTED'}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Bug Report / Diagnostic Button with Badge */}
          <button
            onClick={onOpenBugReport}
            className={`px-3 py-1.5 rounded-xl border text-xs font-mono flex items-center gap-2 transition shadow-sm ${
              errorCount > 0
                ? 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-800/80 text-rose-300 shadow-rose-900/20'
                : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
            }`}
            title="Inspect System Logs & Bug Diagnostics"
          >
            <Bug className={`w-3.5 h-3.5 ${errorCount > 0 ? 'text-rose-400 animate-bounce' : 'text-slate-400'}`} />
            <span className="hidden sm:inline font-medium">Bug Report / Logs</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                errorCount > 0
                  ? 'bg-rose-600 text-white shadow-[0_0_6px_rgba(225,29,72,0.8)]'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {errorCount}
            </span>
          </button>

          {/* Sync status */}
          <button
            onClick={onRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition shadow-sm"
            title="Sync status & records"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          {/* Analytics */}
          <button
            onClick={onOpenAnalytics}
            className="px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium flex items-center gap-1.5 transition shadow-sm"
            title="Open Analytics Modal"
          >
            <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">Analytics</span>
          </button>

          {/* New Dispatch */}
          <button
            onClick={onOpenDispatch}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition shadow-lg shadow-cyan-500/25 active:scale-95"
          >
            <PlusCircle className="w-4 h-4 fill-current text-slate-950" />
            <span>New Dispatch</span>
          </button>
        </div>
      </div>
    </header>
  );
}
