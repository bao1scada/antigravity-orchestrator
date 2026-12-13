import React, { useState } from 'react';
import {
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  X,
  Copy,
  Check,
  BarChart3,
  PieChart as PieIcon,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { renderAnsiToHtml } from '../utils/ansi';

const COLORS = ['#06b6d4', '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

export default function HistoryView({
  historyItems,
  statsData,
  totalHistory,
  page,
  setPage,
  filters,
  setFilters,
  onRefresh,
}) {
  const [selectedTask, setSelectedTask] = useState(null);
  const [copied, setCopied] = useState(false);

  // Prepare chart data
  const statusChartData = Object.entries(statsData?.status_counts || {})
    .filter(([_, count]) => count > 0)
    .map(([status, count]) => ({ name: status, value: count }));

  const modelChartData = Object.entries(statsData?.model_counts || {}).map(([model, count]) => ({
    name: model.split('/').pop() || model,
    count,
  }));

  const handleCopy = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* 1. Analytics & Visualizations Header */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Status Distribution Pie */}
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <PieIcon className="w-4 h-4 text-cyan-400" />
            <span>Task Status Breakdown</span>
          </div>
          <div className="h-44 w-full mt-2">
            {statusChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No task history data available yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={65}
                    paddingAngle={4}
                  >
                    {statusChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Models Bar Chart */}
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            <span>Model Usage Frequency</span>
          </div>
          <div className="h-44 w-full mt-2">
            {modelChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No model usage records found
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={modelChartData}>
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={10} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* 2. Filters & Search Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={filters.tool || ''}
            onChange={(e) => setFilters({ ...filters, tool: e.target.value || null })}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200"
          >
            <option value="">All Tools</option>
            <option value="opencode">OpenCode</option>
            <option value="free-claude-code">Free Claude Code</option>
          </select>

          <select
            value={filters.status || ''}
            onChange={(e) => setFilters({ ...filters, status: e.target.value || null })}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="success">Success</option>
            <option value="error">Error</option>
            <option value="timeout">Timeout</option>
            <option value="cancelled">Cancelled</option>
            <option value="running">Running</option>
          </select>
        </div>

        <div className="text-slate-400 font-mono text-[11px]">
          Showing {historyItems.length} of {totalHistory} recorded tasks
        </div>
      </div>

      {/* 3. History Table */}
      <div className="rounded-2xl bg-slate-900/40 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 font-mono">
              <tr>
                <th className="py-3 px-4 font-medium">Task ID</th>
                <th className="py-3 px-4 font-medium">Batch</th>
                <th className="py-3 px-4 font-medium">Tool</th>
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium">Effort</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Duration</th>
                <th className="py-3 px-4 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {historyItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No history matching the current filter.
                  </td>
                </tr>
              ) : (
                historyItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedTask(item)}
                    className="hover:bg-slate-800/50 cursor-pointer transition"
                  >
                    <td className="py-3 px-4 text-cyan-400 font-semibold">{item.id}</td>
                    <td className="py-3 px-4 text-slate-500">{item.batch_id || '—'}</td>
                    <td className="py-3 px-4 text-slate-300 font-sans">{item.tool}</td>
                    <td className="py-3 px-4 text-slate-400 truncate max-w-[160px]">{item.model || '—'}</td>
                    <td className="py-3 px-4 text-slate-400">{item.effort || '—'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          item.status === 'success'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : item.status === 'running'
                            ? 'bg-cyan-950 text-cyan-400 border border-cyan-800 animate-pulse'
                            : item.status === 'cancelled'
                            ? 'bg-slate-800 text-slate-400 border border-slate-700'
                            : 'bg-rose-950 text-rose-400 border border-rose-800'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400">
                      {item.duration_seconds ? `${item.duration_seconds}s` : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-500 text-[11px] font-sans">
                      {item.created_at ? new Date(item.created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
            <div className="h-14 px-6 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-cyan-400 font-bold text-sm">{selectedTask.id}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
                    selectedTask.status === 'success'
                      ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                      : 'bg-rose-950 text-rose-400 border border-rose-800'
                  }`}
                >
                  {selectedTask.status}
                </span>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs font-mono">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-sans">
                <div>
                  <span className="text-slate-500 block text-[11px]">Tool:</span>
                  <span className="text-slate-200 font-medium">{selectedTask.tool}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Model:</span>
                  <span className="text-slate-200 font-medium truncate block">{selectedTask.model || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Duration:</span>
                  <span className="text-slate-200 font-medium">{selectedTask.duration_seconds}s</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Exit Code:</span>
                  <span className="text-slate-200 font-medium">{selectedTask.exit_code ?? '—'}</span>
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-sans font-medium block mb-1.5">Prompt Instructions:</span>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 whitespace-pre-wrap">
                  {selectedTask.prompt}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-slate-400 font-sans font-medium">Output Log:</span>
                  <button
                    onClick={() => handleCopy(selectedTask.output || selectedTask.error || '')}
                    className="flex items-center gap-1 text-[11px] text-cyan-400 hover:underline"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copied' : 'Copy Log'}</span>
                  </button>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 max-h-64 overflow-y-auto leading-relaxed">
                  {selectedTask.output ? (
                    renderAnsiToHtml(selectedTask.output)
                  ) : (
                    <span className="text-slate-600">No stdout output recorded.</span>
                  )}
                  {selectedTask.error && (
                    <div className="mt-3 pt-3 border-t border-rose-900/50 text-rose-400">
                      <strong>Error:</strong>
                      <pre className="mt-1 whitespace-pre-wrap">{selectedTask.error}</pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
