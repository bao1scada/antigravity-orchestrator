/**
 * Lightweight ANSI escape sequence parser and Folding Thinking block extractor
 * for Mission Control Terminal.
 */

const ANSI_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

export function stripAnsi(text) {
  if (!text) return '';
  return String(text).replace(ANSI_REGEX, '');
}

/**
 * Format raw terminal text into styled colored spans based on ANSI escape sequences.
 */
export function formatAnsiLine(line) {
  if (!line) return '';
  const clean = stripAnsi(line);
  let colorClass = 'text-slate-300';

  if (line.includes('[91m') || line.includes('[31m') || clean.toLowerCase().includes('error:') || clean.toLowerCase().includes('exception:')) {
    colorClass = 'text-red-400 font-medium';
  } else if (clean.startsWith('[AUTO-FALLBACK]')) {
    colorClass = 'text-amber-300 font-bold bg-amber-950/50 px-1.5 py-0.5 rounded border border-amber-700/60 inline-block';
  } else if (line.includes('[93m') || line.includes('[33m') || clean.toLowerCase().includes('warning:') || clean.toLowerCase().includes('warn:')) {
    colorClass = 'text-amber-300';
  } else if (line.includes('[92m') || line.includes('[32m') || clean.toLowerCase().includes('success') || clean.toLowerCase().includes('ok') || clean.includes('✓')) {
    colorClass = 'text-emerald-400';
  } else if (clean.toLowerCase().startsWith('tool:') || clean.toLowerCase().startsWith('tool call:') || clean.toLowerCase().startsWith('running tool:')) {
    colorClass = 'text-yellow-300 font-semibold';
  } else if (line.includes('[94m') || line.includes('[34m') || clean.startsWith('>') || clean.startsWith('===') || clean.startsWith('---')) {
    colorClass = 'text-cyan-400';
  } else if (clean.startsWith('$') || clean.startsWith('#')) {
    colorClass = 'text-indigo-300 font-bold';
  } else if (clean.startsWith('[STATUS]')) {
    colorClass = 'text-purple-400 font-semibold';
  } else if (clean.startsWith('[DISPATCH]')) {
    colorClass = 'text-cyan-300 font-semibold';
  }

  return <span className={colorClass}>{clean || '\u00A0'}</span>;
}

/**
 * Group raw terminal lines into regular output, tool actions, and collapsible Thinking Process blocks.
 */
export function groupLogsWithThinking(logs) {
  const result = [];
  let inThinkingBlock = false;
  let currentThinkingGroup = null;

  logs.forEach((item, index) => {
    const text = typeof item === 'string' ? item : item.text || '';
    const clean = stripAnsi(text).trim();
    const cleanLower = clean.toLowerCase();

    // Check for thinking start
    if (
      cleanLower.includes('<think>') ||
      cleanLower.includes('<thinking>') ||
      cleanLower.startsWith('thinking process:') ||
      cleanLower.startsWith('* thinking:')
    ) {
      inThinkingBlock = true;
      if (!currentThinkingGroup) {
        currentThinkingGroup = {
          type: 'thinking',
          id: `thinking_${index}`,
          lines: [text],
        };
      } else {
        currentThinkingGroup.lines.push(text);
      }
      return;
    }

    // Check for thinking end
    if (cleanLower.includes('</think>') || cleanLower.includes('</thinking>')) {
      if (currentThinkingGroup) {
        currentThinkingGroup.lines.push(text);
        result.push(currentThinkingGroup);
        currentThinkingGroup = null;
      }
      inThinkingBlock = false;
      return;
    }

    if (inThinkingBlock) {
      if (!currentThinkingGroup) {
        currentThinkingGroup = {
          type: 'thinking',
          id: `thinking_${index}`,
          lines: [],
        };
      }
      currentThinkingGroup.lines.push(text);
      return;
    }

    // Check for Tool Call line
    const isToolCall =
      cleanLower.startsWith('tool:') ||
      cleanLower.startsWith('tool call:') ||
      cleanLower.startsWith('running tool:') ||
      cleanLower.startsWith('calling tool:') ||
      cleanLower.startsWith('action:');

    if (isToolCall) {
      if (currentThinkingGroup) {
        result.push(currentThinkingGroup);
        currentThinkingGroup = null;
      }
      result.push({
        type: 'tool_call',
        id: `tool_${index}`,
        text: text,
      });
      return;
    }

    if (currentThinkingGroup) {
      result.push(currentThinkingGroup);
      currentThinkingGroup = null;
    }

    result.push({
      type: 'line',
      id: `line_${index}`,
      text: text,
    });
  });

  if (currentThinkingGroup) {
    result.push(currentThinkingGroup);
  }

  return result;
}
