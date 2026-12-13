import React from 'react';
import { Activity, Radio, Cpu, RefreshCw } from 'lucide-react';

export default function Header({ wsConnected, onRefresh, refreshing }) {
  return (
    <header className="h-16 border-b border-slate-800 bg-slate-900/80 backdrop-blur-md px-6 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
          <Cpu className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
            Antigravity Code Orchestrator
            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 font-mono">
              v1.0
            </span>
          </h1>
          <p className="text-xs text-slate-400">OpenCode v2.2.5 & Free Claude Code v6.16.18 Supervisor</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={onRefresh}
          disabled={refreshing}
          className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition flex items-center gap-1.5 text-xs border border-slate-700/50"
          title="Refresh server status & stats"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
          <span>Sync</span>
        </button>

        {/* WebSocket status pill */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700/50 text-xs">
          <span className="relative flex h-2.5 w-2.5">
            {wsConnected && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${wsConnected ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
          </span>
          <span className={wsConnected ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
            {wsConnected ? 'Live Stream Active' : 'Connecting WS...'}
          </span>
        </div>
      </div>
    </header>
  );
}
