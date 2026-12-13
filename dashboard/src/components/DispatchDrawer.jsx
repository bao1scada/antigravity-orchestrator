import React, { useState } from 'react';
import {
  X,
  Play,
  Layers,
  ListOrdered,
  Plus,
  Trash2,
  Sparkles,
  Sliders,
} from 'lucide-react';

const FALLBACK_OPENCODE_MODELS = [
  'opencode/glm-5.3-flash-free',
  'opencode/nemotron-3.5-lightning-free',
  'opencode/minimax-m3.1-flash-free',
  'opencode/mimo-v2.6-flash-free',
  'opencode/flint-40b-free',
  'opencode/big-pickle',
  'opencode/nemotron-3.5-super-vl-free',
  'opencode/beam-free',
  'opencode/iceman-free',
  'opencode/longcat-2.5-free',
  'opencode/inkling-2-small-free',
  'opencode/deepseek-v4.1-flash-free',
];

const FALLBACK_FCC_MODELS = [
  'claude-3-5-sonnet',
  'gemini-2.5-pro',
  'nemotron-3-ultra-550b-a55b',
  'deepseek-v4.1-flash',
  'mistral-large-4-1t-a52b',
  'gemini-2.5-flash',
  'glm-5.3-flash',
  'minimax-m3.1-flash',
  'haiku',
];

