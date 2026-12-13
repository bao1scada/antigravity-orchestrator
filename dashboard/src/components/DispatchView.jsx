import React, { useState, useRef, useEffect } from 'react';
import {
  Play,
  Layers,
  ListOrdered,
  Plus,
  Trash2,
  Terminal,
  Ban,
  ArrowDownCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { renderAnsiToHtml } from '../utils/ansi';

export default function DispatchView({
  statusData,
  liveLogs,
  onDispatchSingle,
  onDispatchConcurrent,
  onDispatchSequential,
  onCancelTask,
  onClearLogs,
  activeTaskId,
}) {
  const [mode, setMode] = useState('single'); // 'single' | 'concurrent' | 'sequential'

  // Single task state
  const [singleTool, setSingleTool] = useState('opencode');
  const [singleModel, setSingleModel] = useState('opencode/glm-5.3-flash-free');
  const [singleEffort, setSingleEffort] = useState('medium');
  const [singlePrompt, setSinglePrompt] = useState('Viết hàm Python tính dãy số Fibonacci với bộ nhớ cache');
  const [singleTimeout, setSingleTimeout] = useState(120);
  const [singleCwd, setSingleCwd] = useState('d:\\Antigravitypj');

  // Concurrent / Sequential tasks list
  const [multiTasks, setMultiTasks] = useState([
    {
      tool: 'opencode',
      model: 'opencode/glm-5.3-flash-free',
      effort: 'medium',
      prompt: 'Task 1: Tạo module tính toán số học',
      timeout: 120,
    },
    {
      tool: 'free-claude-code',
      model: 'claude-3-5-sonnet',
      effort: 'low',
      prompt: 'Task 2: Review và viết unit test cho Task 1',
      timeout: 120,
    },
  ]);
  const [chainOutput, setChainOutput] = useState(true);

  // Terminal scroll & auto-scroll
  const terminalEndRef = useRef(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    if (autoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveLogs, autoScroll]);

  const supportedModels = statusData?.supported_models || {};
  const availableModelsForSingle = supportedModels[singleTool] || [];
  const supportedEfforts = statusData?.supported_efforts || ['none', 'low', 'medium', 'high', 'max'];

  // Handle single submit
  const handleSingleSubmit = (e) => {
    e.preventDefault();
    onDispatchSingle({
      tool: singleTool,
      model: singleModel || availableModelsForSingle[0],
      effort: singleEffort,
      prompt: singlePrompt,
      timeout: Number(singleTimeout),
      cwd: singleCwd,
    });
  };

  // Handle concurrent submit
  const handleConcurrentSubmit = (e) => {
    e.preventDefault();
    onDispatchConcurrent({
      tasks: multiTasks.map((t) => ({
        tool: t.tool,
        model: t.model,
        effort: t.effort,
        prompt: t.prompt,
        timeout: Number(t.timeout || 120),
        cwd: singleCwd,
      })),
    });
  };

  // Handle sequential submit
  const handleSequentialSubmit = (e) => {
    e.preventDefault();
    onDispatchSequential({
      tasks: multiTasks.map((t) => ({
        tool: t.tool,
        model: t.model,
        effort: t.effort,
        prompt: t.prompt,
        timeout: Number(t.timeout || 120),
        cwd: singleCwd,
      })),
      chain_output: chainOutput,
    });
  };

  const addMultiTask = () => {
    setMultiTasks([
      ...multiTasks,
      {
        tool: 'opencode',
        model: supportedModels.opencode?.[0] || '',
        effort: 'medium',
        prompt: `Task ${multiTasks.length + 1}: Mô tả tác vụ mới`,
        timeout: 120,
      },
    ]);
  };

  const removeMultiTask = (index) => {
    if (multiTasks.length <= 1) return;
    setMultiTasks(multiTasks.filter((_, i) => i !== index));
  };

  const updateMultiTask = (index, field, value) => {
    const updated = [...multiTasks];
    updated[index] = { ...updated[index], [field]: value };
    // Auto-update model if tool changed
    if (field === 'tool') {
      updated[index].model = supportedModels[value]?.[0] || '';
    }
    setMultiTasks(updated);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Form: Dispatch Controls (7 Cols) */}
      <div className="lg:col-span-6 space-y-4">
        {/* Mode Selector Tabs */}
        <div className="flex p-1 rounded-xl bg-slate-900 border border-slate-800">
          <button
            onClick={() => setMode('single')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              mode === 'single'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Single Task</span>
          </button>
          <button
            onClick={() => setMode('concurrent')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              mode === 'concurrent'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Concurrent Batch</span>
          </button>
          <button
            onClick={() => setMode('sequential')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              mode === 'sequential'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>Sequential Pipeline</span>
          </button>
        </div>

        {/* Mode 1: Single Task Form */}
        {mode === 'single' && (
          <form onSubmit={handleSingleSubmit} className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Agent Tool</label>
                <select
                  value={singleTool}
                  onChange={(e) => {
                    const newTool = e.target.value;
                    setSingleTool(newTool);
                    setSingleModel(supportedModels[newTool]?.[0] || '');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="opencode">OpenCode (v2.2.5)</option>
                  <option value="free-claude-code">Free Claude Code (v6.16.18)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Model (Dynamic)</label>
                <select
                  value={singleModel || availableModelsForSingle[0] || ''}
                  onChange={(e) => setSingleModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                >
                  {availableModelsForSingle.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Reasoning Effort / Effect</label>
                <select
                  value={singleEffort}
                  onChange={(e) => setSingleEffort(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white capitalize focus:outline-none focus:border-cyan-500"
                >
                  {supportedEfforts.map((eff) => (
                    <option key={eff} value={eff}>
                      {eff}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Timeout (seconds)</label>
                <input
                  type="number"
                  value={singleTimeout}
                  onChange={(e) => setSingleTimeout(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Prompt Instructions</label>
              <textarea
                rows={5}
                value={singlePrompt}
                onChange={(e) => setSinglePrompt(e.target.value)}
                placeholder="Nhập yêu cầu code cụ thể cho Agent..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500 leading-relaxed"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Working Directory</label>
              <input
                type="text"
                value={singleCwd}
                onChange={(e) => setSingleCwd(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300 font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-bold text-xs tracking-wide transition flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Dispatch Single Task</span>
            </button>
          </form>
        )}

        {/* Mode 2 & 3: Concurrent & Sequential Form */}
        {(mode === 'concurrent' || mode === 'sequential') && (
          <form
            onSubmit={mode === 'concurrent' ? handleConcurrentSubmit : handleSequentialSubmit}
            className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                {mode === 'concurrent' ? 'Parallel Task Queue' : 'Sequential Step Pipeline'} ({multiTasks.length})
              </span>
              <button
                type="button"
                onClick={addMultiTask}
                className="px-2.5 py-1 rounded-lg bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-800 text-xs flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>

            {mode === 'sequential' && (
              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-800/50 border border-slate-700/50 text-xs cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={chainOutput}
                  onChange={(e) => setChainOutput(e.target.checked)}
                  className="rounded text-cyan-500 focus:ring-0"
                />
                <span>Chain output (truyền kết quả bước trước làm ngữ cảnh bước sau)</span>
              </label>
            )}

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {multiTasks.map((t, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 relative">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-cyan-400 font-mono">#{idx + 1}</span>
                    {multiTasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMultiTask(idx)}
                        className="text-slate-500 hover:text-rose-400 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={t.tool}
                      onChange={(e) => updateMultiTask(idx, 'tool', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                    >
                      <option value="opencode">OpenCode</option>
                      <option value="free-claude-code">Free Claude Code</option>
                    </select>

                    <select
                      value={t.model || supportedModels[t.tool]?.[0] || ''}
                      onChange={(e) => updateMultiTask(idx, 'model', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                    >
                      {(supportedModels[t.tool] || []).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    value={t.prompt}
                    onChange={(e) => updateMultiTask(idx, 'prompt', e.target.value)}
                    placeholder="Nhiệm vụ cho task này..."
                    className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 font-mono leading-relaxed"
                    required
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-bold text-xs tracking-wide transition flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{mode === 'concurrent' ? 'Dispatch All Concurrently' : 'Run Sequential Pipeline'}</span>
            </button>
          </form>
        )}
      </div>

      {/* Right Form: Live Streaming Terminal (5 Cols) */}
      <div className="lg:col-span-6 rounded-2xl bg-slate-950 border border-slate-800 shadow-xl overflow-hidden flex flex-col h-[620px]">
        {/* Terminal Header */}
        <div className="h-11 px-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block"></span>
            </div>
            <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5 ml-2">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              <span>Live Terminal Log</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeTaskId && (
              <button
                onClick={() => onCancelTask(activeTaskId)}
                className="px-2.5 py-1 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800 text-[11px] font-medium flex items-center gap-1 transition"
                title="Cancel running task"
              >
                <Ban className="w-3 h-3" />
                <span>Stop</span>
              </button>
            )}

            <button
              onClick={() => setAutoScroll(!autoScroll)}
              className={`p-1.5 rounded text-xs transition ${
                autoScroll ? 'text-cyan-400 bg-cyan-950/50' : 'text-slate-500 hover:text-slate-300'
              }`}
              title="Toggle Auto Scroll"
            >
              <ArrowDownCircle className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={onClearLogs}
              className="p-1.5 rounded text-slate-500 hover:text-slate-300 transition"
              title="Clear Terminal Output"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Terminal Screen with ANSI decode */}
        <div className="flex-1 p-4 font-mono text-xs overflow-y-auto space-y-1 bg-[#020617] text-slate-300 selection:bg-cyan-500 selection:text-black">
          {liveLogs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-600 space-y-2 select-none">
              <Terminal className="w-8 h-8 opacity-40 text-cyan-500" />
              <p>Waiting for task execution...</p>
              <p className="text-[11px] text-slate-700">Real-time stdout/stderr lines will stream here.</p>
            </div>
          ) : (
            liveLogs.map((log, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-slate-600 select-none text-[10px] w-6 shrink-0 text-right">
                  {i + 1}
                </span>
                <div className="flex-1">
                  {renderAnsiToHtml(log.text)}
                </div>
              </div>
            ))
          )}
          <div ref={terminalEndRef} />
        </div>
      </div>
    </div>
  );
}
