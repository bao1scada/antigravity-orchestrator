import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Terminal,
  Copy,
  Check,
  ArrowDownCircle,
  RotateCcw,
  Ban,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Search,
  Download,
  ZoomIn,
  ZoomOut,
  X,
  FileDown,
  Wrench,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Folder,
} from 'lucide-react';
import { formatAnsiLine, groupLogsWithThinking, stripAnsi } from '../utils/ansi';

export default function MultiTerminalSplitView({
  terminalPanes, // Array of { id, title, tool, model, effort, prompt, cwd, timeout, status, modelState, logs }
  onCancelTask,
  onClearPane,
}) {
  if (!terminalPanes || terminalPanes.length === 0) {
    return (
      <div className="flex-1 rounded-2xl bg-[#070b14]/90 backdrop-blur-md border border-slate-800/80 p-8 flex flex-col items-center justify-center text-slate-500 space-y-3 select-none min-h-[440px] shadow-2xl relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px] opacity-30 pointer-events-none" />
        <div className="w-12 h-12 rounded-2xl bg-cyan-950/40 border border-cyan-800/40 flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-500/10">
          <Terminal className="w-6 h-6" />
        </div>
        <div className="text-center">
          <p className="text-xs font-mono font-bold text-slate-300">No Active Terminal Session</p>
          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
            Logs, streaming stdout/stderr, and agent thought-chains will render here automatically.
          </p>
        </div>
      </div>
    );
  }

  // Multi-terminal grid layout: 1 pane = full, 2 panes = 2 cols, 3+ = grid-cols-3
  const gridClass =
    terminalPanes.length === 1
      ? 'grid-cols-1'
      : terminalPanes.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-3';

  return (
    <div className={`grid ${gridClass} gap-4 flex-1 min-h-[500px] items-stretch`}>
      {terminalPanes.map((pane) => (
        <TerminalSinglePane
          key={pane.id}
          pane={pane}
          onCancelTask={onCancelTask}
          onClearPane={onClearPane}
        />
      ))}
    </div>
  );
}

