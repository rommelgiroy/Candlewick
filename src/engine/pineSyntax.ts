// Pine Script v5 syntax highlighter outputting safe HTML-escaped spans

const KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'in',
  'to',
  'by',
  'while',
  'switch',
  'var',
  'varip',
  'const',
  'and',
  'or',
  'not',
  'break',
  'continue',
  'return',
  'export',
  'import',
  'as',
  'type',
  'enum',
  'method',
  'int',
  'float',
  'bool',
  'string',
  'color',
  'series',
  'simple',
]);

const BOOLEANS = new Set(['true', 'false', 'na']);

const BUILTINS = new Set([
  'open',
  'high',
  'low',
  'close',
  'volume',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
  'time',
  'time_close',
  'bar_index',
  'last_bar_index',
  'syminfo',
  'timeframe',
  'strategy',
  'ta',
  'math',
  'input',
  'color',
  'shape',
  'location',
  'size',
  'hline',
  'plot',
  'barstate',
  'str',
  'array',
  'map',
  'matrix',
  'request',
  'runtime',
  'log',
]);

const FUNCTIONS = new Set([
  'strategy',
  'indicator',
  'plot',
  'plotshape',
  'plotchar',
  'hline',
  'bgcolor',
  'barcolor',
  'fill',
  'na',
  'nz',
  'fixnan',
  'alert',
  'alertcondition',
  'int',
  'float',
  'bool',
  'string',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function highlightPineLine(line: string): string {
  let out = '';
  let i = 0;
  const len = line.length;

  while (i < len) {
    const ch = line[i];

    // Single-line comment
    if (ch === '/' && line[i + 1] === '/') {
      out += `<span class="pine-comment">${escapeHtml(line.slice(i))}</span>`;
      break;
    }

    // String literals ("..." or '...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += `<span class="pine-string">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Hex color literal #RRGGBB or #RRGGBBAA
    if (ch === '#' && /[0-9a-fA-F]/.test(line[i + 1] || '')) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-F]/.test(line[j])) j++;
      const hex = line.slice(i, j);
      out += `<span class="pine-number">${escapeHtml(hex)}</span>`;
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < len && /[0-9._]/.test(line[j])) j++;
      out += `<span class="pine-number">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Identifiers and dotted namespace calls (e.g. ta.ema, strategy.entry)
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < len && /[a-zA-Z0-9_.]/.test(line[j])) j++;
      const word = line.slice(i, j);
      // Trim trailing dot if any
      const cleanWord = word.endsWith('.') ? word.slice(0, -1) : word;
      const trailingDot = word.endsWith('.') ? '.' : '';

      // Peek next non-space char to detect function calls
      let k = j;
      while (k < len && line[k] === ' ') k++;
      const isCall = line[k] === '(';

      if (cleanWord.includes('.')) {
        const parts = cleanWord.split('.');
        const head = parts[0];
        const tail = parts.slice(1).join('.');
        const headClass = BUILTINS.has(head) ? 'pine-builtin' : '';
        const tailClass = isCall ? 'pine-func' : 'pine-builtin';
        out += `<span class="${headClass}">${escapeHtml(head)}</span>.<span class="${tailClass}">${escapeHtml(tail)}</span>${trailingDot}`;
      } else if (KEYWORDS.has(cleanWord)) {
        out += `<span class="pine-keyword">${escapeHtml(cleanWord)}</span>${trailingDot}`;
      } else if (BOOLEANS.has(cleanWord)) {
        out += `<span class="pine-bool">${escapeHtml(cleanWord)}</span>${trailingDot}`;
      } else if (BUILTINS.has(cleanWord) && !isCall) {
        out += `<span class="pine-builtin">${escapeHtml(cleanWord)}</span>${trailingDot}`;
      } else if (FUNCTIONS.has(cleanWord) || isCall) {
        out += `<span class="pine-func">${escapeHtml(cleanWord)}</span>${trailingDot}`;
      } else {
        out += escapeHtml(cleanWord) + trailingDot;
      }
      i = j;
      continue;
    }

    // Operators / arrow
    if (/[=<>!+\-*/%?:[\](),]/.test(ch)) {
      let j = i;
      while (j < len && /[=<>!+\-*/%?:]/.test(line[j])) j++;
      if (j === i) j = i + 1;
      out += `<span class="pine-operator">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    out += escapeHtml(ch);
    i += 1;
  }

  return out;
}

export function highlightPineCode(code: string): string {
  const lines = code.split('\n');
  return lines.map((line) => highlightPineLine(line)).join('\n');
}
