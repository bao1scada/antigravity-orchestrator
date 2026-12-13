import React, { useState, useEffect } from 'react';
import {
  Cpu,
  Layers,
  ArrowRight,
  GitBranch,
  Ban,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Play,
  RotateCw,
  Sparkles,
  Zap,
} from 'lucide-react';

export default function VisualPipelineGraph({
  selectedSession, // { type: 'single' | 'concurrent' | 'sequential', tasks: [...] }
  onCancelTask,
  onOpenDispatch,
}) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const hasRunning = selectedSession?.tasks?.some((t) => t.status === 'running');

  useEffect(() => {
    let timer = null;
    if (hasRunning) {
      setElapsedSeconds(0);
      timer = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setElapsedSeconds(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [hasRunning]);

  const formatElapsed = (sec) => {
    const mins = Math.floor(sec / 60);
    const remainder = sec % 60;
    return `${mins > 0 ? `${mins}m ` : ''}${remainder}s`;
  };

  if (!selectedSession || !selectedSession.tasks || selectedSession.tasks.length === 0) {
    return (
      <div className="h-44 rounded-2xl bg-[#0B0F19]/80 backdrop-blur-md border border-slate-800/80 p-5 flex flex-col items-center justify-center text-center space-y-3 relative overflow-hidden shadow-2xl">
        <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/5 via-indigo-500/5 to-transparent pointer-events-none" />
        <div className="w-11 h-11 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-400 shadow-md shadow-cyan-500/10">
          <GitBranch className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider font-mono">
            Visual Pipeline Graph • Standby
          </h4>
          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
            Select a task/batch from History or launch a New Dispatch to view live execution flow.
          </p>
        </div>
        <button
          onClick={onOpenDispatch}
          className="px-3.5 py-1.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border border-cyan-800 text-xs font-mono flex items-center gap-1.5 transition shadow-sm"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>Launch Execution</span>
        </button>
      </div>
    );
  }

  const { type, tasks, batch_id } = selectedSession;

  return (
    <div className="h-52 rounded-2xl bg-[#0B0F19]/95 backdrop-blur-md border border-slate-800/80 p-4 flex flex-col justify-between shadow-2xl relative overflow-hidden">
      {/* Background Subtle Cyber Grid */}
      <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px] opacity-35 pointer-events-none" />

      {/* Top Header of the Graph */}
      <div className="flex items-center justify-between text-xs font-mono text-slate-400 z-10 border-b border-slate-800/60 pb-2">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            {hasRunning && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                hasRunning ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]' : 'bg-emerald-400'
              }`}
            ></span>
          </span>

          <span className="text-white font-extrabold uppercase tracking-wider text-xs">
            {type.toUpperCase()} PIPELINE TOPOLOGY
          </span>

          {batch_id && (
            <span className="text-[10px] text-cyan-300 px-2 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-800/80">
              Batch: {batch_id}
            </span>
          )}
        </div>

        {/* Live Elapsed Timer Badge */}
        <div className="flex items-center gap-2">
          {hasRunning ? (
            <div className="flex items-center gap-1.5 text-cyan-300 text-xs bg-cyan-950/80 px-3 py-1 rounded-full border border-cyan-500/40 shadow-sm shadow-cyan-500/20">
              <RotateCw className="w-3 h-3 animate-spin text-cyan-400" />
              <span className="font-bold">Elapsed: {formatElapsed(elapsedSeconds)}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] bg-slate-900/60 px-2.5 py-0.5 rounded-full border border-slate-800">
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span>Completed</span>
            </div>
          )}
        </div>
      </div>

      {/* Center Graph Nodes with SVG Connectors */}
      <div className="flex items-center justify-center gap-4 py-2 overflow-x-auto z-10 my-auto">
        {/* Root Orchestrator Node */}
        <div className="flex flex-col items-center shrink-0">
          <div className="relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-500/30 to-indigo-500/30 rounded-2xl blur opacity-75 group-hover:opacity-100 transition duration-300"></div>
            <div className="relative w-32 p-2.5 rounded-xl bg-slate-950 border border-cyan-500/50 shadow-lg shadow-cyan-500/10 flex flex-col items-center text-center">
              <div className="w-7 h-7 rounded-lg bg-cyan-950 border border-cyan-800 flex items-center justify-center text-cyan-400 mb-1">
                <Cpu className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-white font-mono">Orchestrator</span>
              <span className="text-[9.5px] text-slate-400 font-mono">Antigravity Core</span>
            </div>
          </div>
        </div>

        {/* Dynamic Branch Connectors & Target Agent Nodes */}
        {type === 'concurrent' ? (
          <div className="flex items-center gap-3">
            {/* Parallel Flow Connector */}
            <div className="flex flex-col items-center px-1">
              <svg width="40" height="24" viewBox="0 0 40 24" className="overflow-visible">
                <defs>
                  <linearGradient id="cyanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="100%" stopColor="#818cf8" />
                  </linearGradient>
                </defs>
                <path
                  d="M 0 12 L 32 12"
                  stroke="url(#cyanGrad)"
                  strokeWidth="2"
                  strokeDasharray={hasRunning ? "4 4" : "none"}
                  className={hasRunning ? "animate-dash" : ""}
                />
                <polygon points="32,8 40,12 32,16" fill="#818cf8" />
              </svg>
              <span className="text-[9px] text-cyan-400 font-mono font-bold uppercase tracking-wider mt-1">
                PARALLEL
              </span>
            </div>

            <div className="flex items-center gap-3">
              {tasks.map((task, idx) => (
                <AgentNodeCard key={task.id || idx} task={task} onCancel={onCancelTask} />
              ))}
            </div>
          </div>
        ) : type === 'sequential' ? (
          <div className="flex items-center gap-2">
            {tasks.map((task, idx) => (
              <React.Fragment key={task.id || idx}>
                <div className="flex flex-col items-center px-1 text-slate-500 font-mono text-[9px]">
                  <svg width="32" height="20" viewBox="0 0 32 20" className="overflow-visible">
                    <path
                      d="M 0 10 L 24 10"
                      stroke={task.status === 'running' ? '#22d3ee' : '#475569'}
                      strokeWidth="2"
                      strokeDasharray={task.status === 'running' ? "4 4" : "none"}
                    />
                    <polygon
                      points="24,6 32,10 24,14"
                      fill={task.status === 'running' ? '#22d3ee' : '#475569'}
                    />
                  </svg>
                  <span className="text-cyan-400 font-bold mt-0.5">Step {idx + 1}</span>
                </div>
                <AgentNodeCard task={task} onCancel={onCancelTask} />
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <svg width="40" height="24" viewBox="0 0 40 24" className="overflow-visible">
              <path
                d="M 0 12 L 32 12"
                stroke={hasRunning ? '#22d3ee' : '#38bdf8'}
                strokeWidth="2"
                strokeDasharray={hasRunning ? "4 4" : "none"}
              />
              <polygon points="32,8 40,12 32,16" fill={hasRunning ? '#22d3ee' : '#38bdf8'} />
            </svg>
            {tasks.map((task, idx) => (
              <AgentNodeCard key={task.id || idx} task={task} onCancel={onCancelTask} />
            ))}
          </div>
        )}
      </div>

      {/* Bottom Status Ticker */}
      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 border-t border-slate-800/60 pt-2 z-10">
        <span className="flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <span>Execution Nodes: <strong className="text-white">{tasks.length}</strong></span>
        </span>
        <span className="flex items-center gap-1.5 text-slate-400">
          <Zap className="w-3 h-3 text-emerald-400" />
          <span>Process Tree: TaskKill Protected (Windows Proactor)</span>
        </span>
      </div>
    </div>
  );
}

function AgentNodeCard({ task, onCancel }) {
  const isRunning = task.status === 'running';
  const isSuccess = task.status === 'success';
  const isCancelled = task.status === 'cancelled';
  const isError = task.status === 'error' || task.status === 'timeout';
  const modelState = task.modelState || {};

  return (
    <div
      className={`w-52 p-3 rounded-xl bg-slate-950 border transition-all duration-300 relative ${
        isRunning
          ? 'border-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.25)] ring-1 ring-cyan-400/50'
          : isSuccess
          ? 'border-emerald-500/50 shadow-sm shadow-emerald-500/10'
          : isCancelled
          ? 'border-slate-800 text-slate-500'
          : 'border-rose-500/60 shadow-sm shadow-rose-500/10'
      }`}
      title={task.prompt ? `Prompt: ${task.prompt}` : ''}
    >
      <div className="flex items-start justify-between mb-1.5">
        <span className="text-xs font-bold text-white font-mono uppercase truncate max-w-[110px]">
          {task.tool === 'free-claude-code' ? 'FCC Claude' : task.tool || 'Agent'}
        </span>
        <span
          className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold uppercase tracking-wider ${
            isRunning
              ? 'bg-cyan-950 text-cyan-300 border border-cyan-800 animate-pulse'
              : isSuccess
              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
              : isCancelled
              ? 'bg-slate-900 text-slate-400 border border-slate-800'
              : 'bg-rose-950 text-rose-300 border border-rose-800'
          }`}
        >
          {task.status || 'READY'}
        </span>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
        <span className="truncate max-w-[110px]" title={task.model}>
          {task.model ? task.model.split('/').pop() : 'default'}
        </span>
        {isRunning && modelState.state && (
          <span className="text-[9.5px] px-1.5 py-0.2 rounded font-mono font-semibold truncate max-w-[80px]">
            {modelState.state === 'thinking' && <span className="text-purple-400 animate-pulse">🧠 Think</span>}
            {modelState.state === 'tool_call' && <span className="text-amber-400">🛠️ Tool</span>}
            {modelState.state === 'generating' && <span className="text-emerald-400">✍️ Gen</span>}
            {modelState.state === 'fallback' && <span className="text-orange-400">🔄 FB</span>}
          </span>
        )}
      </div>

      {task.prompt && (
        <div className="text-[9.5px] text-slate-500 font-mono truncate mt-1 italic">
          "{task.prompt}"
        </div>
      )}

      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-800 text-[10px] font-mono">
        <span className="text-slate-400">Effort: <strong className="text-slate-200">{task.effort || 'none'}</strong></span>
        {isRunning && (
          <button
            onClick={() => onCancel(task.id)}
            className="px-2 py-0.5 rounded bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800 flex items-center gap-1 transition"
            title="Kill running process tree"
          >
            <Ban className="w-2.5 h-2.5" />
            <span>Kill</span>
          </button>
        )}
        {task.duration_seconds && !isRunning && (
          <span className="text-slate-400 font-bold">{task.duration_seconds}s</span>
        )}
      </div>
    </div>
  );
}