export default function DispatchDrawer({
  isOpen,
  onClose,
  statusData,
  onDispatchSingle,
  onDispatchConcurrent,
  onDispatchSequential,
}) {
  if (!isOpen) return null;

  const [mode, setMode] = useState('single'); // 'single' | 'concurrent' | 'sequential'

  // Single task state
  const [singleTool, setSingleTool] = useState('opencode');
  const [singleModel, setSingleModel] = useState('opencode/glm-5.3-flash-free');
  const [singleEffort, setSingleEffort] = useState('medium');
  const [singlePrompt, setSinglePrompt] = useState('Viết hàm Python tối ưu thuật toán tìm kiếm nhị phân');
  const [singleTimeout, setSingleTimeout] = useState(120);
  const [singleCwd, setSingleCwd] = useState('d:\\Antigravitypj');

  // Concurrent / Sequential state
  const [multiTasks, setMultiTasks] = useState([
    {
      tool: 'opencode',
      model: 'opencode/glm-5.3-flash-free',
      effort: 'medium',
      prompt: 'Task 1: Tạo module toán học xử lý ma trận',
      timeout: 120,
    },
    {
      tool: 'free-claude-code',
      model: 'claude-3-5-sonnet',
      effort: 'low',
      prompt: 'Task 2: Viết test suite cho module toán học',
      timeout: 120,
    },
  ]);
  const [chainOutput, setChainOutput] = useState(true);

  const supportedModels = statusData?.supported_models || {};
  const availableModelsForSingle = (singleTool === 'opencode'
    ? supportedModels.opencode || FALLBACK_OPENCODE_MODELS
    : supportedModels[singleTool] || FALLBACK_FCC_MODELS) || [];
  const supportedEfforts = statusData?.supported_efforts || ['none', 'low', 'medium', 'high', 'max'];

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
    onClose();
  };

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
    onClose();
  };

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
    onClose();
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
    if (field === 'tool') {
      updated[index].model = supportedModels[value]?.[0] || '';
    }
    setMultiTasks(updated);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-[#090d16] border-l border-slate-800 shadow-2xl h-full flex flex-col justify-between overflow-hidden">
        {/* Drawer Header */}
        <div className="h-16 px-6 border-b border-slate-800 flex items-center justify-between shrink-0 select-none bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-800 flex items-center justify-center text-cyan-400">
              <Play className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white font-sans">DISPATCH CONTROL</h3>
              <p className="text-[11px] text-slate-500 font-mono">Launch Tasks to OpenCode & Free Claude Code</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body Form */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Mode Selector Tabs */}
          <div className="flex p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono">
            <button
              onClick={() => setMode('single')}
              className={`flex-1 py-2 rounded-lg transition font-bold flex items-center justify-center gap-1.5 ${
                mode === 'single'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Single</span>
            </button>
            <button
              onClick={() => setMode('concurrent')}
              className={`flex-1 py-2 rounded-lg transition font-bold flex items-center justify-center gap-1.5 ${
                mode === 'concurrent'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Concurrent</span>
            </button>
            <button
              onClick={() => setMode('sequential')}
              className={`flex-1 py-2 rounded-lg transition font-bold flex items-center justify-center gap-1.5 ${
                mode === 'sequential'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Sequential</span>
            </button>
          </div>

          {/* Single Form */}
          {mode === 'single' && (
            <form id="dispatchForm" onSubmit={handleSingleSubmit} className="space-y-4 text-xs font-sans">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5 font-mono">Target Agent</label>
                  <select
                    value={singleTool}
                    onChange={(e) => {
                      const newT = e.target.value;
                      setSingleTool(newT);
                      setSingleModel(supportedModels[newT]?.[0] || '');
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-white font-mono focus:outline-none focus:border-cyan-500"
                  >
                    <option value="opencode">OpenCode (v2.2.5)</option>
                    <option value="free-claude-code">Free Claude Code (v6.16.18)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-medium mb-1.5 font-mono">Model (Dynamic)</label>
                  <select
                    value={singleModel || availableModelsForSingle[0] || ''}
                    onChange={(e) => setSingleModel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-white font-mono focus:outline-none focus:border-cyan-500"
                  >
                    {availableModelsForSingle.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-slate-400 font-medium font-mono">Reasoning Effort / Effect</label>
                  <span className="text-[11px] font-mono text-cyan-400 font-bold uppercase">{singleEffort}</span>
                </div>
                <div className="flex p-1 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono">
                  {supportedEfforts.map((eff) => (
                    <button
                      key={eff}
                      type="button"
                      onClick={() => setSingleEffort(eff)}
                      className={`flex-1 py-1.5 rounded-lg capitalize transition text-center ${
                        singleEffort === eff
                          ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-800'
                          : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {eff}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1.5 font-mono">
                  Prompt Instructions <span className="text-slate-500 font-normal">(Ctrl+Enter to dispatch)</span>
                </label>
                <textarea
                  rows={6}
                  value={singlePrompt}
                  onChange={(e) => setSinglePrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.ctrlKey && e.key === 'Enter') handleSingleSubmit(e);
                  }}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 font-mono text-xs leading-relaxed focus:outline-none focus:border-cyan-500"
                  placeholder="Nhập yêu cầu thực thi..."
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5 font-mono">Timeout (s)</label>
                  <input
                    type="number"
                    value={singleTimeout}
                    onChange={(e) => setSingleTimeout(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1.5 font-mono">Working Dir</label>
                  <input
                    type="text"
                    value={singleCwd}
                    onChange={(e) => setSingleCwd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            </form>
          )}

          {/* Concurrent & Sequential Form */}
          {(mode === 'concurrent' || mode === 'sequential') && (
            <form
              id="dispatchMultiForm"
              onSubmit={mode === 'concurrent' ? handleConcurrentSubmit : handleSequentialSubmit}
              className="space-y-4 text-xs font-sans"
            >
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-mono font-medium">
                  {mode === 'concurrent' ? 'Parallel Tasks List' : 'Pipeline Steps'} ({multiTasks.length})
                </span>
                <button
                  type="button"
                  onClick={addMultiTask}
                  className="px-2.5 py-1 rounded-lg bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-800 font-mono text-[11px] flex items-center gap-1 transition"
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
                    className="rounded text-cyan-500"
                  />
                  <span>Chain Output (chuyển kết quả bước trước làm ngữ cảnh bước sau)</span>
                </label>
              )}

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {multiTasks.map((t, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-cyan-400 font-bold text-[11px]">Node #{idx + 1}</span>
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

                    <div className="grid grid-cols-2 gap-2 font-mono">
                      <select
                        value={t.tool}
                        onChange={(e) => updateMultiTask(idx, 'tool', e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs"
                      >
                        <option value="opencode">OpenCode</option>
                        <option value="free-claude-code">Free Claude Code</option>
                      </select>

                      <select
                        value={t.model || supportedModels[t.tool]?.[0] || ''}
                        onChange={(e) => updateMultiTask(idx, 'model', e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs"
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
                      placeholder="Nội dung prompt..."
                      className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 font-mono text-xs leading-relaxed"
                      required
                    />
                  </div>
                ))}
              </div>
            </form>
          )}
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/60 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-mono transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={mode === 'single' ? 'dispatchForm' : 'dispatchMultiForm'}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-bold text-xs tracking-wide transition flex items-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{mode === 'concurrent' ? 'Launch All Parallel' : mode === 'sequential' ? 'Launch Pipeline' : 'Dispatch Task'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