function TerminalSinglePane({ pane, onCancelTask, onClearPane }) {
  const terminalEndRef = useRef(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [fontSizeIndex, setFontSizeIndex] = useState(1); // 0: 10px, 1: 11px, 2: 12px, 3: 13px, 4: 14px

  // Manual toggle state for thinking accordions: { [blockId]: boolean }
  const [thinkingToggles, setThinkingToggles] = useState({});

  const fontSizes = ['text-[10px]', 'text-[11px]', 'text-xs', 'text-[13px]', 'text-sm'];
  const currentFontSize = fontSizes[fontSizeIndex] || 'text-xs';

  const logs = pane.logs || [];
  const modelState = pane.modelState || {};
  const isRunning = pane.status === 'running';

  // Filter logs if searching
  const displayedLogs = useMemo(() => {
    if (!searchTerm.trim()) return logs;
    const query = searchTerm.toLowerCase();
    return logs.filter((l) => {
      const text = typeof l === 'string' ? l : l.text || '';
      return stripAnsi(text).toLowerCase().includes(query);
    });
  }, [logs, searchTerm]);

  const grouped = useMemo(() => groupLogsWithThinking(displayedLogs), [displayedLogs]);

  useEffect(() => {
    if (autoScroll && terminalEndRef.current && !searchTerm) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll, searchTerm]);

  // Copy raw logs to clipboard
  const handleCopy = () => {
    const rawText = logs.map((l) => (typeof l === 'string' ? l : l.text || '')).join('\n');
    navigator.clipboard.writeText(rawText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Export pane log as file download (.log)
  const handleExportPaneLog = () => {
    const rawText = logs.map((l) => (typeof l === 'string' ? l : l.text || '')).join('\n');
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `terminal-${pane.id}-${pane.tool || 'agent'}.log`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setExported(true);
    setTimeout(() => setExported(false), 2000);
  };

  const toggleThinkingBlock = (blockId) => {
    setThinkingToggles((prev) => ({
      ...prev,
      [blockId]: !prev[blockId],
    }));
  };

  // Render Live Model Activity Badge in Header
  const renderActivityBadge = () => {
    if (isRunning) {
      if (modelState.state === 'thinking') {
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-950/90 text-purple-300 border border-purple-600/70 flex items-center gap-1.5 shadow-sm shadow-purple-500/20 animate-pulse">
            <span className="inline-block animate-spin text-[11px]">🧠</span>
            <span className="font-semibold">Thinking...</span>
          </span>
        );
      }
      if (modelState.state === 'tool_call') {
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-950/90 text-amber-300 border border-amber-600/70 flex items-center gap-1.5 shadow-sm shadow-amber-500/20">
            <Wrench className="w-2.5 h-2.5 text-amber-400 shrink-0" />
            <span className="font-semibold truncate max-w-[120px]">{modelState.detail || 'Tool Action'}</span>
          </span>
        );
      }
      if (modelState.state === 'fallback') {
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-orange-950/90 text-orange-300 border border-orange-600/70 flex items-center gap-1.5 shadow-sm animate-pulse">
            <RefreshCw className="w-2.5 h-2.5 text-orange-400 animate-spin shrink-0" />
            <span className="font-semibold truncate max-w-[120px]">Fallback: {modelState.to_model || 'retry'}</span>
          </span>
        );
      }
      if (modelState.state === 'generating') {
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-950/90 text-emerald-300 border border-emerald-600/70 flex items-center gap-1.5 shadow-sm">
            <Sparkles className="w-2.5 h-2.5 text-emerald-400 animate-pulse shrink-0" />
            <span className="font-semibold">Generating...</span>
          </span>
        );
      }
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-950/80 text-cyan-300 border border-cyan-800 flex items-center gap-1 shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping"></span>
          <span>Running</span>
        </span>
      );
    }

    if (pane.status === 'success') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-950/70 text-emerald-300 border border-emerald-800/80 flex items-center gap-1">
          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
          <span>Success</span>
        </span>
      );
    }

    if (pane.status === 'error' || pane.status === 'timeout') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-950/70 text-rose-300 border border-rose-800/80 flex items-center gap-1">
          <AlertTriangle className="w-2.5 h-2.5 text-rose-400" />
          <span>{pane.status.toUpperCase()}</span>
        </span>
      );
    }

    if (pane.status === 'cancelled') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-900 text-slate-400 border border-slate-800 flex items-center gap-1">
          <Ban className="w-2.5 h-2.5 text-slate-500" />
          <span>Cancelled</span>
        </span>
      );
    }

    return null;
  };

  return (
    <div className="flex flex-col rounded-2xl bg-[#0B0F19] border border-slate-800 shadow-2xl overflow-hidden h-[540px] transition duration-200">
      {/* 1. Terminal Title Bar */}
      <div className="h-10 px-3.5 bg-slate-950/90 backdrop-blur-md border-b border-slate-800 flex items-center justify-between shrink-0 select-none">
        <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
          {/* OS Dot controls */}
          <div className="flex gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block shadow-sm shadow-rose-500/30"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block shadow-sm shadow-amber-500/30"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block shadow-sm shadow-emerald-500/30"></span>
          </div>

          <div className="flex items-center gap-2 truncate ml-1.5">
            <span className="font-mono text-xs font-bold text-white truncate">
              {pane.title || pane.tool || 'Terminal'}
            </span>
            <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/80 px-1.5 py-0.2 rounded border border-cyan-800/80 truncate">
              {pane.id}
            </span>
            {pane.model && (
              <span className="hidden sm:inline-block text-[10px] font-mono text-slate-400 truncate" title={pane.model}>
                {pane.model.split('/').pop()}
              </span>
            )}
          </div>

          {/* Dynamic Model Activity Badge */}
          <div className="shrink-0 ml-1">
            {renderActivityBadge()}
          </div>
        </div>

        {/* Action Controls & Search Trigger */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Kill task button if running */}
          {isRunning && (
            <button
              onClick={() => onCancelTask(pane.id)}
              className="px-2 py-0.5 rounded-md bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800 text-[10px] font-mono flex items-center gap-1 transition shadow-sm"
              title="Terminate process tree"
            >
              <Ban className="w-2.5 h-2.5" />
              <span>Kill</span>
            </button>
          )}

          {/* Search Toggle */}
          <button
            onClick={() => {
              setShowSearch(!showSearch);
              if (showSearch) setSearchTerm('');
            }}
            className={`p-1.5 rounded-lg transition ${
              showSearch || searchTerm ? 'text-cyan-400 bg-cyan-950/80 border border-cyan-800/80' : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Search / Filter terminal logs"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Font Zoom Controls */}
          <div className="flex items-center bg-slate-900/80 border border-slate-800 rounded-lg px-0.5">
            <button
              onClick={() => setFontSizeIndex((prev) => Math.max(0, prev - 1))}
              disabled={fontSizeIndex === 0}
              className="px-1 py-1 text-[10px] font-mono font-bold text-slate-400 hover:text-white disabled:opacity-30 transition"
              title="Decrease font size"
            >
              A-
            </button>
            <span className="text-[9px] text-slate-600 font-mono px-0.5">|</span>
            <button
              onClick={() => setFontSizeIndex((prev) => Math.min(fontSizes.length - 1, prev + 1))}
              disabled={fontSizeIndex === fontSizes.length - 1}
              className="px-1 py-1 text-[10px] font-mono font-bold text-slate-400 hover:text-white disabled:opacity-30 transition"
              title="Increase font size"
            >
              A+
            </button>
          </div>

          {/* Auto-scroll toggle */}
          <button
            onClick={() => setAutoScroll(!autoScroll)}
            className={`p-1.5 rounded-lg transition ${
              autoScroll ? 'text-cyan-400 bg-cyan-950/60' : 'text-slate-500 hover:text-slate-300'
            }`}
            title="Toggle Auto-Scroll"
          >
            <ArrowDownCircle className="w-3.5 h-3.5" />
          </button>

          {/* Copy logs */}
          <button
            onClick={handleCopy}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-900 transition"
            title="Copy all lines"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          {/* Export Pane Log */}
          <button
            onClick={handleExportPaneLog}
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-900 transition"
            title="Export Pane Log (.log file)"
          >
            {exported ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <FileDown className="w-3.5 h-3.5" />}
          </button>

          {/* Clear pane */}
          <button
            onClick={() => onClearPane(pane.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-900 transition"
            title="Clear pane logs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2. Compact Expandable Prompt Bar (Top of Terminal Pane) */}
      {pane.prompt && (
        <div className="bg-slate-950/95 border-b border-slate-800/80 text-xs font-mono transition-all">
          <div className="px-3.5 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-hidden flex-1">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-950/90 px-1.5 py-0.5 rounded border border-cyan-800/70 shrink-0">
                PROMPT
              </span>
              <p className="text-slate-300 text-[11px] truncate flex-1 font-mono font-normal">
                {pane.prompt}
              </p>
            </div>

            {/* Metadata Pills: Effort, Timeout, CWD */}
            <div className="flex items-center gap-1.5 shrink-0">
              {pane.effort && (
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                  effort: <span className="text-slate-200">{pane.effort}</span>
                </span>
              )}
              {pane.timeout && (
                <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                  {pane.timeout}s
                </span>
              )}
              {pane.cwd && (
                <span
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 truncate max-w-[110px] hidden sm:inline-block"
                  title={pane.cwd}
                >
                  📁 {pane.cwd.split(/[\\/]/).pop()}
                </span>
              )}

              <button
                onClick={() => setPromptExpanded(!promptExpanded)}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition flex items-center gap-0.5 text-[10px]"
                title={promptExpanded ? 'Collapse prompt' : 'Expand full prompt'}
              >
                <span>{promptExpanded ? 'Hide' : 'View'}</span>
                {promptExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {/* Expanded Full Prompt Drawer */}
          {promptExpanded && (
            <div className="px-3.5 pb-2.5 pt-1 border-t border-slate-900 bg-slate-950 space-y-2 animate-in fade-in duration-150">
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 text-[11px] whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto selection:bg-cyan-500 selection:text-black">
                {pane.prompt}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="truncate max-w-[70%]">
                  Path: <strong className="text-slate-300 font-mono">{pane.cwd || 'workspace root'}</strong>
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(pane.prompt);
                    setPromptCopied(true);
                    setTimeout(() => setPromptCopied(false), 2000);
                  }}
                  className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-mono py-0.5 px-1.5 rounded hover:bg-slate-800 transition"
                >
                  {promptCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{promptCopied ? 'Copied' : 'Copy Full Prompt'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Inline Search Filter Bar (if activated) */}
      {showSearch && (
        <div className="px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 animate-in slide-in-from-top-2 duration-150">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-3 h-3 text-cyan-400 shrink-0" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter logs by keyword / regex..."
              autoFocus
              className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-xs text-slate-200 placeholder-slate-600 font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-slate-400 shrink-0">
              {displayedLogs.length} / {logs.length} lines
            </span>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="text-slate-500 hover:text-slate-300"
                title="Clear filter"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4. Terminal Output Body with ANSI decode, Auto-Folding Thinking & Tool Cards */}
      <div
        className={`flex-1 p-3.5 font-mono ${currentFontSize} overflow-y-auto space-y-1 bg-[#020617] text-slate-300 selection:bg-cyan-500 selection:text-black`}
      >
        {grouped.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-600 text-[11px] select-none py-8">
            <Terminal className="w-8 h-8 opacity-20 mb-2" />
            <span>{searchTerm ? 'No output matches filter criteria' : 'Awaiting process output...'}</span>
          </div>
        ) : (
          grouped.map((item, idx) => {
            // A. Collapsible Thinking Accordion with Auto-Expand / Auto-Collapse
            if (item.type === 'thinking') {
              const blockId = item.id || `think_${idx}`;
              const isLastBlock = idx === grouped.length - 1;
              const isCurrentlyThinking = isRunning && modelState.state === 'thinking' && isLastBlock;

              // Rule: Auto-expand during thinking, auto-collapse when generating/completed unless manually toggled
              const hasManualToggle = thinkingToggles[blockId] !== undefined;
              const isOpen = hasManualToggle ? thinkingToggles[blockId] : isCurrentlyThinking;

              const durationLabel = modelState.duration
                ? `${modelState.duration}s`
                : isCurrentlyThinking
                ? 'in progress...'
                : '';

              return (
                <div
                  key={blockId}
                  className="rounded-xl border border-purple-500/20 bg-gradient-to-r from-purple-950/20 via-slate-900/90 to-slate-900/90 my-2 overflow-hidden shadow-sm transition"
                >
                  <button
                    type="button"
                    onClick={() => toggleThinkingBlock(blockId)}
                    className="w-full px-3 py-2 text-left cursor-pointer text-purple-300 font-semibold flex items-center justify-between select-none hover:bg-purple-950/30 transition"
                  >
                    <span className="flex items-center gap-2">
                      <span className={`inline-block ${isCurrentlyThinking ? 'animate-bounce text-sm' : ''}`}>🧠</span>
                      <span className="text-xs">
                        Agent Reasoning / Thinking Process {durationLabel && <span className="text-purple-400 font-mono font-normal">({durationLabel})</span>}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-purple-950/90 text-purple-300 border border-purple-700/80">
                        {item.lines.length} lines
                      </span>
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 text-purple-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-1 border-t border-purple-900/40 space-y-1 text-slate-400 max-h-60 overflow-y-auto">
                      {item.lines.map((l, lIdx) => (
                        <div key={lIdx} className="leading-relaxed whitespace-pre-wrap break-all text-[10.5px]">
                          {formatAnsiLine(l)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            // B. Visual Tool Call Card
            if (item.type === 'tool_call') {
              const cleanToolText = stripAnsi(item.text).replace(/^(tool|tool call|running tool|calling tool|action):\s*/i, '');
              return (
                <div
                  key={item.id || idx}
                  className="my-1.5 p-2.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-amber-200 font-mono text-[11px] flex items-center gap-2.5 shadow-sm"
                >
                  <span className="p-1.5 rounded-lg bg-amber-900/40 border border-amber-700/60 text-amber-400 shrink-0">
                    <Wrench className="w-3.5 h-3.5" />
                  </span>
                  <div className="flex-1 truncate">
                    <span className="text-amber-400 font-bold mr-1.5 uppercase tracking-wider text-[10px]">TOOL ACTION:</span>
                    <span className="text-amber-100 font-mono">{cleanToolText}</span>
                  </div>
                </div>
              );
            }

            // C. Regular Terminal Line with Line Number
            return (
              <div key={item.id || idx} className="leading-relaxed whitespace-pre-wrap break-all flex gap-2.5">
                <span className="text-slate-700 select-none text-[10px] w-6 shrink-0 text-right font-mono">
                  {idx + 1}
                </span>
                <div className="flex-1">
                  {formatAnsiLine(item.text)}
                </div>
              </div>
            );
          })
        )}
        <div ref={terminalEndRef} />
      </div>
    </div>
  );
}
