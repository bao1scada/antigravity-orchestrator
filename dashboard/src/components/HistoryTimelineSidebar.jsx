import React, { useState, useMemo } from 'react';
import {
  History,
  Layers,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Activity,
  Filter,
  Search,
  X,
  Sparkles,
  Terminal,
} from 'lucide-react';

export default function HistoryTimelineSidebar({
  historyItems = [],
  selectedTaskId,
  onSelectTask,
  activeTasks = {},
}) {
  const [filterType, setFilterType] = useState('all'); // 'all' | 'concurrent' | 'errors'
  const [searchQuery, setSearchQuery] = useState('');

  const activeTaskIds = Object.keys(activeTasks || {});

  const filtered = useMemo(() => {
    return historyItems.filter((item) => {
      // Type filter
      if (filterType === 'concurrent' && !item.batch_id) return false;
      if (filterType === 'errors' && item.status !== 'error' && item.status !== 'timeout') return false;

      // Keyword / ID search
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const idMatch = (item.id || '').toLowerCase().includes(query);
        const promptMatch = (item.prompt || '').toLowerCase().includes(query);
        const toolMatch = (item.tool || '').toLowerCase().includes(query);
        const modelMatch = (item.model || '').toLowerCase().includes(query);
        const batchMatch = (item.batch_id || '').toLowerCase().includes(query);
        return idMatch || promptMatch || toolMatch || modelMatch || batchMatch;
      }

      return true;
    });
  }, [historyItems, filterType, searchQuery]);

  return (
    <aside className="w-80 border-r border-slate-800/80 bg-[#070b14]/95 backdrop-blur-md flex flex-col justify-between shrink-0 h-full overflow-hidden select-none shadow-xl">
      {/* Top Header & Search & Filters */}
      <div className="p-3.5 border-b border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-mono text-slate-400">
          <span className="font-extrabold text-white flex items-center gap-2 uppercase tracking-wider">
            <History className="w-4 h-4 text-cyan-400" />
            <span>Execution Timeline</span>
          </span>
          <span className="text-[10px] text-slate-400 font-mono px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800">
            {historyItems.length} records
          </span>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search task ID or prompt..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-600 font-mono focus:outline-none focus:border-cyan-500 transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex p-0.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono">
          <button
            onClick={() => setFilterType('all')}
            className={`flex-1 py-1 rounded-lg transition text-center ${
              filterType === 'all' ? 'bg-slate-800 text-white font-bold shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilterType('concurrent')}
            className={`flex-1 py-1 rounded-lg transition text-center ${
              filterType === 'concurrent' ? 'bg-slate-800 text-cyan-300 font-bold shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Batches
          </button>
          <button
            onClick={() => setFilterType('errors')}
            className={`flex-1 py-1 rounded-lg transition text-center ${
              filterType === 'errors' ? 'bg-slate-800 text-rose-300 font-bold shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Errors
          </button>
        </div>
      </div>

      {/* Timeline Scroll Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-600 font-mono space-y-1">
            <Terminal className="w-6 h-6 mx-auto opacity-30 text-slate-500" />
            <p>No executions match filter.</p>
          </div>
        ) : (
          filtered.map((item) => {
            const isSelected = selectedTaskId === item.id;
            const isRunning = activeTaskIds.includes(item.id) || item.status === 'running';

            return (
              <div
                key={item.id}
                onClick={() => onSelectTask(item)}
                className={`p-3 rounded-xl border cursor-pointer transition-all duration-200 relative text-xs font-mono space-y-1.5 ${
                  isSelected
                    ? 'bg-slate-900/90 border-cyan-500 shadow-md shadow-cyan-500/15 ring-1 ring-cyan-500/30'
                    : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-900/70 hover:border-slate-700 hover:translate-x-0.5'
                }`}
              >
                {/* Header: Tool, Task ID & Status Badge */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center font-bold text-[9px] ${
                        item.tool === 'opencode'
                          ? 'bg-cyan-950 text-cyan-400 border border-cyan-800'
                          : 'bg-indigo-950 text-indigo-400 border border-indigo-800'
                      }`}
                    >
                      {item.tool === 'opencode' ? 'OC' : 'FCC'}
                    </span>
                    <span className="font-bold text-slate-200 truncate max-w-[110px]" title={item.id}>
                      {item.id}
                    </span>
                  </div>

                  <span
                    className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider ${
                      isRunning
                        ? 'bg-cyan-950 text-cyan-300 border border-cyan-800 animate-pulse'
                        : item.status === 'success'
                        ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        : item.status === 'cancelled'
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-rose-950 text-rose-400 border border-rose-800'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>

                {/* Prompt preview */}
                <p className="text-[11px] text-slate-300 font-sans line-clamp-2 leading-relaxed">
                  {item.prompt}
                </p>

                {/* Footer: Model & Timing */}
                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-800/60">
                  <span className="truncate max-w-[110px] text-slate-400" title={item.model}>
                    {item.model ? item.model.split('/').pop() : 'default'}
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    {item.duration_seconds && <span>{item.duration_seconds}s</span>}
                    {item.created_at && (
                      <span>
                        {new Date(item.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                </div>

                {item.batch_id && (
                  <div className="text-[9px] text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-900/60 truncate">
                    Batch: {item.batch_id}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 flex items-center justify-between bg-slate-950/80">
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          <span>SQLite WAL DB</span>
        </span>
        <span className="text-emerald-400 font-bold">:8765</span>
      </div>
    </aside>
  );
}
