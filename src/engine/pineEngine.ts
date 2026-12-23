import type {
  BacktestMetrics,
  BacktestResult,
  BgColorEvent,
  DiagnosticMessage,
  EquityPoint,
  HLineDef,
  OHLCVBar,
  PineBoxDef,
  PineFillDef,
  PineInputDef,
  PineInputOverrides,
  PineLabelDef,
  PineLineDef,
  PineLineFillDef,
  PinePolylineDef,
  PinePolylinePoint,
  PlotSeries,
  PlotShapeDef,
  StrategyConfig,
  SweepPoint,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import { computeBacktestMetrics } from './metrics';
import {
  AtrState,
  BarsSinceState,
  CrossState,
  CumState,
  DmiState,
  EmaState,
  isNa,
  MacdState,
  MfiState,
  ObvState,
  RmaState,
  RollingWindowState,
  RsiState,
  stepAtr,
  stepCci,
  stepChange,
  stepCross,
  stepDmi,
  stepEma,
  stepFalling,
  stepHighest,
  stepLinreg,
  stepLowest,
  stepMacd,
  stepMedian,
  stepMfi,
  stepObv,
  stepPercentRank,
  stepRising,
  stepRma,
  stepRoc,
  stepRsi,
  stepSma,
  stepStdev,
  stepSupertrend,
  stepTr,
  stepVwma,
  stepWma,
  SupertrendState,
  ValueWhenState,
  VwapState,
} from './taLib';

// ---------------------------------------------------------------------------
// 1. Lexer (Indentation-Aware Pine Script v5 Tokenizer)
// ---------------------------------------------------------------------------

type TokType =
  | 'NUMBER'
  | 'STRING'
  | 'IDENT'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'COLON'
  | 'QUESTION'
  | 'ARROW'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF';

interface Token {
  type: TokType;
  value: string;
  line: number;
  col: number;
}

class PineSyntaxError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col = 1) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', ':=', '+=', '-=', '*=', '/=', '%=', '=>']);
const CONTINUATION_OPS = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=', '=', ':=', '+=', '-=', '*=', '/=', '%=']);

function tokenize(source: string): Token[] {
  const normalized = source
    .replace(/^\uFEFF/, '')
    .replace(/\uFEFF/g, '')
    .replace(/[\u200B\u200C\u200D]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2212/g, '-');
  const rawLines = normalized.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const tokens: Token[] = [];
  const indentStack: number[] = [0];
  let parenDepth = 0;
  let inBlockComment = false;
  let continuingLine = false;

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    const raw = rawLines[lineIdx];

    // Strip block comments and check indentation
    let i = 0;
    let leadingSpaces = 0;
    let foundCode = false;

    while (i < raw.length) {
      if (inBlockComment) {
        if (raw[i] === '*' && raw[i + 1] === '/') {
          inBlockComment = false;
          i += 2;
        } else {
          i += 1;
        }
        continue;
      }
      if (raw[i] === '/' && raw[i + 1] === '*') {
        inBlockComment = true;
        i += 2;
        continue;
      }
      if (raw[i] === '/' && raw[i + 1] === '/') {
        break;
      }
      if (raw[i] === ' ') {
        leadingSpaces += 1;
        i += 1;
        continue;
      }
      if (raw[i] === '\t') {
        leadingSpaces += 4;
        i += 1;
        continue;
      }
      foundCode = true;
      break;
    }

    if (!foundCode) continue;

    // Emit INDENT / DEDENT only at top-level delimiter depth (and not on operator continuations)
    if (parenDepth === 0 && !continuingLine) {
      const top = indentStack[indentStack.length - 1];
      if (leadingSpaces > top) {
        indentStack.push(leadingSpaces);
        tokens.push({ type: 'INDENT', value: '', line: lineNum, col: 1 });
      } else if (leadingSpaces < top) {
        while (indentStack.length > 1 && leadingSpaces < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', value: '', line: lineNum, col: 1 });
        }
      }
    }

    const lineStartTokenLen = tokens.length;

    // Tokenize remainder of the line
    while (i < raw.length) {
      const ch = raw[i];

      if (inBlockComment) {
        if (ch === '*' && raw[i + 1] === '/') {
          inBlockComment = false;
          i += 2;
        } else {
          i += 1;
        }
        continue;
      }

      if (ch === ' ' || ch === '\t') {
        i += 1;
        continue;
      }

      if (ch === '/' && raw[i + 1] === '/') {
        break;
      }

      if (ch === '/' && raw[i + 1] === '*') {
        inBlockComment = true;
        i += 2;
        continue;
      }

      const col = i + 1;

      // String literal
      if (ch === '"' || ch === "'") {
        const quote = ch;
        let j = i + 1;
        let str = '';
        while (j < raw.length) {
          if (raw[j] === '\\' && j + 1 < raw.length) {
            const next = raw[j + 1];
            str += next === 'n' ? '\n' : next === 't' ? '\t' : next === 'r' ? '\r' : next;
            j += 2;
            continue;
          }
          if (raw[j] === quote) {
            j += 1;
            break;
          }
          str += raw[j];
          j += 1;
        }
        tokens.push({ type: 'STRING', value: str, line: lineNum, col });
        i = j;
        continue;
      }

      // Hex color literal #RRGGBB or #RRGGBBAA
      if (ch === '#' && /[0-9a-fA-F]/.test(raw[i + 1] || '')) {
        let j = i + 1;
        while (j < raw.length && /[0-9a-fA-F]/.test(raw[j])) j++;
        tokens.push({ type: 'STRING', value: raw.slice(i, j), line: lineNum, col });
        i = j;
        continue;
      }

      // Number literal
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(raw[i + 1] || ''))) {
        let j = i;
        while (j < raw.length && /[0-9._]/.test(raw[j])) j++;
        if (raw[j] === 'e' || raw[j] === 'E') {
          j += 1;
          if (raw[j] === '+' || raw[j] === '-') j += 1;
          while (j < raw.length && /[0-9]/.test(raw[j])) j++;
        }
        tokens.push({
          type: 'NUMBER',
          value: raw.slice(i, j).replace(/_/g, ''),
          line: lineNum,
          col,
        });
        i = j;
        continue;
      }

      // Identifier (supports dotted access in parser via MemberExpr or flat IDENT)
      if (/[a-zA-Z_]/.test(ch)) {
        let j = i;
        while (j < raw.length && /[a-zA-Z0-9_]/.test(raw[j])) j++;
        tokens.push({ type: 'IDENT', value: raw.slice(i, j), line: lineNum, col });
        i = j;
        continue;
      }

      // Delimiters
      if (ch === '(') {
        parenDepth += 1;
        tokens.push({ type: 'LPAREN', value: '(', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        tokens.push({ type: 'RPAREN', value: ')', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === '[') {
        parenDepth += 1;
        tokens.push({ type: 'LBRACKET', value: '[', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === ']') {
        parenDepth = Math.max(0, parenDepth - 1);
        tokens.push({ type: 'RBRACKET', value: ']', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === ',') {
        tokens.push({ type: 'COMMA', value: ',', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === '?') {
        tokens.push({ type: 'QUESTION', value: '?', line: lineNum, col });
        i += 1;
        continue;
      }
      if (ch === ':' && raw[i + 1] !== '=') {
        tokens.push({ type: 'COLON', value: ':', line: lineNum, col });
        i += 1;
        continue;
      }

      // Operators
      const two = raw.slice(i, i + 2);
      if (TWO_CHAR_OPS.has(two)) {
        if (two === '=>') {
          tokens.push({ type: 'ARROW', value: '=>', line: lineNum, col });
        } else {
          tokens.push({ type: 'OP', value: two, line: lineNum, col });
        }
        i += 2;
        continue;
      }

      if ('=<>!+-*/%.'.includes(ch)) {
        tokens.push({ type: 'OP', value: ch, line: lineNum, col });
        i += 1;
        continue;
      }

      if (ch === ';') {
        if (parenDepth === 0 && tokens.length > 0 && tokens[tokens.length - 1].type !== 'NEWLINE') {
          tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col });
        }
        i += 1;
        continue;
      }

      throw new PineSyntaxError(`Unexpected character '${ch}'`, lineNum, col);
    }

    if (parenDepth === 0 && tokens.length > lineStartTokenLen) {
      const lastTok = tokens[tokens.length - 1];
      const endsWithContinuation =
        (lastTok.type === 'OP' && CONTINUATION_OPS.has(lastTok.value)) ||
        lastTok.type === 'COMMA' ||
        lastTok.type === 'QUESTION' ||
        lastTok.type === 'COLON' ||
        (lastTok.type === 'IDENT' && (lastTok.value === 'and' || lastTok.value === 'or'));

      if (endsWithContinuation) {
        continuingLine = true;
      } else {
        continuingLine = false;
        if (lastTok.type !== 'NEWLINE') {
          tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col: raw.length + 1 });
        }
      }
    } else if (parenDepth === 0) {
      continuingLine = false;
    }
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: rawLines.length, col: 1 });
  }

  tokens.push({ type: 'EOF', value: '', line: rawLines.length, col: 1 });
  return tokens;
}

// ---------------------------------------------------------------------------
// 2. AST & Recursive Descent Parser
// ---------------------------------------------------------------------------

type Expr =
  | { kind: 'num'; value: number; line: number }
  | { kind: 'str'; value: string; line: number }
  | { kind: 'bool'; value: boolean; line: number }
  | { kind: 'na'; line: number }
  | { kind: 'ident'; name: string; line: number }
  | { kind: 'unary'; op: string; expr: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { kind: 'ternary'; cond: Expr; thenExpr: Expr; elseExpr: Expr; line: number }
  | { kind: 'index'; target: Expr; index: Expr; line: number }
  | { kind: 'field'; target: Expr; field: string; line: number }
  | { kind: 'methodCall'; target: Expr; method: string; args: CallArg[]; callId: number; line: number }
  | { kind: 'call'; callId: number; name: string; args: CallArg[]; line: number }
  | { kind: 'tuple'; items: Expr[]; line: number }
  | { kind: 'ifexpr'; branches: Array<{ cond: Expr; body: Stmt[] }>; elseBody: Stmt[]; line: number }
  | { kind: 'switch'; subject?: Expr; cases: Array<{ cond?: Expr; body: Stmt[] }>; line: number };

interface CallArg {
  name?: string;
  expr: Expr;
}

type Stmt =
  | { kind: 'assign'; isVar: boolean; isReassign: boolean; target: string; op: string; expr: Expr; line: number }
  | { kind: 'tupleAssign'; targets: string[]; expr: Expr; line: number }
  | { kind: 'expr'; expr: Expr; line: number }
  | { kind: 'if'; branches: Array<{ cond: Expr; body: Stmt[] }>; elseBody: Stmt[]; line: number }
  | { kind: 'switch'; subject?: Expr; cases: Array<{ cond?: Expr; body: Stmt[] }>; line: number }
  | { kind: 'for'; varName: string; start: Expr; end: Expr; step?: Expr; body: Stmt[]; line: number }
  | { kind: 'forIn'; indexVar?: string; valueVar: string; iterable: Expr; body: Stmt[]; line: number }
  | { kind: 'enumDef'; name: string; members: string[]; line: number }
  | { kind: 'typeDef'; name: string; fields: Array<{ name: string; defaultExpr?: Expr }>; line: number }
  | { kind: 'funcDef'; name: string; params: string[]; defaults: Array<Expr | undefined>; isMethod?: boolean; body: Stmt[]; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number };

const PARAM_SCOPE_QUALIFIERS = new Set(['series', 'simple', 'const', 'input']);

class Parser {
  private tokens: Token[];
  private pos = 0;
  private nextCallId = 1;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const t = this.peek();
    this.pos = Math.min(this.pos + 1, this.tokens.length - 1);
    return t;
  }

  private skipNewlines(): void {
    while (this.peek().type === 'NEWLINE') {
      this.advance();
    }
  }

  private expect(type: TokType, value?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new PineSyntaxError(
        `Expected ${value ?? type}, found '${t.value || t.type}'`,
        t.line,
        t.col
      );
    }
    return this.advance();
  }

  parseProgram(): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'EOF') {
      if (this.peek().type === 'DEDENT') {
        this.advance();
        this.skipNewlines();
        continue;
      }
      if (this.peek().type === 'INDENT') {
        this.advance();
        continue;
      }
      stmts.push(this.parseStmt());
      this.skipNewlines();
    }
    return stmts;
  }

  private parseBlock(): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipNewlines();
    if (this.peek().type === 'INDENT') {
      this.advance();
      this.skipNewlines();
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
        stmts.push(this.parseStmt());
        this.skipNewlines();
      }
      if (this.peek().type === 'DEDENT') this.advance();
      return stmts;
    }
    // Single inline statement
    if (this.peek().type !== 'EOF' && this.peek().type !== 'DEDENT') {
      stmts.push(this.parseStmt());
    }
    return stmts;
  }

  private matchGenericTypeArgs(offset = 0): number {
    if (this.peek(offset).type !== 'OP' || this.peek(offset).value !== '<') return -1;
    let k = offset + 1;
    let depth = 1;
    while (depth > 0) {
      const t = this.peek(k);
      if (t.type === 'EOF' || t.type === 'NEWLINE') return -1;
      if (t.type === 'OP' && t.value === '<') {
        depth += 1;
      } else if (t.type === 'OP' && t.value === '>') {
        depth -= 1;
      } else if (
        t.type === 'IDENT' ||
        t.type === 'COMMA' ||
        t.type === 'LBRACKET' ||
        t.type === 'RBRACKET' ||
        (t.type === 'OP' && t.value === '.')
      ) {
        // valid token inside generic type argument list
      } else {
        return -1;
      }
      k += 1;
    }
    return k;
  }

  private matchTypePrefixLength(): number {
    let k = 0;
    while (
      this.peek(k).type === 'IDENT' &&
      PARAM_SCOPE_QUALIFIERS.has(this.peek(k).value) &&
      this.peek(k + 1).type === 'IDENT'
    ) {
      k += 1;
    }

    if (this.peek(k).type !== 'IDENT') return k;

    let tEnd = k + 1;
    while (
      this.peek(tEnd).type === 'OP' &&
      this.peek(tEnd).value === '.' &&
      this.peek(tEnd + 1).type === 'IDENT'
    ) {
      tEnd += 2;
    }
    const genEnd = this.matchGenericTypeArgs(tEnd);
    if (genEnd > 0) {
      tEnd = genEnd;
    }
    if (this.peek(tEnd).type === 'LBRACKET' && this.peek(tEnd + 1).type === 'RBRACKET') {
      tEnd += 2;
    }

    return this.peek(tEnd).type === 'IDENT' ? tEnd : k;
  }

  private skipTypePrefix(): void {
    const len = this.matchTypePrefixLength();
    for (let i = 0; i < len; i++) {
      this.advance();
    }
  }

  private isFunctionDefLookahead(): boolean {
    let k = 0;
    if (
      this.peek(k).type === 'IDENT' &&
      (this.peek(k).value === 'export' || this.peek(k).value === 'method')
    ) {
      k += 1;
    }
    if (this.peek(k).type !== 'IDENT') return false;
    k += 1;
    if (this.peek(k).type !== 'LPAREN') return false;
    let depth = 1;
    k += 1;
    while (depth > 0 && this.peek(k).type !== 'EOF') {
      if (this.peek(k).type === 'LPAREN') depth += 1;
      else if (this.peek(k).type === 'RPAREN') depth -= 1;
      k += 1;
    }
    return this.peek(k).type === 'ARROW';
  }

  private parseStmt(): Stmt {
    const tok = this.peek();

    if (tok.type === 'IDENT' && tok.value === 'if') {
      return this.parseIfStmt();
    }
    if (tok.type === 'IDENT' && tok.value === 'switch') {
      return this.parseSwitchStmt();
    }
    if (tok.type === 'IDENT' && tok.value === 'enum') {
      return this.parseEnumStmt();
    }
    if (
      (tok.type === 'IDENT' && tok.value === 'type') ||
      (tok.type === 'IDENT' &&
        tok.value === 'export' &&
        this.peek(1).type === 'IDENT' &&
        this.peek(1).value === 'type')
    ) {
      return this.parseTypeStmt();
    }
    if (tok.type === 'IDENT' && tok.value === 'for') {
      return this.parseForStmt();
    }
    if (tok.type === 'IDENT' && tok.value === 'break') {
      this.advance();
      return { kind: 'break', line: tok.line };
    }
    if (tok.type === 'IDENT' && tok.value === 'continue') {
      this.advance();
      return { kind: 'continue', line: tok.line };
    }

    // User-defined function / method: [export|method] myFn([array<float>] a, [float] b = 1) => ...
    if (this.isFunctionDefLookahead()) {
      let isMethod = false;
      if (
        this.peek().type === 'IDENT' &&
        (this.peek().value === 'export' || this.peek().value === 'method')
      ) {
        isMethod = this.peek().value === 'method';
        this.advance();
      }
      const fnName = this.advance().value;
      this.expect('LPAREN');
      const params: string[] = [];
      const defaults: Array<Expr | undefined> = [];
      if (this.peek().type !== 'RPAREN') {
        while (true) {
          this.skipTypePrefix();
          const pTok = this.expect('IDENT');
          params.push(pTok.value);
          let defExpr: Expr | undefined;
          if (this.peek().type === 'OP' && this.peek().value === '=') {
            this.advance();
            defExpr = this.parseExpr();
          }
          defaults.push(defExpr);
          if (this.peek().type === 'COMMA') {
            this.advance();
            if (this.peek().type === 'RPAREN') break;
          } else {
            break;
          }
        }
      }
      this.expect('RPAREN');
      this.expect('ARROW');
      const body = this.parseBlock();
      return { kind: 'funcDef', name: fnName, params, defaults, isMethod, body, line: tok.line };
    }

    // Tuple destructuring assignment: [a, b, c] = expr
    if (tok.type === 'LBRACKET') {
      const saved = this.pos;
      try {
        this.advance();
        const targets: string[] = [];
        while (this.peek().type === 'IDENT') {
          targets.push(this.advance().value);
          if (this.peek().type === 'COMMA') this.advance();
          else break;
        }
        if (
          this.peek().type === 'RBRACKET' &&
          this.peek(1).type === 'OP' &&
          (this.peek(1).value === '=' || this.peek(1).value === ':=')
        ) {
          this.advance(); // ]
          this.advance(); // = or :=
          const expr = this.parseExpr();
          return { kind: 'tupleAssign', targets, expr, line: tok.line };
        }
      } catch {
        // Fallback
      }
      this.pos = saved;
    }

    // Variable declaration with optional var/varip + type qualifier / generic type
    const savedPos = this.pos;
    let isVar = false;
    if (this.peek().type === 'IDENT' && (this.peek().value === 'var' || this.peek().value === 'varip')) {
      isVar = true;
      this.advance();
    }

    // Skip optional type annotations like `series float`, `int`, `array<float>`, `float[]`
    this.skipTypePrefix();

    if (this.peek().type === 'IDENT') {
      let k = 1;
      while (
        this.peek(k).type === 'OP' &&
        this.peek(k).value === '.' &&
        this.peek(k + 1).type === 'IDENT'
      ) {
        k += 2;
      }
      const opTok = this.peek(k);
      if (
        opTok.type === 'OP' &&
        ['=', ':=', '+=', '-=', '*=', '/=', '%='].includes(opTok.value)
      ) {
        let target = this.advance().value;
        while (this.peek().type === 'OP' && this.peek().value === '.') {
          this.advance();
          target += '.' + this.advance().value;
        }
        const op = this.advance().value;
        const expr = this.parseExpr();
        return {
          kind: 'assign',
          isVar,
          isReassign: op !== '=',
          target,
          op,
          expr,
          line: tok.line,
        };
      }
    }

    // Restore if it was actually an expression (e.g. float(x) or int(x))
    this.pos = savedPos;
    const expr = this.parseExpr();
    return { kind: 'expr', expr, line: tok.line };
  }

  private parseIfStmt(): Stmt {
    const startTok = this.expect('IDENT', 'if');
    const cond = this.parseExpr();
    const body = this.parseBlock();
    const branches: Array<{ cond: Expr; body: Stmt[] }> = [{ cond, body }];
    let elseBody: Stmt[] = [];

    this.skipNewlines();
    while (this.peek().type === 'IDENT' && this.peek().value === 'else') {
      this.advance();
      if (this.peek().type === 'IDENT' && this.peek().value === 'if') {
        this.advance();
        const ec = this.parseExpr();
        const eb = this.parseBlock();
        branches.push({ cond: ec, body: eb });
        this.skipNewlines();
      } else {
        elseBody = this.parseBlock();
        break;
      }
    }

    return { kind: 'if', branches, elseBody, line: startTok.line };
  }

  private parseEnumStmt(): Stmt {
    const startTok = this.expect('IDENT', 'enum');
    const name = this.expect('IDENT').value;
    const members: string[] = [];
    this.skipNewlines();
    if (this.peek().type === 'INDENT') {
      this.advance();
      this.skipNewlines();
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
        if (this.peek().type === 'IDENT') {
          members.push(this.advance().value);
          // Skip optional = "title"
          if (this.peek().type === 'OP' && this.peek().value === '=') {
            this.advance();
            if (this.peek().type === 'STRING' || this.peek().type === 'IDENT') {
              this.advance();
            }
          }
        } else {
          this.advance();
        }
        this.skipNewlines();
      }
      if (this.peek().type === 'DEDENT') this.advance();
    }
    return { kind: 'enumDef', name, members, line: startTok.line };
  }

  private parseTypeStmt(): Stmt {
    const startTok = this.peek();
    if (this.peek().type === 'IDENT' && this.peek().value === 'export') {
      this.advance();
    }
    this.expect('IDENT', 'type');
    const name = this.expect('IDENT').value;
    const fields: Array<{ name: string; defaultExpr?: Expr }> = [];
    this.skipNewlines();
    if (this.peek().type === 'INDENT') {
      this.advance();
      this.skipNewlines();
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
        this.skipTypePrefix();
        if (this.peek().type === 'IDENT') {
          const fieldName = this.advance().value;
          let defaultExpr: Expr | undefined;
          if (this.peek().type === 'OP' && this.peek().value === '=') {
            this.advance();
            defaultExpr = this.parseExpr();
          }
          fields.push({ name: fieldName, defaultExpr });
        } else {
          this.advance();
        }
        this.skipNewlines();
      }
      if (this.peek().type === 'DEDENT') this.advance();
    }
    return { kind: 'typeDef', name, fields, line: startTok.line };
  }

  private parseSwitchStmt(): Extract<Stmt, { kind: 'switch' }> {
    const startTok = this.expect('IDENT', 'switch');
    let subject: Expr | undefined;
    if (this.peek().type !== 'NEWLINE' && this.peek().type !== 'EOF') {
      subject = this.parseTernary();
    }
    const cases: Array<{ cond?: Expr; body: Stmt[] }> = [];
    this.skipNewlines();
    if (this.peek().type === 'INDENT') {
      this.advance();
      this.skipNewlines();
      while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
        if (this.peek().type === 'ARROW') {
          this.advance();
          const body = this.parseBlock();
          cases.push({ body });
        } else {
          const cond = this.parseTernary();
          this.expect('ARROW');
          const body = this.parseBlock();
          cases.push({ cond, body });
        }
        this.skipNewlines();
      }
      if (this.peek().type === 'DEDENT') this.advance();
    }
    return { kind: 'switch', subject, cases, line: startTok.line };
  }

  private parseForStmt(): Stmt {
    const startTok = this.expect('IDENT', 'for');
    // Pine Script v5/v6: for [idx, val] in arr
    if (this.peek().type === 'LBRACKET') {
      this.advance();
      const indexVar = this.expect('IDENT').value;
      this.expect('COMMA');
      const valueVar = this.expect('IDENT').value;
      this.expect('RBRACKET');
      this.expect('IDENT', 'in');
      const iterable = this.parseExpr();
      const body = this.parseBlock();
      return { kind: 'forIn', indexVar, valueVar, iterable, body, line: startTok.line };
    }

    const varName = this.expect('IDENT').value;
    // Pine Script v5/v6: for val in arr
    if (this.peek().type === 'IDENT' && this.peek().value === 'in') {
      this.advance();
      const iterable = this.parseExpr();
      const body = this.parseBlock();
      return { kind: 'forIn', valueVar: varName, iterable, body, line: startTok.line };
    }

    this.expect('OP', '=');
    const start = this.parseExpr();
    this.expect('IDENT', 'to');
    const end = this.parseExpr();
    let step: Expr | undefined;
    if (this.peek().type === 'IDENT' && this.peek().value === 'by') {
      this.advance();
      step = this.parseExpr();
    }
    const body = this.parseBlock();
    return { kind: 'for', varName, start, end, step, body, line: startTok.line };
  }

  private parseExpr(): Expr {
    if (this.peek().type === 'IDENT' && this.peek().value === 'if') {
      const ifStmt = this.parseIfStmt() as Extract<Stmt, { kind: 'if' }>;
      return {
        kind: 'ifexpr',
        branches: ifStmt.branches,
        elseBody: ifStmt.elseBody,
        line: ifStmt.line,
      };
    }
    if (this.peek().type === 'IDENT' && this.peek().value === 'switch') {
      const sw = this.parseSwitchStmt();
      return {
        kind: 'switch',
        subject: sw.subject,
        cases: sw.cases,
        line: sw.line,
      };
    }
    return this.parseTernary();
  }

  private parseTernary(): Expr {
    let cond = this.parseOr();
    if (this.peek().type === 'QUESTION') {
      const qTok = this.advance();
      while (
        this.peek().type === 'NEWLINE' ||
        this.peek().type === 'INDENT' ||
        this.peek().type === 'DEDENT'
      ) {
        this.advance();
      }
      const thenExpr = this.parseTernary();
      while (
        this.peek().type === 'NEWLINE' ||
        this.peek().type === 'INDENT' ||
        this.peek().type === 'DEDENT'
      ) {
        this.advance();
      }
      this.expect('COLON');
      while (
        this.peek().type === 'NEWLINE' ||
        this.peek().type === 'INDENT' ||
        this.peek().type === 'DEDENT'
      ) {
        this.advance();
      }
      const elseExpr = this.parseTernary();
      cond = { kind: 'ternary', cond, thenExpr, elseExpr, line: qTok.line };
    }
    return cond;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek().type === 'IDENT' && this.peek().value === 'or') {
      const opTok = this.advance();
      const right = this.parseAnd();
      left = { kind: 'binary', op: 'or', left, right, line: opTok.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.peek().type === 'IDENT' && this.peek().value === 'and') {
      const opTok = this.advance();
      const right = this.parseEquality();
      left = { kind: 'binary', op: 'and', left, right, line: opTok.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseComparison();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '==' || this.peek().value === '!=')
    ) {
      const opTok = this.advance();
      const right = this.parseComparison();
      left = { kind: 'binary', op: opTok.value, left, right, line: opTok.line };
    }
    return left;
  }

  private parseComparison(): Expr {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'OP' &&
      ['<', '<=', '>', '>='].includes(this.peek().value)
    ) {
      const opTok = this.advance();
      const right = this.parseAdditive();
      left = { kind: 'binary', op: opTok.value, left, right, line: opTok.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const opTok = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op: opTok.value, left, right, line: opTok.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      ['*', '/', '%'].includes(this.peek().value)
    ) {
      const opTok = this.advance();
      const right = this.parseUnary();
      left = { kind: 'binary', op: opTok.value, left, right, line: opTok.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const tok = this.peek();
    if (
      (tok.type === 'OP' && (tok.value === '-' || tok.value === '+')) ||
      (tok.type === 'IDENT' && tok.value === 'not')
    ) {
      this.advance();
      const expr = this.parseUnary();
      return { kind: 'unary', op: tok.value, expr, line: tok.line };
    }
    return this.parsePostfix();
  }

  private parseCallArgs(): CallArg[] {
    this.expect('LPAREN');
    const args: CallArg[] = [];
    if (this.peek().type !== 'RPAREN') {
      while (true) {
        if (
          this.peek().type === 'IDENT' &&
          this.peek(1).type === 'OP' &&
          this.peek(1).value === '='
        ) {
          const argName = this.advance().value;
          this.advance(); // =
          args.push({ name: argName, expr: this.parseExpr() });
        } else {
          args.push({ expr: this.parseExpr() });
        }
        if (this.peek().type === 'COMMA') {
          this.advance();
          if (this.peek().type === 'RPAREN') break;
        } else {
          break;
        }
      }
    }
    this.expect('RPAREN');
    return args;
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.peek().type === 'LBRACKET') {
        const br = this.advance();
        const index = this.parseExpr();
        this.expect('RBRACKET');
        expr = { kind: 'index', target: expr, index, line: br.line };
      } else if (
        this.peek().type === 'OP' &&
        this.peek().value === '.' &&
        this.peek(1).type === 'IDENT'
      ) {
        const dotTok = this.advance();
        const fieldName = this.advance().value;
        const genericEnd = this.matchGenericTypeArgs(0);
        if (genericEnd > 0 && this.peek(genericEnd).type === 'LPAREN') {
          for (let g = 0; g < genericEnd; g++) this.advance();
        }
        if (this.peek().type === 'LPAREN') {
          const args = this.parseCallArgs();
          expr = {
            kind: 'methodCall',
            target: expr,
            method: fieldName,
            args,
            callId: this.nextCallId++,
            line: dotTok.line,
          };
        } else {
          expr = {
            kind: 'field',
            target: expr,
            field: fieldName,
            line: dotTok.line,
          };
        }
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.advance();
      return { kind: 'num', value: Number(tok.value), line: tok.line };
    }

    if (tok.type === 'STRING') {
      this.advance();
      return { kind: 'str', value: tok.value, line: tok.line };
    }

    if (tok.type === 'LPAREN') {
      this.advance();
      const inner = this.parseExpr();
      this.expect('RPAREN');
      return inner;
    }

    if (tok.type === 'LBRACKET') {
      this.advance();
      const items: Expr[] = [];
      if (this.peek().type !== 'RBRACKET') {
        while (true) {
          items.push(this.parseExpr());
          if (this.peek().type === 'COMMA') this.advance();
          else break;
        }
      }
      this.expect('RBRACKET');
      return { kind: 'tuple', items, line: tok.line };
    }

    if (tok.type === 'IDENT') {
      this.advance();
      let name = tok.value;
      while (
        this.peek().type === 'OP' &&
        this.peek().value === '.' &&
        this.peek(1).type === 'IDENT'
      ) {
        this.advance();
        name += '.' + this.advance().value;
      }

      if (name === 'true') return { kind: 'bool', value: true, line: tok.line };
      if (name === 'false') return { kind: 'bool', value: false, line: tok.line };
      if (name === 'na' && this.peek().type !== 'LPAREN') return { kind: 'na', line: tok.line };

      // Skip Pine v5/v6 generic type params e.g. array.new<float>(0), matrix.new<float>(2, 2), map.new<string, float>()
      const genericEnd = this.matchGenericTypeArgs(0);
      if (genericEnd > 0 && this.peek(genericEnd).type === 'LPAREN') {
        for (let g = 0; g < genericEnd; g++) {
          this.advance();
        }
      }

      if (this.peek().type === 'LPAREN') {
        const args = this.parseCallArgs();
        return { kind: 'call', callId: this.nextCallId++, name, args, line: tok.line };
      }

      return { kind: 'ident', name, line: tok.line };
    }

    throw new PineSyntaxError(
      `Unexpected token '${tok.value || tok.type}'`,
      tok.line,
      tok.col
    );
  }
}

// ---------------------------------------------------------------------------
// 3. Color & Constant Registry
// ---------------------------------------------------------------------------

const PINE_COLORS: Record<string, string> = {
  'color.aqua': '#06b6d4',
  'color.black': '#0f172a',
  'color.blue': '#3b82f6',
  'color.fuchsia': '#d946ef',
  'color.gray': '#787b86',
  'color.green': '#10b981',
  'color.lime': '#00e600',
  'color.maroon': '#991b1b',
  'color.navy': '#1e3a8a',
  'color.olive': '#65a30d',
  'color.orange': '#f59e0b',
  'color.purple': '#8b5cf6',
  'color.red': '#ef4444',
  'color.silver': '#94a3b8',
  'color.teal': '#14b8a6',
  'color.white': '#f8fafc',
  'color.yellow': '#eab308',
};

const ENUM_CONSTANTS: Record<string, string> = {
  'strategy.long': 'long',
  'strategy.short': 'short',
  'strategy.percent_of_equity': 'percent_of_equity',
  'strategy.fixed': 'fixed',
  'strategy.cash': 'cash',
  'strategy.commission.percent': 'percent',
  'strategy.commission.cash_per_order': 'cash_per_order',
  'strategy.commission.cash_per_contract': 'cash_per_contract',
  'shape.triangleup': 'triangleup',
  'shape.triangledown': 'triangledown',
  'shape.circle': 'circle',
  'shape.cross': 'cross',
  'shape.diamond': 'diamond',
  'shape.labelup': 'labelup',
  'shape.labeldown': 'labeldown',
  'shape.arrowup': 'arrowup',
  'shape.arrowdown': 'arrowdown',
  'location.abovebar': 'abovebar',
  'location.belowbar': 'belowbar',
  'location.top': 'top',
  'location.bottom': 'bottom',
  'location.absolute': 'absolute',
  'hline.style_solid': 'solid',
  'hline.style_dashed': 'dashed',
  'hline.style_dotted': 'dotted',
  'plot.style_line': 'line',
  'plot.style_linebr': 'linebr',
  'plot.style_stepline': 'stepline',
  'plot.style_stepline_diamond': 'stepline',
  'plot.style_histogram': 'histogram',
  'plot.style_columns': 'histogram',
  'plot.style_circles': 'circles',
  'plot.style_cross': 'circles',
  'plot.style_area': 'area',
  'plot.style_areabr': 'area',
  'size.auto': 'normal',
  'size.tiny': 'tiny',
  'size.small': 'small',
  'size.normal': 'normal',
  'size.large': 'large',
  'size.huge': 'large',
  'position.top_left': 'top_left',
  'position.top_center': 'top_center',
  'position.top_right': 'top_right',
  'position.middle_left': 'middle_left',
  'position.middle_center': 'middle_center',
  'position.middle_right': 'middle_right',
  'position.bottom_left': 'bottom_left',
  'position.bottom_center': 'bottom_center',
  'position.bottom_right': 'bottom_right',
  'label.style_label_up': 'labelup',
  'label.style_label_down': 'labeldown',
  'label.style_label_left': 'labelleft',
  'label.style_label_right': 'labelright',
  'label.style_label_center': 'labelcenter',
  'label.style_label_upper_left': 'labelleft',
  'label.style_label_upper_right': 'labelright',
  'label.style_label_lower_left': 'labelleft',
  'label.style_label_lower_right': 'labelright',
  'label.style_circle': 'circle',
  'label.style_diamond': 'diamond',
  'label.style_square': 'square',
  'label.style_triangleup': 'triangleup',
  'label.style_triangledown': 'triangledown',
  'label.style_cross': 'cross',
  'label.style_xcross': 'xcross',
  'label.style_flag': 'flag',
  'label.style_arrowup': 'arrowup',
  'label.style_arrowdown': 'arrowdown',
  'label.style_none': 'none',
  'label.style_text_outline': 'none',
  'line.style_solid': 'solid',
  'line.style_dashed': 'dashed',
  'line.style_dotted': 'dotted',
  'line.style_arrow_right': 'arrow_right',
  'line.style_arrow_left': 'arrow_left',
  'line.style_arrow_both': 'arrow_both',
  'extend.none': 'none',
  'extend.left': 'left',
  'extend.right': 'right',
  'extend.both': 'both',
  'xloc.bar_index': 'bar_index',
  'xloc.bar_time': 'bar_time',
  'yloc.price': 'price',
  'yloc.abovebar': 'abovebar',
  'yloc.belowbar': 'belowbar',
  'text.align_left': 'left',
  'text.align_center': 'center',
  'text.align_right': 'right',
  'text.align_top': 'top',
  'text.align_bottom': 'bottom',
  'text.wrap_auto': 'auto',
  'text.wrap_none': 'none',
  'font.family_default': 'default',
  'font.family_monospace': 'monospace',
  'display.all': 'all',
  'display.none': 'none',
  'display.pane': 'pane',
  'display.data_window': 'data_window',
  'display.status_line': 'status_line',
  'display.price_scale': 'price_scale',
  'format.inherit': 'inherit',
  'format.price': 'price',
  'format.volume': 'volume',
  'format.percent': 'percent',
  'format.mintick': 'mintick',
  'alert.freq_once_per_bar': 'once_per_bar',
  'alert.freq_once_per_bar_close': 'once_per_bar_close',
  'alert.freq_all': 'all',
  'barmerge.gaps_off': 'gaps_off',
  'barmerge.gaps_on': 'gaps_on',
  'barmerge.lookahead_off': 'lookahead_off',
  'barmerge.lookahead_on': 'lookahead_on',
  'currency.USD': 'USD',
  'currency.EUR': 'EUR',
  'currency.NONE': 'USD',
  'session.regular': 'regular',
  'session.extended': 'extended',
  'order.ascending': 'ascending',
  'order.descending': 'descending',
};

const NUMERIC_CONSTANTS: Record<string, number> = {
  'math.pi': Math.PI,
  'math.e': Math.E,
  'math.phi': (1 + Math.sqrt(5)) / 2,
  'math.rphi': (Math.sqrt(5) - 1) / 2,
  'dayofweek.sunday': 1,
  'dayofweek.monday': 2,
  'dayofweek.tuesday': 3,
  'dayofweek.wednesday': 4,
  'dayofweek.thursday': 5,
  'dayofweek.friday': 6,
  'dayofweek.saturday': 7,
};

const LEGACY_TA_FUNCS = new Set([
  'sma', 'ema', 'rma', 'wma', 'vwma', 'rsi', 'macd', 'bb', 'stdev', 'tr', 'atr',
  'supertrend', 'dmi', 'stoch', 'highest', 'lowest', 'highestbars', 'lowestbars',
  'cci', 'change', 'roc', 'rising', 'falling', 'crossover', 'crossunder', 'cross',
  'barssince', 'valuewhen', 'cum', 'vwap', 'mfi', 'obv', 'percentrank', 'median',
  'linreg', 'mom', 'range', 'bbw', 'kc', 'kcw', 'hma', 'swma', 'pivothigh',
  'pivotlow', 'alma', 'dev', 'variance', 'correlation', 'covariance', 'wpr', 'cog',
  'tsi', 'cmo',
]);

const LEGACY_MATH_FUNCS = new Set([
  'abs', 'max', 'min', 'round', 'floor', 'ceil', 'sqrt', 'pow', 'log', 'log10',
  'exp', 'sign', 'avg', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'todegrees', 'toradians', 'round_to_mintick', 'sum', 'random',
]);

const LEGACY_STYLE_CONSTANTS: Record<string, string> = {
  histogram: 'histogram',
  columns: 'histogram',
  stepline: 'stepline',
  circles: 'circles',
  linebr: 'linebr',
  areabr: 'area',
  area: 'area',
  cross: 'circles',
  solid: 'solid',
  dashed: 'dashed',
  dotted: 'dotted',
};

const DRAWING_GETTER_METHODS = new Set([
  'get_x', 'get_y', 'get_x1', 'get_y1', 'get_x2', 'get_y2',
  'get_left', 'get_right', 'get_top', 'get_bottom', 'get_price', 'get_text',
  'get_first_point', 'get_second_point', 'get_top_left_point', 'get_bottom_right_point', 'get_point',
]);

const DRAWING_METHODS = new Set([
  ...DRAWING_GETTER_METHODS,
  'delete', 'copy', 'all',
  'set_first_point', 'set_second_point', 'set_top_left_point', 'set_bottom_right_point',
  'set_xy1', 'set_xy2', 'set_x1', 'set_y1', 'set_x2', 'set_y2', 'set_xy', 'set_x', 'set_y',
  'set_xloc', 'set_yloc', 'set_color', 'set_textcolor', 'set_width',
  'set_style', 'set_extend', 'set_text', 'set_size', 'set_tooltip',
  'set_textalign', 'set_text_size', 'set_text_color', 'set_text_halign', 'set_text_valign',
  'set_text_wrap', 'set_text_font_family', 'set_text_formatting',
  'set_left', 'set_right', 'set_top', 'set_bottom', 'set_lefttop', 'set_rightbottom',
  'set_left_top', 'set_right_bottom',
  'set_bgcolor', 'set_border_color', 'set_border_width', 'set_border_style',
  'set_linefill', 'set_line1', 'set_line2', 'set_point', 'set_points',
  'cell', 'cell_set_text', 'cell_set_tooltip', 'cell_set_text_color', 'cell_set_text_size',
  'cell_set_text_halign', 'cell_set_text_valign', 'cell_set_bgcolor',
  'cell_set_text_formatting', 'cell_set_text_font_family',
  'set_frame_color', 'set_frame_width', 'set_position', 'clear',
]);

function colorWithAlpha(hexOrColor: string, transp: number): string {
  const alpha = Math.max(0, Math.min(1, 1 - transp / 100));
  const c = PINE_COLORS[hexOrColor] ?? hexOrColor;
  if (typeof c === 'string') {
    if (c.startsWith('#') && (c.length === 7 || c.length === 4 || c.length === 9)) {
      const full =
        c.length === 4
          ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
          : c.slice(0, 7);
      const r = parseInt(full.slice(1, 3), 16);
      const g = parseInt(full.slice(3, 5), 16);
      const b = parseInt(full.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    }
    const m = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) {
      return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha.toFixed(3)})`;
    }
  }
  return c;
}

// ---------------------------------------------------------------------------
// 4. Runtime Value Helpers
// ---------------------------------------------------------------------------

interface PineMatrix {
  __pineType: 'matrix';
  rows: number;
  cols: number;
  data: PineVal[][];
}

interface PineChartPoint {
  __pineType: 'chart.point';
  index: number;
  price: number;
  time?: number;
}

interface PineUdtObject {
  __pineType: 'udt';
  typeName: string;
  fields: Record<string, PineVal>;
}

interface PineMap {
  __pineType: 'map';
  entries: Map<PineVal, PineVal>;
}

type PineVal = number | boolean | string | null | PineVal[] | PineMatrix | PineChartPoint | PineUdtObject | PineMap;

function isPineMap(v: PineVal): v is PineMap {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    (v as PineMap).__pineType === 'map'
  );
}

function makePineMap(): PineMap {
  return { __pineType: 'map', entries: new Map<PineVal, PineVal>() };
}

function isPineUdtObject(v: PineVal): v is PineUdtObject {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    (v as PineUdtObject).__pineType === 'udt'
  );
}

function isPineChartPoint(v: PineVal): v is PineChartPoint {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    (v as PineChartPoint).__pineType === 'chart.point'
  );
}

function isPineMatrix(v: PineVal): v is PineMatrix {
  return (
    v !== null &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    (v as PineMatrix).__pineType === 'matrix'
  );
}

function makePineMatrix(rows: number, cols: number, initVal: PineVal = NaN): PineMatrix {
  const r = Math.max(0, Math.round(rows));
  const c = Math.max(0, Math.round(cols));
  const data: PineVal[][] = Array.from({ length: r }, () =>
    new Array<PineVal>(c).fill(initVal)
  );
  return { __pineType: 'matrix', rows: r, cols: c, data };
}

function matTranspose(m: PineMatrix): PineMatrix {
  const out = makePineMatrix(m.cols, m.rows, NaN);
  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      out.data[c][r] = m.data[r][c];
    }
  }
  return out;
}

function matMultMat(a: PineMatrix, b: PineMatrix): PineMatrix | null {
  if (a.cols !== b.rows) return null;
  const out = makePineMatrix(a.rows, b.cols, 0);
  for (let i = 0; i < a.rows; i++) {
    for (let j = 0; j < b.cols; j++) {
      let sum = 0;
      for (let k = 0; k < a.cols; k++) {
        sum += toNum(a.data[i][k]) * toNum(b.data[k][j]);
      }
      out.data[i][j] = sum;
    }
  }
  return out;
}

function matInvert(m: PineMatrix): PineMatrix | null {
  const n = m.rows;
  if (n === 0 || n !== m.cols) return null;

  // Symmetric diagonal equilibration (Jacobi scaling) to keep Vandermonde / polynomial
  // normal matrices (X^T X) numerically well-conditioned across large lookback windows.
  const scale = new Array<number>(n).fill(1);
  for (let i = 0; i < n; i++) {
    let rowMax = Math.abs(toNum(m.data[i][i]));
    if (!Number.isFinite(rowMax) || rowMax <= 0) {
      rowMax = 0;
      for (let j = 0; j < n; j++) {
        const v = Math.abs(toNum(m.data[i][j]));
        if (v > rowMax) rowMax = v;
      }
    }
    scale[i] = Number.isFinite(rowMax) && rowMax > 0 ? 1 / Math.sqrt(rowMax) : 1;
  }

  const aug: number[][] = Array.from({ length: n }, (_, i) => {
    const row = new Array<number>(2 * n).fill(0);
    for (let j = 0; j < n; j++) {
      row[j] = toNum(m.data[i][j]) * scale[i] * scale[j];
    }
    row[n + i] = 1;
    return row;
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const a = Math.abs(aug[r][col]);
      if (a > maxAbs) {
        maxAbs = a;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }

  const out = makePineMatrix(n, n, 0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      out.data[i][j] = aug[i][n + j] * scale[i] * scale[j];
    }
  }
  return out;
}

function matDet(m: PineMatrix): number {
  const n = m.rows;
  if (n === 0 || n !== m.cols) return NaN;
  const a: number[][] = m.data.map((row) => row.map(toNum));
  let det = 1;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(a[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(a[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-15) return 0;
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
      det = -det;
    }
    const pivot = a[col][col];
    det *= pivot;
    for (let r = col + 1; r < n; r++) {
      const factor = a[r][col] / pivot;
      for (let j = col; j < n; j++) a[r][j] -= factor * a[col][j];
    }
  }
  return det;
}

function toNum(v: PineVal): number {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

function toBool(v: PineVal): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') return v.length > 0 && v !== 'false';
  return false;
}

function isValNa(v: PineVal): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return !Number.isFinite(v);
  return false;
}

function getArg(args: CallArg[], posIdx: number, names: string[]): Expr | undefined {
  for (const n of names) {
    const found = args.find((a) => a.name === n);
    if (found) return found.expr;
  }
  let p = 0;
  for (const a of args) {
    if (!a.name) {
      if (p === posIdx) return a.expr;
      p += 1;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// 5. Strategy Execution & Order Broker
// ---------------------------------------------------------------------------

interface PendingOrder {
  action: 'entry' | 'close' | 'close_all';
  id: string;
  direction?: 'long' | 'short';
  qty?: number;
  comment: string;
  submitBar: number;
}

interface ExitOrderRule {
  id: string;
  fromEntry: string;
  limit?: number;
  stop?: number;
  profit?: number; // in price units (simplified ticks * 0.01)
  loss?: number;
  trailPoints?: number;
  trailOffset?: number;
  qtyPercent: number;
  comment: string;
  trailingActive: boolean;
  trailingBestPrice: number;
}

interface OpenLot {
  entryId: string;
  direction: 'long' | 'short';
  qty: number;
  entryPrice: number;
  entryBar: number;
  entryTime: number;
  entryDate: string;
  entryCommission: number;
  entryComment: string;
  mfePrice: number;
  maePrice: number;
}

function defaultStrategyConfig(): StrategyConfig {
  return {
    title: 'Untitled Strategy',
    shorttitle: 'Strategy',
    pineVersion: 6,
    isIndicator: false,
    overlay: true,
    initialCapital: 100000,
    defaultQtyType: 'percent_of_equity',
    defaultQtyValue: 100,
    commissionType: 'percent',
    commissionValue: 0.05,
    slippage: 0,
    pyramiding: 1,
    processOrdersOnClose: false,
    marginLong: 100,
    marginShort: 100,
    fillOrdersOnStandardOhlc: true,
  };
}

function calcCommission(config: StrategyConfig, qty: number, price: number): number {
  const notional = qty * price;
  if (config.commissionType === 'percent') {
    return notional * (config.commissionValue / 100);
  }
  if (config.commissionType === 'cash_per_order') {
    return config.commissionValue;
  }
  return qty * config.commissionValue;
}

function applySlippage(config: StrategyConfig, price: number, isBuy: boolean): number {
  if (!config.slippage || config.slippage <= 0) return price;
  // Treat slippage as 0.01% (1 bp) per unit for cross-asset consistency
  const pct = config.slippage * 0.0001;
  return isBuy ? price * (1 + pct) : price * (1 - pct);
}

// ---------------------------------------------------------------------------
// 6. Public Compile/Extract Inputs Helper & Backtest Runner
// ---------------------------------------------------------------------------

function extractLiteralString(expr: Expr | undefined): string | undefined {
  if (!expr) return undefined;
  if (expr.kind === 'str') return expr.value;
  return undefined;
}

function extractLiteralNumber(expr: Expr | undefined): number | undefined {
  if (!expr) return undefined;
  if (expr.kind === 'num') return expr.value;
  if (expr.kind === 'unary' && expr.op === '-' && expr.expr.kind === 'num') {
    return -expr.expr.value;
  }
  return undefined;
}

function extractLiteralBool(expr: Expr | undefined): boolean | undefined {
  if (!expr) return undefined;
  if (expr.kind === 'bool') return expr.value;
  return undefined;
}

function extractStrategyConfig(stmts: Stmt[]): StrategyConfig {
  const cfg = defaultStrategyConfig();
  for (const s of stmts) {
    if (s.kind === 'expr' && s.expr.kind === 'call') {
      const { name, args } = s.expr;
      if (name === 'strategy' || name === 'indicator' || name === 'study') {
        cfg.isIndicator = name !== 'strategy';
        if (cfg.isIndicator) {
          cfg.overlay = false;
          cfg.title = 'Untitled Indicator';
          cfg.shorttitle = 'Indicator';
        }
        const title = extractLiteralString(getArg(args, 0, ['title']));
        if (title) cfg.title = title;
        const shorttitle = extractLiteralString(getArg(args, 1, ['shorttitle']));
        if (shorttitle) cfg.shorttitle = shorttitle;
        else if (title) cfg.shorttitle = title;

        const overlay = extractLiteralBool(getArg(args, 2, ['overlay']));
        if (overlay !== undefined) cfg.overlay = overlay;

        const initCap = extractLiteralNumber(getArg(args, -1, ['initial_capital']));
        if (initCap !== undefined && initCap > 0) cfg.initialCapital = initCap;

        const qtyTypeExpr = getArg(args, -1, ['default_qty_type']);
        if (qtyTypeExpr?.kind === 'ident') {
          const mapped = ENUM_CONSTANTS[qtyTypeExpr.name];
          if (mapped === 'percent_of_equity' || mapped === 'fixed' || mapped === 'cash') {
            cfg.defaultQtyType = mapped;
          }
        }
        const qtyVal = extractLiteralNumber(getArg(args, -1, ['default_qty_value']));
        if (qtyVal !== undefined && qtyVal > 0) cfg.defaultQtyValue = qtyVal;

        const commTypeExpr = getArg(args, -1, ['commission_type']);
        if (commTypeExpr?.kind === 'ident') {
          const mapped = ENUM_CONSTANTS[commTypeExpr.name];
          if (
            mapped === 'percent' ||
            mapped === 'cash_per_order' ||
            mapped === 'cash_per_contract'
          ) {
            cfg.commissionType = mapped;
          }
        }
        const commVal = extractLiteralNumber(getArg(args, -1, ['commission_value']));
        if (commVal !== undefined && commVal >= 0) cfg.commissionValue = commVal;

        const slip = extractLiteralNumber(getArg(args, -1, ['slippage']));
        if (slip !== undefined && slip >= 0) cfg.slippage = slip;

        const pyr = extractLiteralNumber(getArg(args, -1, ['pyramiding']));
        if (pyr !== undefined && pyr >= 1) cfg.pyramiding = Math.round(pyr);

        const procClose = extractLiteralBool(getArg(args, -1, ['process_orders_on_close']));
        if (procClose !== undefined) cfg.processOrdersOnClose = procClose;

        const mLong = extractLiteralNumber(getArg(args, -1, ['margin_long']));
        if (mLong !== undefined) cfg.marginLong = mLong;
        const mShort = extractLiteralNumber(getArg(args, -1, ['margin_short']));
        if (mShort !== undefined) cfg.marginShort = mShort;
        const fillStd = extractLiteralBool(getArg(args, -1, ['fill_orders_on_standard_ohlc']));
        if (fillStd !== undefined) cfg.fillOrdersOnStandardOhlc = fillStd;
        break;
      }
    }
  }
  return cfg;
}

function emptyMetrics(initialCapital: number): BacktestMetrics {
  const emptySide = {
    totalTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    evenTrades: 0,
    winRatePct: 0,
    netProfit: 0,
    netProfitPct: 0,
    grossProfit: 0,
    grossLoss: 0,
    profitFactor: 0,
    avgTrade: 0,
    avgTradePct: 0,
    avgWin: 0,
    avgWinPct: 0,
    avgLoss: 0,
    avgLossPct: 0,
    largestWin: 0,
    largestLoss: 0,
    payoffRatio: 0,
    expectancy: 0,
    avgBarsInTrade: 0,
    avgBarsWinning: 0,
    avgBarsLosing: 0,
    maxConsecWins: 0,
    maxConsecLosses: 0,
    totalCommission: 0,
  };
  return {
    initialCapital,
    finalEquity: initialCapital,
    netProfit: 0,
    netProfitPct: 0,
    buyHoldProfit: 0,
    buyHoldReturnPct: 0,
    alphaPct: 0,
    cagrPct: 0,
    annualizedVolPct: 0,
    maxDrawdownAbs: 0,
    maxDrawdownPct: 0,
    maxDrawdownStart: '',
    maxDrawdownEnd: '',
    maxRunupAbs: 0,
    maxRunupPct: 0,
    sharpeRatio: 0,
    sortinoRatio: 0,
    calmarRatio: 0,
    timeInMarketPct: 0,
    openPositionPnl: 0,
    all: emptySide,
    long: emptySide,
    short: emptySide,
    monthlyReturns: [],
  };
}

export function runPineBacktest(
  code: string,
  bars: OHLCVBar[],
  interval: Timeframe,
  inputOverrides: PineInputOverrides = {}
): BacktestResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const diagnostics: DiagnosticMessage[] = [];
  let stmts: Stmt[];

  try {
    const tokens = tokenize(code);
    const parser = new Parser(tokens);
    stmts = parser.parseProgram();
  } catch (err) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const line = err instanceof PineSyntaxError ? err.line : 1;
    const col = err instanceof PineSyntaxError ? err.col : 1;
    const message = err instanceof Error ? err.message : 'Syntax error in Pine Script.';
    diagnostics.push({ severity: 'error', line, column: col, message });
    return {
      ok: false,
      executionMs: Math.round((t1 - t0) * 10) / 10,
      config: defaultStrategyConfig(),
      inputs: [],
      appliedInputValues: {},
      plots: [],
      hlines: [],
      plotShapes: [],
      bgColors: [],
      trades: [],
      equityCurve: [],
      metrics: emptyMetrics(100000),
      diagnostics,
    };
  }

  const config = extractStrategyConfig(stmts);
  config.pineVersion = /\/\/@version\s*=\s*5\b/.test(code) ? 5 : 6;
  const inputs: PineInputDef[] = [];
  const inputSeen = new Set<string>();
  const appliedInputValues: PineInputOverrides = {};

  // Enum member registry (Pine Script v6)
  const enumMap = new Map<string, string>();
  const typeDefs = new Map<string, Array<{ name: string; defaultExpr?: Expr }>>();
  for (const s of stmts) {
    if (s.kind === 'enumDef') {
      for (const m of s.members) {
        enumMap.set(`${s.name}.${m}`, m);
      }
    } else if (s.kind === 'typeDef') {
      typeDefs.set(s.name, s.fields);
    }
  }

  // User functions
  const userFuncs = new Map<string, Extract<Stmt, { kind: 'funcDef' }>>();
  for (const s of stmts) {
    if (s.kind === 'funcDef') userFuncs.set(s.name, s);
  }

  // Persistent state across bars
  const varValues = new Map<string, PineVal>();
  const varHistory = new Map<string, PineVal[]>();
  const varInitialized = new Set<string>();
  const funcVarValues = new Map<string, Map<string, PineVal>>();
  const taStates = new Map<string, unknown>();

  // Output collectors
  const plotMap = new Map<string, PlotSeries>();
  const hlines: HLineDef[] = [];
  const hlineSeen = new Set<string>();
  const shapeMap = new Map<string, PlotShapeDef>();
  const bgColors: BgColorEvent[] = [];
  const fillMap = new Map<string, PineFillDef>();
  const polylineMap = new Map<string, PinePolylineDef>();
  const MAX_PINE_DRAWINGS = 500;
  const setCappedDrawing = <V,>(map: Map<string, V>, id: string, value: V) => {
    if (map.size >= MAX_PINE_DRAWINGS) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(id, value);
  };
  const lineMap = new Map<string, PineLineDef>();
  const boxMap = new Map<string, PineBoxDef>();
  const labelMap = new Map<string, PineLabelDef>();
  const lineFillMap = new Map<string, PineLineFillDef>();
  const barColorMap = new Map<number, string>();
  let nextPolyId = 1;
  let nextLineId = 1;
  let nextBoxId = 1;
  let nextLabelId = 1;
  let nextLineFillId = 1;
  let nextDrawId = 1;

  // Broker state
  let cash = config.initialCapital;
  let openLots: OpenLot[] = [];
  let pendingOrders: PendingOrder[] = [];
  const exitRules = new Map<string, ExitOrderRule>();
  const trades: TradeRecord[] = [];
  let tradeCounter = 1;
  let cumulativePnl = 0;
  const equityCurve: EquityPoint[] = [];

  const firstClose = bars.length > 0 ? bars[0].close : 1;
  const buyHoldShares = firstClose > 0 ? config.initialCapital / firstClose : 0;

  let curBarIdx = 0;
  let peakEquity = config.initialCapital;
  let callPrefix = 'root';
  let breakFlag = false;
  let continueFlag = false;
  let localScopes: Array<Map<string, PineVal>> = [];
  let localExprScopes: Array<Map<string, { expr: Expr; scopeDepth: number }>> = [];

  const currentPositionQty = (): number => {
    let q = 0;
    for (const lot of openLots) {
      q += lot.direction === 'long' ? lot.qty : -lot.qty;
    }
    return q;
  };

  const currentPositionAvgPrice = (): number => {
    let totalQty = 0;
    let totalVal = 0;
    for (const lot of openLots) {
      totalQty += lot.qty;
      totalVal += lot.qty * lot.entryPrice;
    }
    return totalQty > 0 ? totalVal / totalQty : NaN;
  };

  const currentOpenPnl = (price: number): number => {
    let pnl = 0;
    for (const lot of openLots) {
      pnl +=
        lot.direction === 'long'
          ? (price - lot.entryPrice) * lot.qty
          : (lot.entryPrice - price) * lot.qty;
    }
    return pnl;
  };

  const currentEquity = (price: number): number => {
    return cash + currentOpenPnl(price);
  };

  const recordClosedLot = (
    lot: OpenLot,
    exitPriceRaw: number,
    exitBar: number,
    exitId: string,
    exitComment: string
  ) => {
    const bar = bars[exitBar];
    const isBuyCover = lot.direction === 'short';
    const exitPrice = applySlippage(config, exitPriceRaw, isBuyCover);
    const exitComm = calcCommission(config, lot.qty, exitPrice);
    const grossPnl =
      lot.direction === 'long'
        ? (exitPrice - lot.entryPrice) * lot.qty
        : (lot.entryPrice - exitPrice) * lot.qty;
    const totalComm = lot.entryCommission + exitComm;
    const netPnl = grossPnl - totalComm;
    const entryVal = lot.entryPrice * lot.qty;
    const returnPct = entryVal > 0 ? (netPnl / entryVal) * 100 : 0;

    cash += grossPnl - exitComm;
    cumulativePnl += netPnl;

    const mfePct =
      lot.direction === 'long'
        ? ((lot.mfePrice - lot.entryPrice) / lot.entryPrice) * 100
        : ((lot.entryPrice - lot.mfePrice) / lot.entryPrice) * 100;
    const maePct =
      lot.direction === 'long'
        ? ((lot.maePrice - lot.entryPrice) / lot.entryPrice) * 100
        : ((lot.entryPrice - lot.maePrice) / lot.entryPrice) * 100;

    trades.push({
      id: tradeCounter++,
      entryId: lot.entryId,
      exitId,
      direction: lot.direction,
      entryBar: lot.entryBar,
      entryTime: lot.entryTime,
      entryDate: lot.entryDate,
      entryPrice: lot.entryPrice,
      exitBar,
      exitTime: bar.time,
      exitDate: bar.date,
      exitPrice,
      qty: lot.qty,
      entryValue: entryVal,
      commission: totalComm,
      grossPnl,
      netPnl,
      returnPct,
      cumPnl: cumulativePnl,
      cumReturnPct: config.initialCapital > 0 ? (cumulativePnl / config.initialCapital) * 100 : 0,
      barsHeld: Math.max(0, exitBar - lot.entryBar),
      mfePct: Number.isFinite(mfePct) ? mfePct : 0,
      maePct: Number.isFinite(maePct) ? maePct : 0,
      entryComment: lot.entryComment,
      exitComment,
      isOpen: false,
    });
  };

  const closeMatchingLots = (
    matchId: string | null,
    priceRaw: number,
    barIdx: number,
    exitId: string,
    comment: string
  ) => {
    const remaining: OpenLot[] = [];
    for (const lot of openLots) {
      if (matchId === null || lot.entryId === matchId) {
        recordClosedLot(lot, priceRaw, barIdx, exitId, comment);
      } else {
        remaining.push(lot);
      }
    }
    openLots = remaining;
    if (openLots.length === 0) {
      exitRules.clear();
    }
  };

  const computeEntryQty = (requestedQty: number | undefined, price: number): number => {
    if (requestedQty !== undefined && Number.isFinite(requestedQty) && requestedQty > 0) {
      return requestedQty;
    }
    const eq = Math.max(0, currentEquity(price));
    if (price <= 0) return 0;
    if (config.defaultQtyType === 'percent_of_equity') {
      const alloc = eq * (config.defaultQtyValue / 100);
      return alloc / price;
    }
    if (config.defaultQtyType === 'cash') {
      return config.defaultQtyValue / price;
    }
    return config.defaultQtyValue;
  };

  const executeEntryOrder = (order: PendingOrder, priceRaw: number, barIdx: number) => {
    const dir = order.direction ?? 'long';
    const bar = bars[barIdx];

    // If opposite position is open, reverse cleanly
    const hasOpposite = openLots.some((l) => l.direction !== dir);
    if (hasOpposite) {
      closeMatchingLots(null, priceRaw, barIdx, order.id, `Reverse to ${dir}`);
    }

    const sameCount = openLots.filter((l) => l.direction === dir).length;
    if (sameCount >= config.pyramiding) return;

    const fillPrice = applySlippage(config, priceRaw, dir === 'long');
    const qty = computeEntryQty(order.qty, fillPrice);
    if (!Number.isFinite(qty) || qty <= 0) return;

    const entryComm = calcCommission(config, qty, fillPrice);
    cash -= entryComm;

    openLots.push({
      entryId: order.id,
      direction: dir,
      qty,
      entryPrice: fillPrice,
      entryBar: barIdx,
      entryTime: bar.time,
      entryDate: bar.date,
      entryCommission: entryComm,
      entryComment: order.comment || order.id,
      mfePrice: fillPrice,
      maePrice: fillPrice,
    });
  };

  const processPendingOrders = (price: number, barIdx: number) => {
    if (pendingOrders.length === 0) return;
    const batch = pendingOrders;
    pendingOrders = [];
    for (const o of batch) {
      if (o.action === 'close_all') {
        closeMatchingLots(null, price, barIdx, 'Close All', o.comment || 'Close All');
      } else if (o.action === 'close') {
        closeMatchingLots(o.id, price, barIdx, o.id, o.comment || 'Close');
      } else if (o.action === 'entry') {
        executeEntryOrder(o, price, barIdx);
      }
    }
  };

  const evaluateExitRulesIntrabar = (barIdx: number) => {
    if (openLots.length === 0 || exitRules.size === 0) return;
    const bar = bars[barIdx];
    const remaining: OpenLot[] = [];

    for (const lot of openLots) {
      // Update MFE/MAE tracking
      if (lot.direction === 'long') {
        if (bar.high > lot.mfePrice) lot.mfePrice = bar.high;
        if (bar.low < lot.maePrice) lot.maePrice = bar.low;
      } else {
        if (bar.low < lot.mfePrice) lot.mfePrice = bar.low;
        if (bar.high > lot.maePrice) lot.maePrice = bar.high;
      }

      let closed = false;
      for (const rule of exitRules.values()) {
        if (rule.fromEntry && rule.fromEntry !== lot.entryId) continue;

        let stopPrice = rule.stop;
        let limitPrice = rule.limit;

        if (rule.loss !== undefined && Number.isFinite(rule.loss) && rule.loss > 0) {
          const lossDist = rule.loss * 0.01;
          stopPrice =
            lot.direction === 'long' ? lot.entryPrice - lossDist : lot.entryPrice + lossDist;
        }
        if (rule.profit !== undefined && Number.isFinite(rule.profit) && rule.profit > 0) {
          const profDist = rule.profit * 0.01;
          limitPrice =
            lot.direction === 'long' ? lot.entryPrice + profDist : lot.entryPrice - profDist;
        }

        // Trailing stop update
        if (
          rule.trailPoints !== undefined &&
          rule.trailOffset !== undefined &&
          rule.trailOffset > 0
        ) {
          const actPrice =
            lot.direction === 'long'
              ? lot.entryPrice + rule.trailPoints
              : lot.entryPrice - rule.trailPoints;
          if (!rule.trailingActive) {
            if (
              (lot.direction === 'long' && bar.high >= actPrice) ||
              (lot.direction === 'short' && bar.low <= actPrice)
            ) {
              rule.trailingActive = true;
              rule.trailingBestPrice = lot.direction === 'long' ? bar.high : bar.low;
            }
          } else {
            if (lot.direction === 'long' && bar.high > rule.trailingBestPrice) {
              rule.trailingBestPrice = bar.high;
            } else if (lot.direction === 'short' && bar.low < rule.trailingBestPrice) {
              rule.trailingBestPrice = bar.low;
            }
          }
          if (rule.trailingActive) {
            const trailStop =
              lot.direction === 'long'
                ? rule.trailingBestPrice - rule.trailOffset
                : rule.trailingBestPrice + rule.trailOffset;
            stopPrice =
              stopPrice === undefined
                ? trailStop
                : lot.direction === 'long'
                  ? Math.max(stopPrice, trailStop)
                  : Math.min(stopPrice, trailStop);
          }
        }

        if (lot.direction === 'long') {
          const hitStop = stopPrice !== undefined && Number.isFinite(stopPrice) && bar.low <= stopPrice;
          const hitLimit = limitPrice !== undefined && Number.isFinite(limitPrice) && bar.high >= limitPrice;
          if (hitStop) {
            const fill = bar.open < stopPrice! ? bar.open : stopPrice!;
            recordClosedLot(lot, fill, barIdx, rule.id, rule.comment || 'Stop Loss');
            closed = true;
            break;
          }
          if (hitLimit) {
            const fill = bar.open > limitPrice! ? bar.open : limitPrice!;
            recordClosedLot(lot, fill, barIdx, rule.id, rule.comment || 'Take Profit');
            closed = true;
            break;
          }
        } else {
          const hitStop = stopPrice !== undefined && Number.isFinite(stopPrice) && bar.high >= stopPrice;
          const hitLimit = limitPrice !== undefined && Number.isFinite(limitPrice) && bar.low <= limitPrice;
          if (hitStop) {
            const fill = bar.open > stopPrice! ? bar.open : stopPrice!;
            recordClosedLot(lot, fill, barIdx, rule.id, rule.comment || 'Stop Loss');
            closed = true;
            break;
          }
          if (hitLimit) {
            const fill = bar.open < limitPrice! ? bar.open : limitPrice!;
            recordClosedLot(lot, fill, barIdx, rule.id, rule.comment || 'Take Profit');
            closed = true;
            break;
          }
        }
      }

      if (!closed) remaining.push(lot);
    }

    openLots = remaining;
    if (openLots.length === 0) exitRules.clear();
  };

  const getBuiltIn = (name: string, barIdx: number): PineVal | undefined => {
    if (name in PINE_COLORS) return PINE_COLORS[name];
    if (name in NUMERIC_CONSTANTS) return NUMERIC_CONSTANTS[name];
    if (name in ENUM_CONSTANTS) return ENUM_CONSTANTS[name];
    if (enumMap.has(name)) return enumMap.get(name)!;
    // Pine Script v2/v3/v4 unprefixed colors and plot styles (only if not shadowed by a user var)
    if (!varValues.has(name)) {
      const legacyColKey = `color.${name}`;
      if (legacyColKey in PINE_COLORS) return PINE_COLORS[legacyColKey];
      if (name in LEGACY_STYLE_CONSTANTS) return LEGACY_STYLE_CONSTANTS[name];
    }
    if (name === 'last_bar_index') return Math.max(0, bars.length - 1);
    if (name === 'last_bar_time') return bars.length > 0 ? bars[bars.length - 1].time * 1000 : NaN;
    if (name === 'bar_index') return barIdx;
    if (name === 'syminfo.mintick') return 0.01;
    if (name === 'syminfo.ticker') return 'CHART';
    if (name === 'syminfo.tickerid') return 'CHART';
    if (name === 'timeframe.period') return interval;
    if (name === 'timeframe.isdaily') return interval === '1d';
    if (name === 'timeframe.isweekly') return interval === '1w';
    if (name === 'timeframe.ismonthly') return interval === '1M';
    if (name === 'timeframe.isintraday') return !['1d', '3d', '1w', '1M'].includes(interval);
    if (name === 'barstate.isfirst') return barIdx === 0;
    if (name === 'barstate.islast') return barIdx === bars.length - 1;
    if (name === 'barstate.isconfirmed') return true;
    if (name === 'barstate.ishistory') return true;
    if (name === 'barstate.isrealtime') return false;
    if (name === 'barstate.isnew') return true;
    if (name === 'session.ismarket') return true;
    if (name === 'session.ispremarket' || name === 'session.ispostmarket') return false;
    if (name === 'session.isfirstbar' || name === 'session.isfirstbar_regular') return barIdx === 0;
    if (name === 'session.islastbar' || name === 'session.islastbar_regular') return barIdx === bars.length - 1;
    if (name === 'line.all') return Array.from(lineMap.keys());
    if (name === 'box.all') return Array.from(boxMap.keys());
    if (name === 'label.all') return Array.from(labelMap.keys());
    if (name === 'polyline.all') return Array.from(polylineMap.keys());
    if (name === 'linefill.all') return Array.from(lineFillMap.keys());
    if (name === 'table.all') return [];

    const bar = bars[barIdx];
    if (!bar) {
      if (
        name === 'open' ||
        name === 'high' ||
        name === 'low' ||
        name === 'close' ||
        name === 'volume' ||
        name === 'hl2' ||
        name === 'hlc3' ||
        name === 'ohlc4' ||
        name === 'hlcc4' ||
        name === 'time' ||
        name === 'time_close' ||
        name === 'time_tradingday' ||
        name === 'year' ||
        name === 'month' ||
        name === 'dayofmonth' ||
        name === 'dayofweek' ||
        name === 'hour' ||
        name === 'minute' ||
        name === 'second' ||
        name === 'ta.vwap' ||
        name === 'ta.obv' ||
        name === 'ta.tr' ||
        name === 'ta.accdist' ||
        name === 'ta.pvt' ||
        name === 'ta.iii' ||
        name === 'ta.nvi' ||
        name === 'ta.pvi' ||
        name === 'ta.wad' ||
        name === 'ta.wvad' ||
        name === 'strategy.equity'
      ) {
        return NaN;
      }
      return undefined;
    }

    const tfSecondsMap: Record<string, number> = {
      '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
      '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200,
      '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000,
    };

    switch (name) {
      case 'open': return bar.open;
      case 'high': return bar.high;
      case 'low': return bar.low;
      case 'close': return bar.close;
      case 'volume': return bar.volume;
      case 'hl2': return (bar.high + bar.low) / 2;
      case 'hlc3': return (bar.high + bar.low + bar.close) / 3;
      case 'ohlc4': return (bar.open + bar.high + bar.low + bar.close) / 4;
      case 'hlcc4': return (bar.high + bar.low + bar.close * 2) / 4;
      case 'time': return bar.time * 1000;
      case 'time_close': return (bar.time + (tfSecondsMap[interval] ?? 86400)) * 1000;
      case 'time_tradingday': {
        const d = new Date(bar.time * 1000);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      }
      case 'year': return new Date(bar.time * 1000).getUTCFullYear();
      case 'month': return new Date(bar.time * 1000).getUTCMonth() + 1;
      case 'dayofmonth': return new Date(bar.time * 1000).getUTCDate();
      case 'dayofweek': return new Date(bar.time * 1000).getUTCDay() + 1;
      case 'hour': return new Date(bar.time * 1000).getUTCHours();
      case 'minute': return new Date(bar.time * 1000).getUTCMinutes();
      case 'second': return new Date(bar.time * 1000).getUTCSeconds();
      case 'ta.vwap': {
        const st = getState<VwapState & { lastBar: number; lastVal: number }>('__builtin_ta_vwap', () => ({
          cumPV: 0, cumVol: 0, lastBucket: '', lastBar: -1, lastVal: NaN,
        }));
        if (st.lastBar !== barIdx) {
          const isIntraday = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h'].includes(interval);
          if (st.lastBar < 0 || barIdx <= st.lastBar) {
            let cumPV = 0;
            let cumVol = 0;
            let lastBucket = '';
            for (let k = 0; k <= barIdx; k++) {
              const bk = bars[k];
              const bkt = bk.date ? bk.date.slice(0, 10) : new Date(bk.time * 1000).toISOString().slice(0, 10);
              if (isIntraday && bkt !== lastBucket) { cumPV = 0; cumVol = 0; lastBucket = bkt; }
              cumPV += ((bk.high + bk.low + bk.close) / 3) * bk.volume;
              cumVol += bk.volume;
            }
            st.cumPV = cumPV;
            st.cumVol = cumVol;
            st.lastBucket = lastBucket;
          } else {
            const bkt = bar.date ? bar.date.slice(0, 10) : new Date(bar.time * 1000).toISOString().slice(0, 10);
            if (isIntraday && bkt !== st.lastBucket) { st.cumPV = 0; st.cumVol = 0; st.lastBucket = bkt; }
            st.cumPV += ((bar.high + bar.low + bar.close) / 3) * bar.volume;
            st.cumVol += bar.volume;
          }
          st.lastBar = barIdx;
          st.lastVal = st.cumVol > 0 ? st.cumPV / st.cumVol : NaN;
        }
        return st.lastVal;
      }
      case 'ta.obv': {
        const series = getState<number[]>('__builtin_ta_obv', () => {
          const out = new Array<number>(bars.length);
          let obv = 0;
          for (let k = 0; k < bars.length; k++) {
            if (k > 0) {
              if (bars[k].close > bars[k - 1].close) obv += bars[k].volume;
              else if (bars[k].close < bars[k - 1].close) obv -= bars[k].volume;
            }
            out[k] = obv;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.tr': {
        const h = bar.high, l = bar.low;
        if (barIdx <= 0) return h - l;
        const pc = bars[barIdx - 1].close;
        return Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      }
      case 'ta.accdist': {
        const series = getState<number[]>('__builtin_ta_accdist', () => {
          const out = new Array<number>(bars.length);
          let ad = 0;
          for (let k = 0; k < bars.length; k++) {
            const b = bars[k];
            const range = b.high - b.low;
            const mfm = range === 0 ? 0 : ((b.close - b.low) - (b.high - b.close)) / range;
            ad += mfm * b.volume;
            out[k] = ad;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.pvt': {
        const series = getState<number[]>('__builtin_ta_pvt', () => {
          const out = new Array<number>(bars.length);
          let pvt = 0;
          for (let k = 0; k < bars.length; k++) {
            if (k > 0 && bars[k - 1].close !== 0) {
              pvt += ((bars[k].close - bars[k - 1].close) / bars[k - 1].close) * bars[k].volume;
            }
            out[k] = pvt;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.iii': {
        const range = bar.high - bar.low;
        if (range === 0 || bar.volume === 0) return 0;
        return (2 * bar.close - bar.high - bar.low) / (range * bar.volume);
      }
      case 'ta.nvi': {
        const series = getState<number[]>('__builtin_ta_nvi', () => {
          const out = new Array<number>(bars.length);
          let nvi = 1;
          for (let k = 0; k < bars.length; k++) {
            if (k > 0 && bars[k].volume < bars[k - 1].volume && bars[k - 1].close !== 0) {
              nvi += (nvi * (bars[k].close - bars[k - 1].close)) / bars[k - 1].close;
            }
            out[k] = nvi;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.pvi': {
        const series = getState<number[]>('__builtin_ta_pvi', () => {
          const out = new Array<number>(bars.length);
          let pvi = 1;
          for (let k = 0; k < bars.length; k++) {
            if (k > 0 && bars[k].volume > bars[k - 1].volume && bars[k - 1].close !== 0) {
              pvi += (pvi * (bars[k].close - bars[k - 1].close)) / bars[k - 1].close;
            }
            out[k] = pvi;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.wad': {
        const series = getState<number[]>('__builtin_ta_wad', () => {
          const out = new Array<number>(bars.length);
          let wad = 0;
          for (let k = 0; k < bars.length; k++) {
            if (k > 0) {
              const b = bars[k], p = bars[k - 1];
              const trh = Math.max(b.high, p.close);
              const trl = Math.min(b.low, p.close);
              if (b.close > p.close) wad += b.close - trl;
              else if (b.close < p.close) wad += b.close - trh;
            }
            out[k] = wad;
          }
          return out;
        });
        return series[barIdx] ?? NaN;
      }
      case 'ta.wvad': {
        const range = bar.high - bar.low;
        return range === 0 ? 0 : ((bar.close - bar.open) / range) * bar.volume;
      }
      case 'strategy.position_size': return currentPositionQty();
      case 'strategy.position_avg_price': return currentPositionAvgPrice();
      case 'strategy.equity': return currentEquity(bar.close);
      case 'strategy.opentrades': return openLots.length;
      case 'strategy.closedtrades': return trades.filter((t) => !t.isOpen).length;
      case 'strategy.netprofit': return cumulativePnl;
      default:
        return undefined;
    }
  };

  const getVarValue = (name: string, offset = 0): PineVal => {
    // Check local function scopes first (only for offset 0)
    if (offset === 0) {
      if (localScopes.length > 0) {
        const fv = funcVarValues.get(callPrefix);
        if (fv?.has(name)) return fv.get(name)!;
      }
      for (let s = localScopes.length - 1; s >= 0; s--) {
        if (localScopes[s].has(name)) return localScopes[s].get(name)!;
      }
    } else {
      // Historical lookback on a user function parameter (e.g. `src[length - 1 - i]`):
      // evaluate the caller's original series expression at `curBarIdx - offset`.
      for (let s = localExprScopes.length - 1; s >= 0; s--) {
        const binding = localExprScopes[s].get(name);
        if (binding) {
          const targetIdx = curBarIdx - offset;
          if (targetIdx < 0 || targetIdx >= bars.length) return NaN;
          const prevBarIdx = curBarIdx;
          const savedScopes = localScopes;
          const savedExprScopes = localExprScopes;
          try {
            curBarIdx = targetIdx;
            localScopes = savedScopes.slice(0, binding.scopeDepth);
            localExprScopes = savedExprScopes.slice(0, binding.scopeDepth);
            return evalExpr(binding.expr);
          } finally {
            curBarIdx = prevBarIdx;
            localScopes = savedScopes;
            localExprScopes = savedExprScopes;
          }
        }
      }
    }
    const targetIdx = curBarIdx - offset;
    const builtIn = getBuiltIn(name, targetIdx);
    if (builtIn !== undefined) {
      return targetIdx < 0 ? NaN : builtIn;
    }
    if (name.includes('.')) {
      const parts = name.split('.');
      let cur: PineVal | undefined;
      if (offset === 0) {
        if (localScopes.length > 0) {
          const fv = funcVarValues.get(callPrefix);
          if (fv?.has(parts[0])) cur = fv.get(parts[0])!;
        }
        if (cur === undefined) {
          for (let s = localScopes.length - 1; s >= 0; s--) {
            if (localScopes[s].has(parts[0])) {
              cur = localScopes[s].get(parts[0])!;
              break;
            }
          }
        }
        if (cur === undefined && varValues.has(parts[0])) {
          cur = varValues.get(parts[0])!;
        }
      } else {
        const hist = varHistory.get(parts[0]);
        if (hist && targetIdx >= 0 && targetIdx < hist.length) {
          cur = hist[targetIdx];
        }
      }
      if (cur !== undefined && (isPineUdtObject(cur) || isPineChartPoint(cur))) {
        for (let i = 1; i < parts.length; i++) {
          if (isPineUdtObject(cur)) {
            cur = parts[i] in cur.fields ? cur.fields[parts[i]] : NaN;
          } else if (isPineChartPoint(cur)) {
            if (parts[i] === 'index') cur = cur.index;
            else if (parts[i] === 'price') cur = cur.price;
            else if (parts[i] === 'time') cur = cur.time ?? NaN;
            else return NaN;
          } else {
            return NaN;
          }
        }
        return cur;
      }
    }
    if (offset === 0) {
      return varValues.has(name) ? varValues.get(name)! : NaN;
    }
    const hist = varHistory.get(name);
    if (!hist) return NaN;
    if (targetIdx < 0 || targetIdx >= hist.length) return NaN;
    return hist[targetIdx];
  };

  const setVarValue = (name: string, val: PineVal, isLocalScope = false) => {
    if (name.includes('.')) {
      const parts = name.split('.');
      let root: PineVal | undefined;
      if (localScopes.length > 0) {
        const fv = funcVarValues.get(callPrefix);
        if (fv?.has(parts[0])) root = fv.get(parts[0])!;
      }
      if (root === undefined) {
        for (let s = localScopes.length - 1; s >= 0; s--) {
          if (localScopes[s].has(parts[0])) {
            root = localScopes[s].get(parts[0])!;
            break;
          }
        }
      }
      if (root === undefined && varValues.has(parts[0])) {
        root = varValues.get(parts[0])!;
      }
      if (root !== undefined && (isPineUdtObject(root) || isPineChartPoint(root))) {
        let cur: PineVal = root;
        for (let i = 1; i < parts.length - 1; i++) {
          if (isPineUdtObject(cur)) {
            cur = cur.fields[parts[i]];
          } else {
            return;
          }
        }
        const leaf = parts[parts.length - 1];
        if (isPineUdtObject(cur)) {
          cur.fields[leaf] = val;
        } else if (isPineChartPoint(cur)) {
          if (leaf === 'index') cur.index = Math.round(toNum(val));
          else if (leaf === 'price') cur.price = toNum(val);
          else if (leaf === 'time') cur.time = toNum(val);
        }
        return;
      }
    }
    if (localScopes.length > 0) {
      const fv = funcVarValues.get(callPrefix);
      if (fv?.has(name)) {
        fv.set(name, val);
        return;
      }
    }
    if (isLocalScope && localScopes.length > 0) {
      localScopes[localScopes.length - 1].set(name, val);
      return;
    }
    // Check if reassigning an outer local variable inside function
    for (let s = localScopes.length - 1; s >= 0; s--) {
      if (localScopes[s].has(name)) {
        localScopes[s].set(name, val);
        return;
      }
    }
    varValues.set(name, val);
  };

  const resolveTimeToBarIndex = (tm: number): number => {
    if (!Number.isFinite(tm) || bars.length === 0) return curBarIdx;
    const tmSec = tm > 1e11 ? tm / 1000 : tm;
    const lastIdx = bars.length - 1;
    if (tmSec > bars[lastIdx].time) {
      const barStep =
        bars.length >= 2
          ? Math.max(1, bars[lastIdx].time - bars[lastIdx - 1].time)
          : 3600;
      return lastIdx + (tmSec - bars[lastIdx].time) / barStep;
    }
    if (tmSec < bars[0].time) {
      const barStep =
        bars.length >= 2
          ? Math.max(1, bars[1].time - bars[0].time)
          : 3600;
      return (tmSec - bars[0].time) / barStep;
    }
    let lo = 0;
    let hi = lastIdx;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].time <= tmSec) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  };

  const getState = <T,>(key: string, init: () => T): T => {
    if (!taStates.has(key)) {
      taStates.set(key, init());
    }
    return taStates.get(key) as T;
  };

  function resolveArrIdx(arrLen: number, rawIdx: number): number {
    const idx = Math.trunc(rawIdx);
    return idx < 0 ? arrLen + idx : idx;
  }

  const ARRAY_METHODS = new Set([
    'push', 'pop', 'shift', 'unshift', 'clear', 'size', 'get', 'set',
    'first', 'last', 'copy', 'reverse', 'slice', 'fill', 'insert',
    'remove', 'sort', 'sort_indices', 'concat', 'join', 'includes', 'indexof',
    'last_indexof', 'sum', 'avg', 'max', 'min', 'stdev', 'variance',
    'median', 'mode', 'range', 'standardize', 'every', 'some',
    'binary_search', 'binary_search_leftmost', 'binary_search_rightmost',
  ]);

  const MAP_METHODS = new Set([
    'put', 'get', 'contains', 'remove', 'clear', 'size', 'keys', 'values', 'copy', 'put_all',
  ]);

  function evalMapOp(fn: string, m: PineMap, opArgs: CallArg[]): PineVal {
    switch (fn) {
      case 'put': {
        const key = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        const val = opArgs[1] ? evalExpr(opArgs[1].expr) : NaN;
        const prev = m.entries.has(key) ? m.entries.get(key)! : NaN;
        m.entries.set(key, val);
        return prev;
      }
      case 'get': {
        const key = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        return m.entries.has(key) ? m.entries.get(key)! : NaN;
      }
      case 'contains': {
        const key = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        return m.entries.has(key);
      }
      case 'remove': {
        const key = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        const prev = m.entries.has(key) ? m.entries.get(key)! : NaN;
        m.entries.delete(key);
        return prev;
      }
      case 'clear':
        m.entries.clear();
        return null;
      case 'size':
        return m.entries.size;
      case 'keys':
        return Array.from(m.entries.keys());
      case 'values':
        return Array.from(m.entries.values());
      case 'copy': {
        const c = makePineMap();
        for (const [k, v] of m.entries.entries()) c.entries.set(k, v);
        return c;
      }
      case 'put_all': {
        const other = opArgs[0] ? evalExpr(opArgs[0].expr) : null;
        if (isPineMap(other)) {
          for (const [k, v] of other.entries.entries()) m.entries.set(k, v);
        }
        return null;
      }
      default:
        return NaN;
    }
  }

  function evalArrayOp(fn: string, arrVal: PineVal[], opArgs: CallArg[]): PineVal {
    switch (fn) {
      case 'push':
        arrVal.push(opArgs[0] ? evalExpr(opArgs[0].expr) : NaN);
        return null;
      case 'pop':
        return arrVal.length > 0 ? arrVal.pop()! : NaN;
      case 'shift':
        return arrVal.length > 0 ? arrVal.shift()! : NaN;
      case 'unshift':
        arrVal.unshift(opArgs[0] ? evalExpr(opArgs[0].expr) : NaN);
        return null;
      case 'clear':
        arrVal.length = 0;
        return null;
      case 'size':
        return arrVal.length;
      case 'get': {
        const i = resolveArrIdx(arrVal.length, opArgs[0] ? toNum(evalExpr(opArgs[0].expr)) : 0);
        return i >= 0 && i < arrVal.length ? arrVal[i] : NaN;
      }
      case 'set': {
        const i = resolveArrIdx(arrVal.length, opArgs[0] ? toNum(evalExpr(opArgs[0].expr)) : 0);
        const v = opArgs[1] ? evalExpr(opArgs[1].expr) : NaN;
        if (i >= 0 && i < arrVal.length) arrVal[i] = v;
        return null;
      }
      case 'first':
        return arrVal.length > 0 ? arrVal[0] : NaN;
      case 'last':
        return arrVal.length > 0 ? arrVal[arrVal.length - 1] : NaN;
      case 'sum':
        return arrVal.reduce<number>((s, x) => s + (Number.isFinite(toNum(x)) ? toNum(x) : 0), 0);
      case 'avg': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
      }
      case 'max': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? Math.max(...nums) : NaN;
      }
      case 'min': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? Math.min(...nums) : NaN;
      }
      case 'stdev': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        if (nums.length === 0) return NaN;
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        return Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
      }
      case 'variance': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        if (nums.length === 0) return NaN;
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        return nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
      }
      case 'median': {
        const nums = arrVal.map(toNum).filter(Number.isFinite).sort((a, b) => a - b);
        if (nums.length === 0) return NaN;
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      case 'range': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? Math.max(...nums) - Math.min(...nums) : NaN;
      }
      case 'mode': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        if (nums.length === 0) return NaN;
        const counts = new Map<number, number>();
        let maxCount = 0;
        let best = nums[0];
        for (const n of nums) {
          const c = (counts.get(n) || 0) + 1;
          counts.set(n, c);
          if (c > maxCount) { maxCount = c; best = n; }
        }
        return best;
      }
      case 'includes': {
        const target = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        return arrVal.includes(target);
      }
      case 'indexof': {
        const target = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        return arrVal.indexOf(target);
      }
      case 'last_indexof': {
        const target = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        return arrVal.lastIndexOf(target);
      }
      case 'copy':
        return arrVal.slice();
      case 'reverse':
        arrVal.reverse();
        return null;
      case 'slice': {
        const from = opArgs[0] ? Math.max(0, Math.trunc(toNum(evalExpr(opArgs[0].expr)))) : 0;
        const to = opArgs[1] ? Math.max(0, Math.trunc(toNum(evalExpr(opArgs[1].expr)))) : arrVal.length;
        return arrVal.slice(from, to);
      }
      case 'fill': {
        const val = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        const from = opArgs[1] ? Math.max(0, Math.trunc(toNum(evalExpr(opArgs[1].expr)))) : 0;
        const to = opArgs[2] ? Math.min(arrVal.length, Math.trunc(toNum(evalExpr(opArgs[2].expr)))) : arrVal.length;
        arrVal.fill(val, from, to);
        return null;
      }
      case 'insert': {
        const i = resolveArrIdx(arrVal.length, opArgs[0] ? toNum(evalExpr(opArgs[0].expr)) : 0);
        const val = opArgs[1] ? evalExpr(opArgs[1].expr) : NaN;
        const clamped = Math.max(0, Math.min(arrVal.length, i));
        arrVal.splice(clamped, 0, val);
        return null;
      }
      case 'remove': {
        const idx = resolveArrIdx(arrVal.length, opArgs[0] ? toNum(evalExpr(opArgs[0].expr)) : 0);
        return idx >= 0 && idx < arrVal.length ? arrVal.splice(idx, 1)[0] : NaN;
      }
      case 'sort': {
        const order = opArgs[0] ? String(evalExpr(opArgs[0].expr) ?? '') : 'ascending';
        const desc = order.includes('desc');
        arrVal.sort((a, b) => (desc ? toNum(b) - toNum(a) : toNum(a) - toNum(b)));
        return null;
      }
      case 'sort_indices': {
        const order = opArgs[0] ? String(evalExpr(opArgs[0].expr) ?? '') : 'ascending';
        const desc = order.includes('desc');
        const indices = arrVal.map((_, i) => i);
        indices.sort((a, b) => (desc ? toNum(arrVal[b]) - toNum(arrVal[a]) : toNum(arrVal[a]) - toNum(arrVal[b])));
        return indices;
      }
      case 'every':
        return arrVal.every((v) => toBool(v));
      case 'some':
        return arrVal.some((v) => toBool(v));
      case 'concat': {
        const other = opArgs[0] ? evalExpr(opArgs[0].expr) : null;
        if (Array.isArray(other)) {
          for (const item of other) arrVal.push(item);
        }
        return arrVal;
      }
      case 'join': {
        const sep = opArgs[0] ? String(evalExpr(opArgs[0].expr) ?? ',') : ',';
        return arrVal.join(sep);
      }
      case 'standardize': {
        const nums = arrVal.map(toNum).filter(Number.isFinite);
        if (nums.length === 0) return [];
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        const st = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
        return arrVal.map((v) => {
          const n = toNum(v);
          return Number.isFinite(n) ? (st === 0 ? 0 : (n - mean) / st) : NaN;
        });
      }
      case 'binary_search':
      case 'binary_search_leftmost':
      case 'binary_search_rightmost': {
        const target = toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : NaN);
        if (!Number.isFinite(target)) return -1;
        let lo = 0;
        let hi = arrVal.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const mv = toNum(arrVal[mid]);
          if (mv === target) return mid;
          if (mv < target) lo = mid + 1;
          else hi = mid - 1;
        }
        return -1;
      }
      default:
        return NaN;
    }
  }

  function evalMatrixOp(fn: string, m: PineMatrix, opArgs: CallArg[]): PineVal {
    switch (fn) {
      case 'rows': return m.rows;
      case 'columns': return m.cols;
      case 'elements_count': return m.rows * m.cols;
      case 'is_square': return m.rows === m.cols;
      case 'is_zero':
        return m.data.every((row) => row.every((v) => toNum(v) === 0));
      case 'is_identity':
        return (
          m.rows === m.cols &&
          m.data.every((row, i) =>
            row.every((v, j) => Math.abs(toNum(v) - (i === j ? 1 : 0)) < 1e-12)
          )
        );
      case 'is_symmetric':
        if (m.rows !== m.cols) return false;
        for (let i = 0; i < m.rows; i++) {
          for (let j = i + 1; j < m.cols; j++) {
            if (Math.abs(toNum(m.data[i][j]) - toNum(m.data[j][i])) > 1e-12) return false;
          }
        }
        return true;
      case 'is_diagonal':
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) {
            if (i !== j && Math.abs(toNum(m.data[i][j])) > 1e-12) return false;
          }
        }
        return true;
      case 'is_binary':
        return m.data.every((row) =>
          row.every((v) => Math.abs(toNum(v) - 1) < 1e-12 || Math.abs(toNum(v)) < 1e-12)
        );
      case 'get': {
        const r = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const c = Math.max(0, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : 0)));
        return r < m.rows && c < m.cols ? m.data[r][c] : NaN;
      }
      case 'set': {
        const r = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const c = Math.max(0, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : 0)));
        const v = opArgs[2] ? evalExpr(opArgs[2].expr) : NaN;
        if (r < m.rows && c < m.cols) m.data[r][c] = v;
        return null;
      }
      case 'fill': {
        const v = opArgs[0] ? evalExpr(opArgs[0].expr) : NaN;
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) m.data[i][j] = v;
        }
        return null;
      }
      case 'copy': {
        const out = makePineMatrix(m.rows, m.cols);
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) out.data[i][j] = m.data[i][j];
        }
        return out;
      }
      case 'row': {
        const r = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        return r < m.rows ? m.data[r].slice() : [];
      }
      case 'col': {
        const c = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        return c < m.cols ? m.data.map((row) => row[c]) : [];
      }
      case 'add_row': {
        const r = Math.max(0, Math.min(m.rows, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : m.rows))));
        const arr = opArgs[1] ? evalExpr(opArgs[1].expr) : [];
        const row = Array.isArray(arr) ? arr.slice(0, m.cols) : [];
        while (row.length < m.cols) row.push(NaN);
        m.data.splice(r, 0, row);
        m.rows = m.data.length;
        return null;
      }
      case 'add_col': {
        const c = Math.max(0, Math.min(m.cols, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : m.cols))));
        const arr = opArgs[1] ? evalExpr(opArgs[1].expr) : [];
        const col = Array.isArray(arr) ? arr : [];
        for (let i = 0; i < m.rows; i++) {
          m.data[i].splice(c, 0, col[i] ?? NaN);
        }
        m.cols = m.data[0]?.length || 0;
        return null;
      }
      case 'remove_row': {
        const r = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        if (r < m.rows) {
          m.data.splice(r, 1);
          m.rows = m.data.length;
        }
        return null;
      }
      case 'remove_col': {
        const c = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        if (c < m.cols) {
          for (let i = 0; i < m.rows; i++) m.data[i].splice(c, 1);
          m.cols = m.data[0]?.length || 0;
        }
        return null;
      }
      case 'swap_rows': {
        const r1 = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const r2 = Math.max(0, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : 0)));
        if (r1 < m.rows && r2 < m.rows) {
          const tmp = m.data[r1];
          m.data[r1] = m.data[r2];
          m.data[r2] = tmp;
        }
        return null;
      }
      case 'swap_columns': {
        const c1 = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const c2 = Math.max(0, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : 0)));
        if (c1 < m.cols && c2 < m.cols) {
          for (let i = 0; i < m.rows; i++) {
            const tmp = m.data[i][c1];
            m.data[i][c1] = m.data[i][c2];
            m.data[i][c2] = tmp;
          }
        }
        return null;
      }
      case 'transpose': return matTranspose(m);
      case 'inv': return matInvert(m);
      case 'pinv': return matInvert(m);
      case 'det': return matDet(m);
      case 'trace': {
        let tr = 0;
        const lim = Math.min(m.rows, m.cols);
        for (let i = 0; i < lim; i++) tr += toNum(m.data[i][i]);
        return tr;
      }
      case 'mult': {
        const rhs = opArgs[0] ? evalExpr(opArgs[0].expr) : null;
        if (isPineMatrix(rhs)) return matMultMat(m, rhs);
        if (Array.isArray(rhs)) {
          const v = rhs.map(toNum);
          if (v.length !== m.cols) return [];
          const out: number[] = new Array(m.rows).fill(0);
          for (let i = 0; i < m.rows; i++) {
            let s = 0;
            for (let j = 0; j < m.cols; j++) s += toNum(m.data[i][j]) * v[j];
            out[i] = s;
          }
          return out;
        }
        const s = toNum(rhs);
        const out = makePineMatrix(m.rows, m.cols);
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) out.data[i][j] = toNum(m.data[i][j]) * s;
        }
        return out;
      }
      case 'sum': {
        const rhs = opArgs[0] ? evalExpr(opArgs[0].expr) : null;
        if (!isPineMatrix(rhs) || rhs.rows !== m.rows || rhs.cols !== m.cols) return null;
        const out = makePineMatrix(m.rows, m.cols);
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) out.data[i][j] = toNum(m.data[i][j]) + toNum(rhs.data[i][j]);
        }
        return out;
      }
      case 'diff': {
        const rhs = opArgs[0] ? evalExpr(opArgs[0].expr) : null;
        if (!isPineMatrix(rhs) || rhs.rows !== m.rows || rhs.cols !== m.cols) return null;
        const out = makePineMatrix(m.rows, m.cols);
        for (let i = 0; i < m.rows; i++) {
          for (let j = 0; j < m.cols; j++) out.data[i][j] = toNum(m.data[i][j]) - toNum(rhs.data[i][j]);
        }
        return out;
      }
      case 'submatrix': {
        const fromRow = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const toRow = Math.min(m.rows, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : m.rows)));
        const fromCol = Math.max(0, Math.trunc(toNum(opArgs[2] ? evalExpr(opArgs[2].expr) : 0)));
        const toCol = Math.min(m.cols, Math.trunc(toNum(opArgs[3] ? evalExpr(opArgs[3].expr) : m.cols)));
        const nr = Math.max(0, toRow - fromRow);
        const nc = Math.max(0, toCol - fromCol);
        const out = makePineMatrix(nr, nc);
        for (let i = 0; i < nr; i++) {
          for (let j = 0; j < nc; j++) out.data[i][j] = m.data[fromRow + i][fromCol + j];
        }
        return out;
      }
      case 'reshape': {
        const newR = Math.max(0, Math.trunc(toNum(opArgs[0] ? evalExpr(opArgs[0].expr) : 0)));
        const newC = Math.max(0, Math.trunc(toNum(opArgs[1] ? evalExpr(opArgs[1].expr) : 0)));
        const flat = m.data.flat();
        if (newR * newC !== flat.length) return null;
        m.rows = newR;
        m.cols = newC;
        m.data = Array.from({ length: newR }, (_, r) => flat.slice(r * newC, (r + 1) * newC));
        return null;
      }
      case 'reverse': {
        m.data.reverse();
        for (const row of m.data) row.reverse();
        return null;
      }
      case 'min': {
        const nums = m.data.flat().map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? Math.min(...nums) : NaN;
      }
      case 'max': {
        const nums = m.data.flat().map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? Math.max(...nums) : NaN;
      }
      case 'avg': {
        const nums = m.data.flat().map(toNum).filter(Number.isFinite);
        return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
      }
      case 'median': {
        const nums = m.data.flat().map(toNum).filter(Number.isFinite).sort((a, b) => a - b);
        if (nums.length === 0) return NaN;
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      default:
        return NaN;
    }
  }

  function execLineMethod(fn: string, idVal: PineVal, mArgs: CallArg[]): PineVal {
    if (fn === 'delete') {
      if (typeof idVal === 'string') lineMap.delete(idVal);
      return null;
    }
    const ln = typeof idVal === 'string' ? lineMap.get(idVal) : undefined;
    if (!ln) return DRAWING_GETTER_METHODS.has(fn) ? NaN : null;
    if (fn === 'copy') {
      const id = `line_${nextLineId++}`;
      lineMap.set(id, { ...ln, id });
      return id;
    }
    if (fn === 'set_xy1') { ln.x1 = toNum(evalExpr(mArgs[0].expr)); ln.y1 = toNum(evalExpr(mArgs[1].expr)); }
    else if (fn === 'set_xy2') { ln.x2 = toNum(evalExpr(mArgs[0].expr)); ln.y2 = toNum(evalExpr(mArgs[1].expr)); }
    else if (fn === 'set_first_point') {
      const p = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (isPineChartPoint(p)) { ln.x1 = p.index; ln.y1 = p.price; }
    } else if (fn === 'set_second_point') {
      const p = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (isPineChartPoint(p)) { ln.x2 = p.index; ln.y2 = p.price; }
    } else if (fn === 'set_x1') ln.x1 = toNum(evalExpr(mArgs[0].expr));
    else if (fn === 'set_y1') ln.y1 = toNum(evalExpr(mArgs[0].expr));
    else if (fn === 'set_x2') ln.x2 = toNum(evalExpr(mArgs[0].expr));
    else if (fn === 'set_y2') ln.y2 = toNum(evalExpr(mArgs[0].expr));
    else if (fn === 'set_color') {
      const cv = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (typeof cv === 'string' && cv !== 'na') ln.color = cv;
    } else if (fn === 'set_width') ln.width = Math.max(1, Math.min(5, toNum(evalExpr(mArgs[0].expr))));
    else if (fn === 'set_style') {
      const sr = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'solid' : 'solid');
      ln.style = sr.includes('dash') ? 'dashed' : sr.includes('dot') ? 'dotted' : 'solid';
    } else if (fn === 'set_extend') {
      const er = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'none' : 'none');
      ln.extend = er === 'left' || er === 'right' || er === 'both' ? er : 'none';
    } else if (fn === 'get_x1') return ln.x1;
    else if (fn === 'get_y1') return ln.y1;
    else if (fn === 'get_x2') return ln.x2;
    else if (fn === 'get_y2') return ln.y2;
    else if (fn === 'get_price') {
      const x = mArgs[0] ? toNum(evalExpr(mArgs[0].expr)) : NaN;
      if (!Number.isFinite(x) || ln.x2 === ln.x1) return NaN;
      return ln.y1 + ((ln.y2 - ln.y1) * (x - ln.x1)) / (ln.x2 - ln.x1);
    }
    return null;
  }

  function normColorOrTransparent(v: PineVal, fallback: string): string {
    if (v === null || v === undefined) return 'transparent';
    if (typeof v === 'number') return Number.isFinite(v) ? fallback : 'transparent';
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (!trimmed || trimmed === 'na' || trimmed === 'NaN') return 'transparent';
      return trimmed;
    }
    return fallback;
  }

  function normDrawSize(raw: PineVal): 'tiny' | 'small' | 'normal' | 'large' | 'huge' {
    const s = String(raw ?? 'normal').toLowerCase();
    if (s.includes('tiny')) return 'tiny';
    if (s.includes('small')) return 'small';
    if (s.includes('huge')) return 'huge';
    if (s.includes('large')) return 'large';
    return 'normal';
  }

  function normLabelStyle(raw: PineVal): PineLabelDef['style'] {
    const s = String(raw ?? 'labeldown').toLowerCase();
    if (s === 'none' || s.includes('text_outline')) return 'none';
    if (s.includes('labelup') || s.includes('label_up')) return 'labelup';
    if (s.includes('labeldown') || s.includes('label_down')) return 'labeldown';
    if (s.includes('labelleft') || s.includes('label_left') || s.includes('upper_left') || s.includes('lower_left')) return 'labelleft';
    if (s.includes('labelright') || s.includes('label_right') || s.includes('upper_right') || s.includes('lower_right')) return 'labelright';
    if (s.includes('labelcenter') || s.includes('label_center')) return 'labelcenter';
    if (s.includes('circle')) return 'circle';
    if (s.includes('diamond')) return 'diamond';
    if (s.includes('square')) return 'square';
    if (s.includes('triangleup')) return 'triangleup';
    if (s.includes('triangledown')) return 'triangledown';
    if (s.includes('xcross')) return 'xcross';
    if (s.includes('cross')) return 'cross';
    if (s.includes('flag')) return 'flag';
    if (s.includes('arrowup')) return 'arrowup';
    if (s.includes('arrowdown')) return 'arrowdown';
    return 'labeldown';
  }

  function normExtend(raw: PineVal): 'none' | 'left' | 'right' | 'both' {
    const s = String(raw ?? 'none');
    return s === 'left' || s === 'right' || s === 'both' ? s : 'none';
  }

  function normLineStyle(raw: PineVal): 'solid' | 'dashed' | 'dotted' {
    const s = String(raw ?? 'solid');
    return s.includes('dash') ? 'dashed' : s.includes('dot') ? 'dotted' : 'solid';
  }

  function isLikelyTimestamp(x: number): boolean {
    return Number.isFinite(x) && Math.abs(x) > 1e8;
  }

  function coerceCoordToBarIndex(raw: number, xloc?: string): number {
    if (!Number.isFinite(raw)) return NaN;
    if (xloc === 'bar_time' || isLikelyTimestamp(raw)) {
      return resolveTimeToBarIndex(raw);
    }
    return raw;
  }

  function execBoxMethod(fn: string, idVal: PineVal, mArgs: CallArg[]): PineVal {
    if (fn === 'delete') {
      if (typeof idVal === 'string') boxMap.delete(idVal);
      return null;
    }
    const bx = typeof idVal === 'string' ? boxMap.get(idVal) : undefined;
    if (!bx) return DRAWING_GETTER_METHODS.has(fn) ? NaN : null;
    if (fn === 'copy') {
      const id = `box_${nextBoxId++}`;
      boxMap.set(id, { ...bx, id });
      return id;
    }
    if (fn === 'set_top_left_point') {
      const p = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (isPineChartPoint(p)) {
        if (Number.isFinite(p.index)) bx.left = p.index;
        if (Number.isFinite(p.price)) bx.top = p.price;
      }
    } else if (fn === 'set_bottom_right_point') {
      const p = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (isPineChartPoint(p)) {
        if (Number.isFinite(p.index)) bx.right = p.index;
        if (Number.isFinite(p.price)) bx.bottom = p.price;
      }
    } else if (fn === 'set_lefttop' || fn === 'set_left_top') {
      if (mArgs[0]) bx.left = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
      if (mArgs[1]) bx.top = toNum(evalExpr(mArgs[1].expr));
    } else if (fn === 'set_rightbottom' || fn === 'set_right_bottom') {
      if (mArgs[0]) bx.right = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
      if (mArgs[1]) bx.bottom = toNum(evalExpr(mArgs[1].expr));
    } else if (fn === 'set_left') {
      if (mArgs[0]) bx.left = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
    } else if (fn === 'set_right') {
      if (mArgs[0]) bx.right = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
    } else if (fn === 'set_top') {
      if (mArgs[0]) bx.top = toNum(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_bottom') {
      if (mArgs[0]) bx.bottom = toNum(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_bgcolor') {
      bx.bgColor = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, bx.bgColor);
    } else if (fn === 'set_border_color') {
      bx.borderColor = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, bx.borderColor);
    } else if (fn === 'set_border_width') {
      if (mArgs[0]) bx.borderWidth = Math.max(0, Math.min(5, toNum(evalExpr(mArgs[0].expr))));
    } else if (fn === 'set_border_style') {
      if (mArgs[0]) bx.borderStyle = normLineStyle(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_extend') {
      if (mArgs[0]) bx.extend = normExtend(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_text') {
      bx.text = mArgs[0] ? String(evalExpr(mArgs[0].expr) ?? '') : '';
    } else if (fn === 'set_text_color') {
      bx.textColor = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, '#e2e8f0');
    } else if (fn === 'set_text_size') {
      if (mArgs[0]) bx.textSize = normDrawSize(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_text_halign') {
      const ha = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'center' : 'center');
      bx.textHAlign = ha === 'left' || ha === 'right' ? ha : 'center';
    } else if (fn === 'set_text_valign') {
      const va = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'center' : 'center');
      bx.textVAlign = va === 'top' || va === 'bottom' ? va : 'center';
    } else if (fn === 'get_left') return bx.left;
    else if (fn === 'get_right') return bx.right;
    else if (fn === 'get_top') return bx.top;
    else if (fn === 'get_bottom') return bx.bottom;
    else if (fn === 'get_top_left_point') return { __pineType: 'chart.point', index: bx.left, price: bx.top };
    else if (fn === 'get_bottom_right_point') return { __pineType: 'chart.point', index: bx.right, price: bx.bottom };
    return null;
  }

  function execLabelMethod(fn: string, idVal: PineVal, mArgs: CallArg[]): PineVal {
    if (fn === 'delete') {
      if (typeof idVal === 'string') labelMap.delete(idVal);
      return null;
    }
    const lb = typeof idVal === 'string' ? labelMap.get(idVal) : undefined;
    if (!lb) return DRAWING_GETTER_METHODS.has(fn) ? NaN : null;
    if (fn === 'copy') {
      const id = `label_${nextLabelId++}`;
      labelMap.set(id, { ...lb, id });
      return id;
    }
    if (fn === 'set_point') {
      const p = mArgs[0] ? evalExpr(mArgs[0].expr) : null;
      if (isPineChartPoint(p)) {
        if (Number.isFinite(p.index)) lb.x = p.index;
        if (Number.isFinite(p.price)) lb.y = p.price;
      }
    } else if (fn === 'set_xy') {
      if (mArgs[0]) lb.x = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
      if (mArgs[1]) lb.y = toNum(evalExpr(mArgs[1].expr));
    } else if (fn === 'set_x') {
      if (mArgs[0]) lb.x = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)));
    } else if (fn === 'set_y') {
      if (mArgs[0]) lb.y = toNum(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_xloc') {
      if (mArgs[0]) {
        const xl = mArgs[1] ? String(evalExpr(mArgs[1].expr) ?? 'bar_index') : 'bar_index';
        lb.x = coerceCoordToBarIndex(toNum(evalExpr(mArgs[0].expr)), xl);
      }
    } else if (fn === 'set_yloc') {
      const yl = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'price' : 'price');
      lb.yloc = yl === 'abovebar' || yl === 'belowbar' ? yl : 'price';
    } else if (fn === 'set_text') {
      lb.text = mArgs[0] ? String(evalExpr(mArgs[0].expr) ?? '') : '';
    } else if (fn === 'set_color') {
      lb.color = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, lb.color);
    } else if (fn === 'set_textcolor') {
      lb.textColor = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, lb.textColor);
    } else if (fn === 'set_style') {
      if (mArgs[0]) lb.style = normLabelStyle(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_size') {
      if (mArgs[0]) lb.size = normDrawSize(evalExpr(mArgs[0].expr));
    } else if (fn === 'set_textalign') {
      const ta = String(mArgs[0] ? evalExpr(mArgs[0].expr) ?? 'center' : 'center');
      lb.textAlign = ta === 'left' || ta === 'right' ? ta : 'center';
    } else if (fn === 'get_x') return lb.x;
    else if (fn === 'get_y') return lb.y;
    else if (fn === 'get_text') return lb.text;
    else if (fn === 'get_point') return { __pineType: 'chart.point', index: lb.x, price: lb.y };
    return null;
  }

  function execLineFillMethod(fn: string, idVal: PineVal, mArgs: CallArg[]): PineVal {
    if (fn === 'delete') {
      if (typeof idVal === 'string') lineFillMap.delete(idVal);
      return null;
    }
    const lf = typeof idVal === 'string' ? lineFillMap.get(idVal) : undefined;
    if (!lf) return null;
    if (fn === 'set_color') {
      lf.color = normColorOrTransparent(mArgs[0] ? evalExpr(mArgs[0].expr) : null, lf.color);
    }
    return null;
  }

  function evalCall(
    call: Extract<Expr, { kind: 'call' }>,
    assignedVarName?: string
  ): PineVal {
    const { name: rawName, args, callId, line } = call;
    const name = userFuncs.has(rawName)
      ? rawName
      : LEGACY_TA_FUNCS.has(rawName)
        ? `ta.${rawName}`
        : LEGACY_MATH_FUNCS.has(rawName)
          ? `math.${rawName}`
          : rawName;
    const stateKey = `${callPrefix}:${callId}`;
    const bar = bars[curBarIdx];

    // Declaration / config calls (already extracted upfront)
    if (name === 'strategy' || name === 'indicator' || name === 'study') {
      return null;
    }

    // Inputs
    if (name.startsWith('input')) {
      const varKey = assignedVarName || `input_${line}_${callId}`;
      const defExpr = getArg(args, 0, ['defval']);
      const title = extractLiteralString(getArg(args, 1, ['title'])) || varKey;
      const minval = extractLiteralNumber(getArg(args, -1, ['minval']));
      const maxval = extractLiteralNumber(getArg(args, -1, ['maxval']));
      const step = extractLiteralNumber(getArg(args, -1, ['step']));
      const group = extractLiteralString(getArg(args, -1, ['group']));
      const optsExpr = getArg(args, -1, ['options']);
      let options: string[] | undefined;
      if (optsExpr?.kind === 'tuple') {
        options = optsExpr.items.map((it) => String(evalExpr(it) ?? ''));
      }

      const rawDef = defExpr ? evalExpr(defExpr) : 0;
      let inputType: PineInputDef['type'] = 'float';
      let defaultVal: number | boolean | string = toNum(rawDef);

      if (name === 'input.int') {
        inputType = 'int';
        defaultVal = Math.round(toNum(rawDef));
      } else if (name === 'input.float') {
        inputType = 'float';
        defaultVal = toNum(rawDef);
      } else if (name === 'input.bool') {
        inputType = 'bool';
        defaultVal = toBool(rawDef);
      } else if (name === 'input.string') {
        inputType = 'string';
        defaultVal = String(rawDef ?? '');
      } else if (name === 'input.source') {
        inputType = 'source';
        const srcName = defExpr?.kind === 'ident' ? defExpr.name : 'close';
        defaultVal = srcName;
        options = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'];
      } else if (typeof rawDef === 'boolean') {
        inputType = 'bool';
        defaultVal = rawDef;
      } else if (typeof rawDef === 'string') {
        inputType = 'string';
        defaultVal = rawDef;
      } else if (Number.isInteger(rawDef)) {
        inputType = 'int';
        defaultVal = rawDef as number;
      }

      if (!inputSeen.has(varKey)) {
        inputSeen.add(varKey);
        inputs.push({
          varName: varKey,
          type: inputType,
          title,
          defaultValue: defaultVal,
          minval,
          maxval,
          step,
          options,
          group,
          line,
        });
      }

      const override = inputOverrides[varKey];
      const finalVal = override !== undefined ? override : defaultVal;
      appliedInputValues[varKey] = finalVal;

      if (inputType === 'source') {
        const srcKey = String(finalVal);
        return getVarValue(srcKey, 0);
      }
      if (inputType === 'int') return Math.round(Number(finalVal));
      if (inputType === 'float') return Number(finalVal);
      if (inputType === 'bool') return Boolean(finalVal);
      return String(finalVal);
    }

    // Core helpers: na, nz, fixnan, casts
    if (name === 'na') {
      if (args.length === 0) return NaN;
      return isValNa(evalExpr(args[0].expr));
    }
    if (name === 'nz') {
      const v = evalExpr(getArg(args, 0, ['source'])!);
      const rep = getArg(args, 1, ['replacement']);
      return isValNa(v) ? (rep ? evalExpr(rep) : 0) : v;
    }
    if (name === 'fixnan') {
      const v = evalExpr(args[0].expr);
      const st = getState<{ last: PineVal }>(stateKey, () => ({ last: NaN }));
      if (!isValNa(v)) st.last = v;
      return st.last;
    }
    if (name === 'int') {
      const v = toNum(evalExpr(args[0].expr));
      return Number.isFinite(v) ? Math.trunc(v) : NaN;
    }
    if (name === 'float') return toNum(evalExpr(args[0].expr));
    if (name === 'bool') return toBool(evalExpr(args[0].expr));
    if (name === 'iff') {
      const cond = getArg(args, 0, ['condition']);
      const thenE = getArg(args, 1, ['then']);
      const elseE = getArg(args, 2, ['_else']);
      if (cond && toBool(evalExpr(cond))) return thenE ? evalExpr(thenE) : NaN;
      return elseE ? evalExpr(elseE) : NaN;
    }
    if (name === 'max_bars_back') {
      return null;
    }
    if (name === 'string' || name === 'str.tostring') {
      const v = evalExpr(args[0].expr);
      if (typeof v === 'number') return Number.isFinite(v) ? v.toFixed(2) : 'na';
      return String(v ?? 'na');
    }
    if (name === 'str.format') {
      let template = args[0] ? String(evalExpr(args[0].expr) ?? '') : '';
      for (let i = 1; i < args.length; i++) {
        const val = evalExpr(args[i].expr);
        const rep = typeof val === 'number' ? (Number.isFinite(val) ? val.toFixed(2) : 'na') : String(val ?? 'na');
        template = template.replace(new RegExp(`\\{${i - 1}(?:,[^}]*)?\\}`, 'g'), rep);
      }
      return template;
    }
    if (name.startsWith('str.')) {
      const fn = name.slice(4);
      const s0 = args[0] ? String(evalExpr(args[0].expr) ?? '') : '';
      switch (fn) {
        case 'upper': return s0.toUpperCase();
        case 'lower': return s0.toLowerCase();
        case 'trim': return s0.trim();
        case 'length': return s0.length;
        case 'contains': {
          const sub = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          return s0.includes(sub);
        }
        case 'startswith': {
          const sub = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          return s0.startsWith(sub);
        }
        case 'endswith': {
          const sub = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          return s0.endsWith(sub);
        }
        case 'pos': {
          const sub = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          return s0.indexOf(sub);
        }
        case 'substring': {
          const start = args[1] ? Math.max(0, Math.trunc(toNum(evalExpr(args[1].expr)))) : 0;
          const end = args[2] ? Math.max(start, Math.trunc(toNum(evalExpr(args[2].expr)))) : s0.length;
          return s0.slice(start, end);
        }
        case 'replace': {
          const target = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          const replacement = args[2] ? String(evalExpr(args[2].expr) ?? '') : '';
          const occurrence = args[3] ? Math.trunc(toNum(evalExpr(args[3].expr))) : 0;
          if (occurrence <= 0) return s0.replace(target, replacement);
          let count = 0;
          let idx = -1;
          let from = 0;
          while ((idx = s0.indexOf(target, from)) !== -1) {
            if (count === occurrence) {
              return s0.slice(0, idx) + replacement + s0.slice(idx + target.length);
            }
            count++;
            from = idx + Math.max(1, target.length);
          }
          return s0;
        }
        case 'replace_all': {
          const target = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          const replacement = args[2] ? String(evalExpr(args[2].expr) ?? '') : '';
          return target === '' ? s0 : s0.split(target).join(replacement);
        }
        case 'split': {
          const sep = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          return s0.split(sep);
        }
        case 'tonumber': {
          const n = Number(s0.trim());
          return Number.isFinite(n) && s0.trim() !== '' ? n : NaN;
        }
        case 'repeat': {
          const count = args[1] ? Math.max(0, Math.trunc(toNum(evalExpr(args[1].expr)))) : 1;
          const sep = args[2] ? String(evalExpr(args[2].expr) ?? '') : '';
          return new Array<string>(count).fill(s0).join(sep);
        }
        case 'match': {
          const pat = args[1] ? String(evalExpr(args[1].expr) ?? '') : '';
          try {
            const m = s0.match(new RegExp(pat));
            return m ? m[0] : '';
          } catch {
            return '';
          }
        }
        case 'format_time': {
          const ms = args[0] ? toNum(evalExpr(args[0].expr)) : NaN;
          if (!Number.isFinite(ms)) return '';
          const fmt = args[1] ? String(evalExpr(args[1].expr) ?? 'yyyy-MM-dd HH:mm') : 'yyyy-MM-dd HH:mm';
          const d = new Date(ms);
          const pad = (n: number, w = 2) => String(n).padStart(w, '0');
          return fmt
            .replace(/yyyy/g, String(d.getUTCFullYear()))
            .replace(/yy/g, String(d.getUTCFullYear()).slice(-2))
            .replace(/MM/g, pad(d.getUTCMonth() + 1))
            .replace(/dd/g, pad(d.getUTCDate()))
            .replace(/HH/g, pad(d.getUTCHours()))
            .replace(/mm/g, pad(d.getUTCMinutes()))
            .replace(/ss/g, pad(d.getUTCSeconds()));
        }
        default:
          return s0;
      }
    }

    // Date / Time functions
    if (name === 'timestamp') {
      if (args.length === 1) {
        const v = evalExpr(args[0].expr);
        if (typeof v === 'string') {
          const parsed = Date.parse(v);
          return Number.isFinite(parsed) ? parsed : NaN;
        }
        return toNum(v);
      }
      const firstVal = args[0] ? evalExpr(args[0].expr) : NaN;
      const offset = typeof firstVal === 'string' ? 1 : 0;
      const yr = args[offset] ? toNum(evalExpr(args[offset].expr)) : 1970;
      const mo = args[offset + 1] ? toNum(evalExpr(args[offset + 1].expr)) : 1;
      const dy = args[offset + 2] ? toNum(evalExpr(args[offset + 2].expr)) : 1;
      const hr = args[offset + 3] ? toNum(evalExpr(args[offset + 3].expr)) : 0;
      const mn = args[offset + 4] ? toNum(evalExpr(args[offset + 4].expr)) : 0;
      const sc = args[offset + 5] ? toNum(evalExpr(args[offset + 5].expr)) : 0;
      return Date.UTC(yr, mo - 1, dy, hr, mn, sc);
    }
    if (name === 'time' || name === 'time_close') {
      const tfSecMap: Record<string, number> = {
        '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
        '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200,
        '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000,
      };
      const baseMs = name === 'time_close' ? (bar.time + (tfSecMap[interval] ?? 86400)) * 1000 : bar.time * 1000;
      const sessArg = getArg(args, 1, ['session']);
      if (sessArg) {
        const sessRaw = String(evalExpr(sessArg) ?? '').trim();
        const m = sessRaw.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})/);
        if (m) {
          const d = new Date(bar.time * 1000);
          const curMin = d.getUTCHours() * 60 + d.getUTCMinutes();
          const startMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
          const endMin = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
          const inSess = startMin <= endMin
            ? curMin >= startMin && curMin < endMin
            : curMin >= startMin || curMin < endMin;
          if (!inSess) return NaN;
        }
      }
      return baseMs;
    }

    // Logging calls (Pine v5/v6 log.*)
    if (name === 'log.info' || name === 'log.warning' || name === 'log.error') {
      if (curBarIdx === bars.length - 1 || diagnostics.length < 30) {
        const msg = args[0] ? String(evalExpr(args[0].expr) ?? '') : '';
        const severity = name === 'log.error' ? 'error' : name === 'log.warning' ? 'warning' : 'info';
        diagnostics.push({ severity, line, column: 1, message: msg });
      }
      return null;
    }

    // request.security passthrough (single-timeframe in-browser engine)
    if (name === 'request.security') {
      const exprArg = getArg(args, 2, ['expression']);
      return exprArg ? evalExpr(exprArg) : NaN;
    }

    // strategy.risk.* safe hooks
    if (name.startsWith('strategy.risk.')) {
      return null;
    }

    if (name.startsWith('map.')) {
      const fn = name.slice(4);
      if (fn === 'new' || fn.startsWith('new')) {
        return makePineMap();
      }
      const mapVal = args[0] ? evalExpr(args[0].expr) : null;
      if (!isPineMap(mapVal)) return null;
      return evalMapOp(fn, mapVal, args.slice(1));
    }

    if (name.startsWith('matrix.')) {
      const fn = name.slice(7);
      if (fn === 'new' || fn.startsWith('new')) {
        const rowsArg = getArg(args, 0, ['rows']);
        const colsArg = getArg(args, 1, ['columns']);
        const initArg = getArg(args, 2, ['initial_value']);
        const rows = rowsArg ? Math.max(0, Math.round(toNum(evalExpr(rowsArg)))) : 0;
        const cols = colsArg ? Math.max(0, Math.round(toNum(evalExpr(colsArg)))) : 0;
        const initVal = initArg ? evalExpr(initArg) : NaN;
        return makePineMatrix(rows, cols, initVal);
      }
      const mVal = args[0] ? evalExpr(args[0].expr) : null;
      if (!isPineMatrix(mVal)) return null;
      return evalMatrixOp(fn, mVal, args.slice(1));
    }

    const isArrayBuiltin = name.startsWith('array.');
    if (isArrayBuiltin) {
      const fn = name.slice(6);
      if (fn === 'from') {
        return args.map((a) => evalExpr(a.expr));
      }
      if (fn.startsWith('new')) {
        const sz = args[0] ? Math.max(0, Math.round(toNum(evalExpr(args[0].expr)))) : 0;
        const init = args[1] ? evalExpr(args[1].expr) : NaN;
        return new Array<PineVal>(sz).fill(init);
      }
      const arrVal = args[0] ? evalExpr(args[0].expr) : null;
      if (!Array.isArray(arrVal)) return NaN;
      return evalArrayOp(fn, arrVal, args.slice(1));
    }



    if (
      name.includes('.') &&
      !name.startsWith('ta.') &&
      !name.startsWith('math.') &&
      !name.startsWith('strategy.') &&
      !name.startsWith('color.') &&
      !name.startsWith('input.') &&
      !name.startsWith('line.') &&
      !name.startsWith('polyline.') &&
      !name.startsWith('label.') &&
      !name.startsWith('box.') &&
      !name.startsWith('table.') &&
      !name.startsWith('linefill.') &&
      !name.startsWith('chart.point.')
    ) {
      const dotIdx = name.lastIndexOf('.');
      const targetName = name.slice(0, dotIdx);
      const method = name.slice(dotIdx + 1);
      const targetVal = getVarValue(targetName, 0);
      if (Array.isArray(targetVal)) {
        if (ARRAY_METHODS.has(method)) {
          return evalArrayOp(method, targetVal, args);
        }
      }
      if (isPineMap(targetVal) && MAP_METHODS.has(method)) {
        return evalMapOp(method, targetVal, args);
      }
      if (isPineUdtObject(targetVal) && method === 'copy') {
        return { __pineType: 'udt', typeName: targetVal.typeName, fields: { ...targetVal.fields } };
      }
      const uMethod = userFuncs.get(method);
      if (isPineMatrix(targetVal) && !uMethod?.isMethod) {
        return evalMatrixOp(method, targetVal, args);
      }
      if (uMethod?.isMethod) {
        const callerDepth = localScopes.length;
        const scope = new Map<string, PineVal>();
        const exprScope = new Map<string, { expr: Expr; scopeDepth: number }>();
        if (uMethod.params.length > 0) {
          scope.set(uMethod.params[0], targetVal);
        }
        for (let p = 1; p < uMethod.params.length; p++) {
          const argE = getArg(args, p - 1, [uMethod.params[p]]);
          if (argE) {
            scope.set(uMethod.params[p], evalExpr(argE));
            exprScope.set(uMethod.params[p], { expr: argE, scopeDepth: callerDepth });
          } else if (uMethod.defaults[p]) {
            scope.set(uMethod.params[p], evalExpr(uMethod.defaults[p]!));
            exprScope.set(uMethod.params[p], { expr: uMethod.defaults[p]!, scopeDepth: callerDepth });
          } else {
            scope.set(uMethod.params[p], NaN);
          }
        }
        const prevPrefix = callPrefix;
        callPrefix = `${prevPrefix}/${method}@${callId}`;
        localScopes.push(scope);
        localExprScopes.push(exprScope);
        let ret: PineVal = null;
        for (const s of uMethod.body) {
          ret = execStmt(s);
        }
        localExprScopes.pop();
        localScopes.pop();
        callPrefix = prevPrefix;
        return ret;
      }
      if (typeof targetVal === 'string' && targetVal.startsWith('line_') && DRAWING_METHODS.has(method)) {
        return execLineMethod(method, targetVal, args);
      }
      if (typeof targetVal === 'string' && targetVal.startsWith('box_') && DRAWING_METHODS.has(method)) {
        return execBoxMethod(method, targetVal, args);
      }
      if (typeof targetVal === 'string' && targetVal.startsWith('label_') && DRAWING_METHODS.has(method)) {
        return execLabelMethod(method, targetVal, args);
      }
      if (typeof targetVal === 'string' && targetVal.startsWith('linefill_') && DRAWING_METHODS.has(method)) {
        return execLineFillMethod(method, targetVal, args);
      }
      if (typeof targetVal === 'string' && targetVal.startsWith('poly_') && method === 'delete') {
        polylineMap.delete(targetVal);
        return null;
      }
      if (
        !isPineMatrix(targetVal) &&
        !Array.isArray(targetVal) &&
        (DRAWING_METHODS.has(method) || method.startsWith('set_') || method.startsWith('get_'))
      ) {
        return (DRAWING_GETTER_METHODS.has(method) || method.startsWith('get_')) ? NaN : null;
      }
    }

    // Color cast & helpers (including color(na) -> transparent)
    if (name === 'color') {
      const v = args[0] ? evalExpr(args[0].expr) : null;
      return normColorOrTransparent(v, 'transparent');
    }
    if (name === 'color.new') {
      const colArg = getArg(args, 0, ['color']);
      const rawCol = colArg ? evalExpr(colArg) : null;
      const transp = toNum(evalExpr(getArg(args, 1, ['transp']) ?? { kind: 'num', value: 0, line }));
      const safeCol = normColorOrTransparent(rawCol, '#2962ff');
      if (safeCol === 'transparent' || (Number.isFinite(transp) && transp >= 100)) return 'transparent';
      return colorWithAlpha(safeCol, Number.isFinite(transp) ? transp : 0);
    }
    if (name === 'color.rgb') {
      const r = Math.round(toNum(args[0] ? evalExpr(args[0].expr) : 41));
      const g = Math.round(toNum(args[1] ? evalExpr(args[1].expr) : 98));
      const b = Math.round(toNum(args[2] ? evalExpr(args[2].expr) : 255));
      const transp = args[3] ? toNum(evalExpr(args[3].expr)) : 0;
      const a = Math.max(0, Math.min(1, 1 - (Number.isFinite(transp) ? transp : 0) / 100));
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
    }
    if (name === 'color.from_gradient') {
      const botCol = getArg(args, 3, ['bottom_color']);
      const topCol = getArg(args, 4, ['top_color']);
      const v = toNum(args[0] ? evalExpr(args[0].expr) : 0);
      const lo = toNum(args[1] ? evalExpr(args[1].expr) : 0);
      const hi = toNum(args[2] ? evalExpr(args[2].expr) : 100);
      const ratio = hi > lo ? (v - lo) / (hi - lo) : 0.5;
      return ratio >= 0.5
        ? String(topCol ? evalExpr(topCol) ?? '#089981' : '#089981')
        : String(botCol ? evalExpr(botCol) ?? '#f23645' : '#f23645');
    }
    if (name === 'color.r' || name === 'color.g' || name === 'color.b' || name === 'color.t') {
      return 0;
    }

    // Math library
    if (name.startsWith('math.')) {
      const fn = name.slice(5);
      const a0 = args[0] ? toNum(evalExpr(args[0].expr)) : NaN;
      const a1 = args[1] ? toNum(evalExpr(args[1].expr)) : NaN;
      switch (fn) {
        case 'abs': return Math.abs(a0);
        case 'max': return Math.max(...args.map((a) => toNum(evalExpr(a.expr))));
        case 'min': return Math.min(...args.map((a) => toNum(evalExpr(a.expr))));
        case 'round': {
          if (args[1]) {
            const f = Math.pow(10, Math.round(a1));
            return Math.round(a0 * f) / f;
          }
          return Math.round(a0);
        }
        case 'floor': return Math.floor(a0);
        case 'ceil': return Math.ceil(a0);
        case 'sqrt': return a0 >= 0 ? Math.sqrt(a0) : NaN;
        case 'pow': return Math.pow(a0, a1);
        case 'log': return a0 > 0 ? Math.log(a0) : NaN;
        case 'log10': return a0 > 0 ? Math.log10(a0) : NaN;
        case 'exp': return Math.exp(a0);
        case 'sign': return Math.sign(a0);
        case 'sin': return Math.sin(a0);
        case 'cos': return Math.cos(a0);
        case 'tan': return Math.tan(a0);
        case 'asin': return a0 >= -1 && a0 <= 1 ? Math.asin(a0) : NaN;
        case 'acos': return a0 >= -1 && a0 <= 1 ? Math.acos(a0) : NaN;
        case 'atan': return Math.atan(a0);
        case 'todegrees': return (a0 * 180) / Math.PI;
        case 'toradians': return (a0 * Math.PI) / 180;
        case 'round_to_mintick': {
          const tick = 0.01;
          return Number.isFinite(a0) ? Math.round(a0 / tick) * tick : NaN;
        }
        case 'sum': {
          const len = Math.max(1, Math.round(a1));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(a0);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let sum = 0;
          for (const v of st.values) {
            if (!Number.isFinite(v)) return NaN;
            sum += v;
          }
          return sum;
        }
        case 'random': {
          const minV = Number.isFinite(a0) ? a0 : 0;
          const maxV = Number.isFinite(a1) ? a1 : 1;
          return minV + Math.random() * (maxV - minV);
        }
        case 'avg': {
          const vals = args.map((a) => toNum(evalExpr(a.expr)));
          return vals.reduce((s, x) => s + x, 0) / vals.length;
        }
        default: return NaN;
      }
    }

    // Technical Analysis library (ta.*)
    if (name.startsWith('ta.')) {
      const fn = name.slice(3);
      switch (fn) {
        case 'sma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepSma(st, src, len);
        }
        case 'ema': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<EmaState>(stateKey, () => ({ prev: NaN, count: 0, seedSum: 0 }));
          return stepEma(st, src, len);
        }
        case 'rma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RmaState>(stateKey, () => ({ prev: NaN, count: 0, seedSum: 0 }));
          return stepRma(st, src, len);
        }
        case 'wma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepWma(st, src, len);
        }
        case 'vwma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<{ pv: RollingWindowState; v: RollingWindowState }>(stateKey, () => ({
            pv: { values: [] },
            v: { values: [] },
          }));
          return stepVwma(st.pv, st.v, src, bar.volume, len);
        }
        case 'rsi': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RsiState>(stateKey, () => ({
            prevSrc: NaN,
            avgGain: NaN,
            avgLoss: NaN,
            count: 0,
            gainSum: 0,
            lossSum: 0,
          }));
          return stepRsi(st, src, len);
        }
        case 'macd': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const fast = toNum(evalExpr(getArg(args, 1, ['fastlen'])!));
          const slow = toNum(evalExpr(getArg(args, 2, ['slowlen'])!));
          const sig = toNum(evalExpr(getArg(args, 3, ['siglen'])!));
          const st = getState<MacdState>(stateKey, () => ({
            fast: { prev: NaN, count: 0, seedSum: 0 },
            slow: { prev: NaN, count: 0, seedSum: 0 },
            signal: { prev: NaN, count: 0, seedSum: 0 },
          }));
          return stepMacd(st, src, fast, slow, sig);
        }
        case 'bb': {
          const src = toNum(evalExpr(getArg(args, 0, ['series', 'source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const mult = toNum(evalExpr(getArg(args, 2, ['mult'])!));
          const st = getState<{ s: RollingWindowState; d: RollingWindowState }>(stateKey, () => ({
            s: { values: [] },
            d: { values: [] },
          }));
          const basis = stepSma(st.s, src, len);
          const sd = stepStdev(st.d, src, len);
          return [basis, basis + mult * sd, basis - mult * sd];
        }
        case 'stdev': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepStdev(st, src, len);
        }
        case 'tr': {
          const handleNa = args[0] ? toBool(evalExpr(args[0].expr)) : false;
          const prevClose = curBarIdx > 0 ? bars[curBarIdx - 1].close : NaN;
          return stepTr(prevClose, bar.high, bar.low, handleNa);
        }
        case 'atr': {
          const len = toNum(evalExpr(getArg(args, 0, ['length'])!));
          const st = getState<AtrState>(stateKey, () => ({
            prevClose: NaN,
            rma: { prev: NaN, count: 0, seedSum: 0 },
          }));
          return stepAtr(st, bar.high, bar.low, bar.close, len);
        }
        case 'supertrend': {
          const factor = toNum(evalExpr(getArg(args, 0, ['factor'])!));
          const period = toNum(evalExpr(getArg(args, 1, ['atrPeriod'])!));
          const st = getState<SupertrendState>(stateKey, () => ({
            atr: { prevClose: NaN, rma: { prev: NaN, count: 0, seedSum: 0 } },
            prevUpper: NaN,
            prevLower: NaN,
            prevClose: NaN,
            prevDir: -1,
            prevSt: NaN,
            initialized: false,
          }));
          return stepSupertrend(st, bar.high, bar.low, bar.close, factor, period);
        }
        case 'dmi': {
          const diLen = toNum(evalExpr(getArg(args, 0, ['diLength'])!));
          const adxSmooth = toNum(evalExpr(getArg(args, 1, ['adxSmoothing'])!));
          const st = getState<DmiState>(stateKey, () => ({
            prevHigh: NaN,
            prevLow: NaN,
            prevClose: NaN,
            trRma: { prev: NaN, count: 0, seedSum: 0 },
            plusDmRma: { prev: NaN, count: 0, seedSum: 0 },
            minusDmRma: { prev: NaN, count: 0, seedSum: 0 },
            adxRma: { prev: NaN, count: 0, seedSum: 0 },
            hasPrev: false,
          }));
          return stepDmi(st, bar.high, bar.low, bar.close, diLen, adxSmooth);
        }
        case 'stoch': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const hi = toNum(evalExpr(getArg(args, 1, ['high'])!));
          const lo = toNum(evalExpr(getArg(args, 2, ['low'])!));
          const len = toNum(evalExpr(getArg(args, 3, ['length'])!));
          const st = getState<{ h: RollingWindowState; l: RollingWindowState }>(stateKey, () => ({
            h: { values: [] },
            l: { values: [] },
          }));
          const hh = stepHighest(st.h, hi, len);
          const ll = stepLowest(st.l, lo, len);
          if (isNa(hh) || isNa(ll) || hh === ll) return NaN;
          return ((src - ll) / (hh - ll)) * 100;
        }
        case 'highest': {
          const hasOnlyLen = args.length === 1;
          const src = hasOnlyLen ? bar.high : toNum(evalExpr(args[0].expr));
          const len = toNum(evalExpr((hasOnlyLen ? args[0] : args[1]).expr));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepHighest(st, src, len);
        }
        case 'lowest': {
          const hasOnlyLen = args.length === 1;
          const src = hasOnlyLen ? bar.low : toNum(evalExpr(args[0].expr));
          const len = toNum(evalExpr((hasOnlyLen ? args[0] : args[1]).expr));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepLowest(st, src, len);
        }
        case 'cci': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepCci(st, src, len);
        }
        case 'change': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = args[1] ? toNum(evalExpr(args[1].expr)) : 1;
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepChange(st, src, len);
        }
        case 'roc': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepRoc(st, src, len);
        }
        case 'rising': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepRising(st, src, len);
        }
        case 'falling': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepFalling(st, src, len);
        }
        case 'crossover': {
          const a = toNum(evalExpr(args[0].expr));
          const b = toNum(evalExpr(args[1].expr));
          const st = getState<CrossState>(stateKey, () => ({ prevA: NaN, prevB: NaN, hasPrev: false }));
          return stepCross(st, a, b, 'over');
        }
        case 'crossunder': {
          const a = toNum(evalExpr(args[0].expr));
          const b = toNum(evalExpr(args[1].expr));
          const st = getState<CrossState>(stateKey, () => ({ prevA: NaN, prevB: NaN, hasPrev: false }));
          return stepCross(st, a, b, 'under');
        }
        case 'cross': {
          const a = toNum(evalExpr(args[0].expr));
          const b = toNum(evalExpr(args[1].expr));
          const st = getState<CrossState>(stateKey, () => ({ prevA: NaN, prevB: NaN, hasPrev: false }));
          return stepCross(st, a, b, 'both');
        }
        case 'barssince': {
          const cond = toBool(evalExpr(args[0].expr));
          const st = getState<BarsSinceState>(stateKey, () => ({ count: NaN }));
          if (cond) st.count = 0;
          else if (!isNa(st.count)) st.count += 1;
          return st.count;
        }
        case 'valuewhen': {
          const cond = toBool(evalExpr(args[0].expr));
          const src = toNum(evalExpr(args[1].expr));
          const occ = Math.max(0, Math.round(toNum(evalExpr(args[2].expr))));
          const st = getState<ValueWhenState>(stateKey, () => ({ history: [] }));
          if (cond) st.history.unshift(src);
          return occ < st.history.length ? st.history[occ] : NaN;
        }
        case 'cum': {
          const src = toNum(evalExpr(args[0].expr));
          const st = getState<CumState>(stateKey, () => ({ sum: 0 }));
          if (!isNa(src)) st.sum += src;
          return st.sum;
        }
        case 'vwap': {
          const src = args[0] ? toNum(evalExpr(args[0].expr)) : (bar.high + bar.low + bar.close) / 3;
          const bucket = bar.date ? bar.date.slice(0, 10) : new Date(bar.time * 1000).toISOString().slice(0, 10);
          const st = getState<VwapState>(stateKey, () => ({ cumPV: 0, cumVol: 0, lastBucket: '' }));
          const isIntraday = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h'].includes(interval);
          if (isIntraday && bucket !== st.lastBucket) {
            st.cumPV = 0;
            st.cumVol = 0;
            st.lastBucket = bucket;
          }
          st.cumPV += src * bar.volume;
          st.cumVol += bar.volume;
          return st.cumVol > 0 ? st.cumPV / st.cumVol : NaN;
        }
        case 'mfi': {
          const src = toNum(evalExpr(getArg(args, 0, ['series', 'source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<MfiState>(stateKey, () => ({ prevTyp: NaN, pos: [], neg: [] }));
          return stepMfi(st, src, bar.volume, len);
        }
        case 'obv': {
          const st = getState<ObvState>(stateKey, () => ({ prevClose: NaN, obv: 0 }));
          return stepObv(st, bar.close, bar.volume);
        }
        case 'percentrank': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepPercentRank(st, src, len);
        }
        case 'median': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepMedian(st, src, len);
        }
        case 'linreg': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const off = args[2] ? toNum(evalExpr(args[2].expr)) : 0;
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepLinreg(st, src, len, off);
        }
        case 'mom': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          return stepChange(st, src, len);
        }
        case 'range': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const stHi = getState<RollingWindowState>(`${stateKey}:hi`, () => ({ values: [] }));
          const stLo = getState<RollingWindowState>(`${stateKey}:lo`, () => ({ values: [] }));
          return stepHighest(stHi, src, len) - stepLowest(stLo, src, len);
        }
        case 'bbw': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const mult = args[2] ? toNum(evalExpr(args[2].expr)) : 2;
          const stM = getState<RollingWindowState>(`${stateKey}:m`, () => ({ values: [] }));
          const stS = getState<RollingWindowState>(`${stateKey}:s`, () => ({ values: [] }));
          const basis = stepSma(stM, src, len);
          const sd = stepStdev(stS, src, len);
          return basis !== 0 ? (2 * mult * sd) / basis : NaN;
        }
        case 'kc': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const mult = args[2] ? toNum(evalExpr(args[2].expr)) : 1.5;
          const stE = getState<EmaState>(`${stateKey}:e`, () => ({ prev: NaN, count: 0, seedSum: 0 }));
          const stA = getState<AtrState>(`${stateKey}:a`, () => ({
            prevClose: NaN,
            rma: { prev: NaN, count: 0, seedSum: 0 },
          }));
          const mid = stepEma(stE, src, len);
          const band = stepAtr(stA, bar.high, bar.low, bar.close, len) * mult;
          return [mid, mid + band, mid - band];
        }
        case 'hma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const half = Math.max(1, Math.round(len / 2));
          const sq = Math.max(1, Math.round(Math.sqrt(len)));
          const st1 = getState<RollingWindowState>(`${stateKey}:w1`, () => ({ values: [] }));
          const st2 = getState<RollingWindowState>(`${stateKey}:w2`, () => ({ values: [] }));
          const st3 = getState<RollingWindowState>(`${stateKey}:w3`, () => ({ values: [] }));
          const raw = 2 * stepWma(st1, src, half) - stepWma(st2, src, len);
          return stepWma(st3, raw, sq);
        }
        case 'swma': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > 4) st.values.shift();
          if (st.values.length < 4) return NaN;
          return (st.values[0] + 2 * st.values[1] + 2 * st.values[2] + st.values[3]) / 6;
        }
        case 'pivothigh': {
          const hasSrc = args.length >= 3;
          const src = hasSrc ? toNum(evalExpr(args[0].expr)) : bar.high;
          const left = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 1 : 0].expr))));
          const right = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 2 : 1].expr))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          const win = left + right + 1;
          if (st.values.length > win) st.values.shift();
          if (st.values.length < win) return NaN;
          const cand = st.values[left];
          if (!Number.isFinite(cand)) return NaN;
          for (let j = 0; j < win; j++) {
            if (j === left) continue;
            if (st.values[j] >= cand) return NaN;
          }
          return cand;
        }
        case 'pivotlow': {
          const hasSrc = args.length >= 3;
          const src = hasSrc ? toNum(evalExpr(args[0].expr)) : bar.low;
          const left = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 1 : 0].expr))));
          const right = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 2 : 1].expr))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          const win = left + right + 1;
          if (st.values.length > win) st.values.shift();
          if (st.values.length < win) return NaN;
          const cand = st.values[left];
          if (!Number.isFinite(cand)) return NaN;
          for (let j = 0; j < win; j++) {
            if (j === left) continue;
            if (st.values[j] <= cand) return NaN;
          }
          return cand;
        }
        case 'alma': {
          const src = toNum(evalExpr(getArg(args, 0, ['series', 'source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const offsetArg = getArg(args, 2, ['offset']);
          const sigmaArg = getArg(args, 3, ['sigma']);
          const offset = offsetArg ? toNum(evalExpr(offsetArg)) : 0.85;
          const sigma = sigmaArg ? toNum(evalExpr(sigmaArg)) : 6;
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          const m = offset * (len - 1);
          const s = len / (sigma || 1);
          let norm = 0;
          let sum = 0;
          for (let k = 0; k < len; k++) {
            const v = st.values[k];
            if (!Number.isFinite(v)) return NaN;
            const w = Math.exp(-((k - m) ** 2) / (2 * s * s));
            norm += w;
            sum += v * w;
          }
          return norm === 0 ? NaN : sum / norm;
        }
        case 'dev': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let sum = 0;
          for (const v of st.values) {
            if (!Number.isFinite(v)) return NaN;
            sum += v;
          }
          const mean = sum / len;
          let mad = 0;
          for (const v of st.values) mad += Math.abs(v - mean);
          return mad / len;
        }
        case 'variance': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const biasedArg = getArg(args, 2, ['biased']);
          const biased = biasedArg ? toBool(evalExpr(biasedArg)) : true;
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let sum = 0;
          for (const v of st.values) {
            if (!Number.isFinite(v)) return NaN;
            sum += v;
          }
          const mean = sum / len;
          let sq = 0;
          for (const v of st.values) sq += (v - mean) ** 2;
          const denom = biased ? len : len - 1;
          return denom > 0 ? sq / denom : NaN;
        }
        case 'correlation': {
          const x = toNum(evalExpr(getArg(args, 0, ['source1'])!));
          const y = toNum(evalExpr(getArg(args, 1, ['source2'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 2, ['length'])!))));
          const st = getState<{ xs: number[]; ys: number[] }>(stateKey, () => ({ xs: [], ys: [] }));
          st.xs.push(x);
          st.ys.push(y);
          if (st.xs.length > len) { st.xs.shift(); st.ys.shift(); }
          if (st.xs.length < len) return NaN;
          let sx = 0, sy = 0;
          for (let k = 0; k < len; k++) {
            if (!Number.isFinite(st.xs[k]) || !Number.isFinite(st.ys[k])) return NaN;
            sx += st.xs[k]; sy += st.ys[k];
          }
          const mx = sx / len, my = sy / len;
          let num = 0, dx = 0, dy = 0;
          for (let k = 0; k < len; k++) {
            const ax = st.xs[k] - mx, ay = st.ys[k] - my;
            num += ax * ay; dx += ax * ax; dy += ay * ay;
          }
          const den = Math.sqrt(dx * dy);
          return den === 0 ? NaN : num / den;
        }
        case 'covariance': {
          const x = toNum(evalExpr(getArg(args, 0, ['source1'])!));
          const y = toNum(evalExpr(getArg(args, 1, ['source2'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 2, ['length'])!))));
          const biasedArg = getArg(args, 3, ['biased']);
          const biased = biasedArg ? toBool(evalExpr(biasedArg)) : true;
          const st = getState<{ xs: number[]; ys: number[] }>(stateKey, () => ({ xs: [], ys: [] }));
          st.xs.push(x);
          st.ys.push(y);
          if (st.xs.length > len) { st.xs.shift(); st.ys.shift(); }
          if (st.xs.length < len) return NaN;
          let sx = 0, sy = 0;
          for (let k = 0; k < len; k++) {
            if (!Number.isFinite(st.xs[k]) || !Number.isFinite(st.ys[k])) return NaN;
            sx += st.xs[k]; sy += st.ys[k];
          }
          const mx = sx / len, my = sy / len;
          let cov = 0;
          for (let k = 0; k < len; k++) cov += (st.xs[k] - mx) * (st.ys[k] - my);
          const denom = biased ? len : len - 1;
          return denom > 0 ? cov / denom : NaN;
        }
        case 'wpr': {
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 0, ['length'])!))));
          const stH = getState<RollingWindowState>(`${stateKey}:h`, () => ({ values: [] }));
          const stL = getState<RollingWindowState>(`${stateKey}:l`, () => ({ values: [] }));
          const hi = stepHighest(stH, bar.high, len);
          const lo = stepLowest(stL, bar.low, len);
          const diff = hi - lo;
          return diff === 0 ? NaN : ((hi - bar.close) / diff) * -100;
        }
        case 'cog': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let num = 0, den = 0;
          for (let k = 0; k < len; k++) {
            const v = st.values[len - 1 - k];
            if (!Number.isFinite(v)) return NaN;
            num += v * (k + 1);
            den += v;
          }
          return den === 0 ? NaN : -num / den;
        }
        case 'kcw': {
          const src = toNum(evalExpr(getArg(args, 0, ['series', 'source'])!));
          const len = toNum(evalExpr(getArg(args, 1, ['length'])!));
          const mult = args[2] ? toNum(evalExpr(args[2].expr)) : 1.5;
          const stE = getState<EmaState>(`${stateKey}:e`, () => ({ prev: NaN, count: 0, seedSum: 0 }));
          const stA = getState<AtrState>(`${stateKey}:a`, () => ({
            prevClose: NaN,
            rma: { prev: NaN, count: 0, seedSum: 0 },
          }));
          const mid = stepEma(stE, src, len);
          const band = stepAtr(stA, bar.high, bar.low, bar.close, len) * mult;
          return mid !== 0 ? (2 * band) / mid : NaN;
        }
        case 'highestbars': {
          const hasSrc = args.length >= 2;
          const src = hasSrc ? toNum(evalExpr(args[0].expr)) : bar.high;
          const len = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 1 : 0].expr))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let bestIdx = 0;
          let bestVal = -Infinity;
          for (let k = 0; k < len; k++) {
            if (!Number.isFinite(st.values[k])) return NaN;
            if (st.values[k] >= bestVal) { bestVal = st.values[k]; bestIdx = k; }
          }
          return bestIdx - (len - 1);
        }
        case 'lowestbars': {
          const hasSrc = args.length >= 2;
          const src = hasSrc ? toNum(evalExpr(args[0].expr)) : bar.low;
          const len = Math.max(1, Math.round(toNum(evalExpr(args[hasSrc ? 1 : 0].expr))));
          const st = getState<RollingWindowState>(stateKey, () => ({ values: [] }));
          st.values.push(src);
          if (st.values.length > len) st.values.shift();
          if (st.values.length < len) return NaN;
          let bestIdx = 0;
          let bestVal = Infinity;
          for (let k = 0; k < len; k++) {
            if (!Number.isFinite(st.values[k])) return NaN;
            if (st.values[k] <= bestVal) { bestVal = st.values[k]; bestIdx = k; }
          }
          return bestIdx - (len - 1);
        }
        case 'tsi': {
          const src = toNum(evalExpr(getArg(args, 0, ['source'])!));
          const shortLen = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['short_length'])!))));
          const longLen = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 2, ['long_length'])!))));
          const st = getState<{
            prev: number;
            pc1: EmaState; pc2: EmaState;
            apc1: EmaState; apc2: EmaState;
          }>(stateKey, () => ({
            prev: NaN,
            pc1: { prev: NaN, count: 0, seedSum: 0 },
            pc2: { prev: NaN, count: 0, seedSum: 0 },
            apc1: { prev: NaN, count: 0, seedSum: 0 },
            apc2: { prev: NaN, count: 0, seedSum: 0 },
          }));
          const pc = Number.isFinite(st.prev) ? src - st.prev : NaN;
          st.prev = src;
          const ds = stepEma(st.pc2, stepEma(st.pc1, pc, longLen), shortLen);
          const ads = stepEma(st.apc2, stepEma(st.apc1, Math.abs(pc), longLen), shortLen);
          return ads === 0 ? NaN : (ds / ads);
        }
        case 'cmo': {
          const src = toNum(evalExpr(getArg(args, 0, ['series', 'source'])!));
          const len = Math.max(1, Math.round(toNum(evalExpr(getArg(args, 1, ['length'])!))));
          const st = getState<{ prev: number; ups: number[]; dns: number[] }>(stateKey, () => ({
            prev: NaN, ups: [], dns: [],
          }));
          const mom = Number.isFinite(st.prev) ? src - st.prev : NaN;
          st.prev = src;
          st.ups.push(Number.isFinite(mom) ? Math.max(mom, 0) : NaN);
          st.dns.push(Number.isFinite(mom) ? Math.max(-mom, 0) : NaN);
          if (st.ups.length > len) { st.ups.shift(); st.dns.shift(); }
          if (st.ups.length < len) return NaN;
          let sumU = 0, sumD = 0;
          for (let k = 0; k < len; k++) {
            if (!Number.isFinite(st.ups[k])) return NaN;
            sumU += st.ups[k]; sumD += st.dns[k];
          }
          const tot = sumU + sumD;
          return tot === 0 ? 0 : (100 * (sumU - sumD)) / tot;
        }
        default:
          throw new PineSyntaxError(`Unsupported ta function '${name}'`, line);
      }
    }

    // Strategy order execution calls
    if (name === 'strategy.entry') {
      const id = String(evalExpr(getArg(args, 0, ['id'])!) ?? 'Entry');
      const dirVal = String(evalExpr(getArg(args, 1, ['direction'])!) ?? 'long');
      const dir: 'long' | 'short' = dirVal === 'short' ? 'short' : 'long';
      const qtyExpr = getArg(args, 2, ['qty']);
      const qty = qtyExpr ? toNum(evalExpr(qtyExpr)) : undefined;
      const commentExpr = getArg(args, -1, ['comment']);
      const comment = commentExpr ? String(evalExpr(commentExpr) ?? '') : '';
      const whenExpr = getArg(args, -1, ['when']);
      if (whenExpr && !toBool(evalExpr(whenExpr))) return null;

      pendingOrders.push({
        action: 'entry',
        id,
        direction: dir,
        qty: qty !== undefined && Number.isFinite(qty) && qty > 0 ? qty : undefined,
        comment,
        submitBar: curBarIdx,
      });
      return null;
    }

    if (name === 'strategy.close') {
      const id = String(evalExpr(getArg(args, 0, ['id'])!) ?? '');
      const whenExpr = getArg(args, -1, ['when']);
      if (whenExpr && !toBool(evalExpr(whenExpr))) return null;
      const commentExpr = getArg(args, -1, ['comment']);
      const comment = commentExpr ? String(evalExpr(commentExpr) ?? 'Close') : 'Close';
      pendingOrders.push({ action: 'close', id, comment, submitBar: curBarIdx });
      return null;
    }

    if (name === 'strategy.close_all') {
      const whenExpr = getArg(args, -1, ['when']);
      if (whenExpr && !toBool(evalExpr(whenExpr))) return null;
      const commentExpr = getArg(args, 0, ['comment']);
      const comment = commentExpr ? String(evalExpr(commentExpr) ?? 'Close All') : 'Close All';
      pendingOrders.push({ action: 'close_all', id: '', comment, submitBar: curBarIdx });
      return null;
    }

    if (name === 'strategy.cancel') {
      const id = String(evalExpr(getArg(args, 0, ['id'])!) ?? '');
      if (id) {
        pendingOrders = pendingOrders.filter((o) => o.id !== id);
        exitRules.delete(id);
      }
      return null;
    }

    if (name === 'strategy.cancel_all') {
      pendingOrders = [];
      exitRules.clear();
      return null;
    }

    if (name === 'strategy.exit') {
      const id = String(evalExpr(getArg(args, 0, ['id'])!) ?? 'Exit');
      const fromEntryExpr = getArg(args, 1, ['from_entry']);
      const fromEntry = fromEntryExpr ? String(evalExpr(fromEntryExpr) ?? '') : '';
      const whenExpr = getArg(args, -1, ['when']);
      if (whenExpr && !toBool(evalExpr(whenExpr))) return null;

      const limitE = getArg(args, -1, ['limit']);
      const stopE = getArg(args, -1, ['stop']);
      const profitE = getArg(args, -1, ['profit']);
      const lossE = getArg(args, -1, ['loss']);
      const tpE = getArg(args, -1, ['trail_points']);
      const toE = getArg(args, -1, ['trail_offset']);
      const qpE = getArg(args, -1, ['qty_percent']);
      const commentE = getArg(args, -1, ['comment']);

      const prev = exitRules.get(id);
      const limitVal = limitE ? toNum(evalExpr(limitE)) : undefined;
      const stopVal = stopE ? toNum(evalExpr(stopE)) : undefined;
      const profitVal = profitE ? toNum(evalExpr(profitE)) : undefined;
      const lossVal = lossE ? toNum(evalExpr(lossE)) : undefined;
      const trailPts = tpE ? toNum(evalExpr(tpE)) : undefined;
      const trailOff = toE ? toNum(evalExpr(toE)) : undefined;

      exitRules.set(id, {
        id,
        fromEntry,
        limit: limitVal !== undefined && Number.isFinite(limitVal) ? limitVal : undefined,
        stop: stopVal !== undefined && Number.isFinite(stopVal) ? stopVal : undefined,
        profit: profitVal !== undefined && Number.isFinite(profitVal) ? profitVal : undefined,
        loss: lossVal !== undefined && Number.isFinite(lossVal) ? lossVal : undefined,
        trailPoints: trailPts !== undefined && Number.isFinite(trailPts) ? trailPts : undefined,
        trailOffset: trailOff !== undefined && Number.isFinite(trailOff) ? trailOff : undefined,
        qtyPercent: qpE ? toNum(evalExpr(qpE)) : 100,
        comment: commentE ? String(evalExpr(commentE) ?? id) : id,
        trailingActive: prev?.trailingActive ?? false,
        trailingBestPrice: prev?.trailingBestPrice ?? NaN,
      });
      return null;
    }

    // Plotting calls
    if (name === 'plot') {
      const seriesArg = getArg(args, 0, ['series']);
      const val = seriesArg ? toNum(evalExpr(seriesArg)) : NaN;
      const colorE = getArg(args, 2, ['color']);
      const barColorVal = colorE ? evalExpr(colorE) : undefined;
      const barColorStr = typeof barColorVal === 'string' && barColorVal.length > 0 && barColorVal !== 'na' ? barColorVal : undefined;
      const id = `plot_${callId}`;
      let series = plotMap.get(id);
      if (!series) {
        const titleE = getArg(args, 1, ['title']);
        const lwE = getArg(args, 3, ['linewidth']);
        const styleE = getArg(args, 4, ['style']);
        const forceOvE = getArg(args, -1, ['force_overlay']);
        const title = titleE ? String(evalExpr(titleE) ?? `Plot ${plotMap.size + 1}`) : `Plot ${plotMap.size + 1}`;
        const palette = ['#2962ff', '#f59e0b', '#a855f7', '#089981', '#f23645', '#eab308'];
        const color = barColorStr ?? palette[plotMap.size % palette.length];
        const linewidth = lwE ? Math.max(1, Math.min(4, toNum(evalExpr(lwE)))) : 1.5;
        const styleRaw = styleE ? String(evalExpr(styleE) ?? 'line') : 'line';
        const style =
          styleRaw === 'stepline' ||
          styleRaw === 'histogram' ||
          styleRaw === 'circles' ||
          styleRaw === 'area' ||
          styleRaw === 'linebr'
            ? styleRaw
            : 'line';
        const forceOverlay = forceOvE ? toBool(evalExpr(forceOvE)) : false;

        series = {
          id,
          title,
          color,
          linewidth,
          style,
          overlay: forceOverlay || config.overlay,
          values: new Array<number | null>(bars.length).fill(null),
        };
        plotMap.set(id, series);
      }
      series.values[curBarIdx] = Number.isFinite(val) ? val : null;
      if (barColorStr) {
        if (!series.barColors) {
          series.barColors = new Array<string>(bars.length).fill(series.color);
        }
        series.barColors[curBarIdx] = barColorStr;
      }
      return id;
    }

    if (name === 'hline') {
      const id = `hline_${callId}`;
      if (!hlineSeen.has(id)) {
        hlineSeen.add(id);
        const priceArg = getArg(args, 0, ['price']);
        const price = priceArg ? toNum(evalExpr(priceArg)) : NaN;
        const titleE = getArg(args, 1, ['title']);
        const colorE = getArg(args, 2, ['color']);
        const lsE = getArg(args, 3, ['linestyle']);
        const forceOvE = getArg(args, -1, ['force_overlay']);
        const lsRaw = lsE ? String(evalExpr(lsE) ?? 'dashed') : 'dashed';
        if (Number.isFinite(price)) {
          hlines.push({
            id,
            price,
            title: titleE ? String(evalExpr(titleE) ?? '') : '',
            color: colorE ? String(evalExpr(colorE) ?? '#64748b') : '#64748b',
            linestyle: lsRaw === 'solid' || lsRaw === 'dotted' ? lsRaw : 'dashed',
            overlay: forceOvE ? toBool(evalExpr(forceOvE)) : config.overlay,
          });
        }
      }
      return id;
    }

    if (name === 'plotshape' || name === 'plotchar') {
      const seriesArg = getArg(args, 0, ['series']);
      const show = seriesArg ? toBool(evalExpr(seriesArg)) : false;
      if (show) {
        const id = `shape_${callId}`;
        let sh = shapeMap.get(id);
        if (!sh) {
          const titleE = getArg(args, 1, ['title']);
          const styleE = name === 'plotchar' ? undefined : getArg(args, 2, ['style']);
          const locE = getArg(args, 3, ['location']);
          const colE = getArg(args, 4, ['color']);
          const txtE = getArg(args, name === 'plotchar' ? 2 : 5, name === 'plotchar' ? ['char', 'text'] : ['text']);
          const locRaw = locE ? String(evalExpr(locE) ?? 'abovebar') : 'abovebar';
          sh = {
            id,
            title: titleE ? String(evalExpr(titleE) ?? 'Signal') : 'Signal',
            style: styleE ? String(evalExpr(styleE) ?? 'triangleup') : 'triangleup',
            location:
              locRaw === 'belowbar' || locRaw === 'top' || locRaw === 'bottom' || locRaw === 'absolute'
                ? locRaw
                : 'abovebar',
            color: colE ? String(evalExpr(colE) ?? '#38bdf8') : '#38bdf8',
            text: txtE ? String(evalExpr(txtE) ?? '') : '',
            bars: [],
          };
          shapeMap.set(id, sh);
        }
        sh.bars.push(curBarIdx);
      }
      return null;
    }

    if (name === 'bgcolor') {
      const cExpr = getArg(args, 0, ['color']);
      if (cExpr) {
        const c = evalExpr(cExpr);
        if (typeof c === 'string' && c.length > 0 && c !== 'na') {
          bgColors.push({ barIndex: curBarIdx, color: c });
        }
      }
      return null;
    }

    // Real fill() rendering (solid, per-bar color, and TradingView top/bottom vertical gradients!)
    if (name === 'fill') {
      const p1Arg = getArg(args, 0, ['plot1', 'hline1']);
      const p2Arg = getArg(args, 1, ['plot2', 'hline2']);
      const p1Val = p1Arg ? evalExpr(p1Arg) : null;
      const p2Val = p2Arg ? evalExpr(p2Arg) : null;
      const h1 = typeof p1Val === 'string' ? p1Val : '';
      const h2 = typeof p2Val === 'string' ? p2Val : '';
      if (h1 && h2) {
        const id = `fill_${callId}`;
        let fDef = fillMap.get(id);
        if (!fDef) {
          const isHline = h1.startsWith('hline_') && h2.startsWith('hline_');
          const p1Series = !isHline ? plotMap.get(h1) : undefined;
          const p2Series = !isHline ? plotMap.get(h2) : undefined;
          fDef = {
            id,
            plot1Id: isHline ? undefined : h1,
            plot2Id: isHline ? undefined : h2,
            hline1Id: isHline ? h1 : undefined,
            hline2Id: isHline ? h2 : undefined,
            overlay: p1Series?.overlay ?? p2Series?.overlay ?? config.overlay,
            paneId: p1Series?.paneId ?? p2Series?.paneId,
          };
          fillMap.set(id, fDef);
        }
        const topValE = getArg(args, -1, ['top_value']);
        const botValE = getArg(args, -1, ['bottom_value']);
        const topColE = getArg(args, -1, ['top_color']);
        const botColE = getArg(args, -1, ['bottom_color']);
        const colE = getArg(args, 2, ['color']);

        if (topColE || botColE) {
          if (!fDef.topColors) fDef.topColors = new Array<string | null>(bars.length).fill(null);
          if (!fDef.bottomColors) fDef.bottomColors = new Array<string | null>(bars.length).fill(null);
          const tc = topColE ? evalExpr(topColE) : null;
          const bc = botColE ? evalExpr(botColE) : null;
          fDef.topColors[curBarIdx] = typeof tc === 'string' && tc !== 'na' ? tc : null;
          fDef.bottomColors[curBarIdx] = typeof bc === 'string' && bc !== 'na' ? bc : null;
          if (topValE) {
            if (!fDef.topValues) fDef.topValues = new Array<number | null>(bars.length).fill(null);
            const tv = toNum(evalExpr(topValE));
            fDef.topValues[curBarIdx] = Number.isFinite(tv) ? tv : null;
          }
          if (botValE) {
            if (!fDef.bottomValues) fDef.bottomValues = new Array<number | null>(bars.length).fill(null);
            const bv = toNum(evalExpr(botValE));
            fDef.bottomValues[curBarIdx] = Number.isFinite(bv) ? bv : null;
          }
        } else if (colE) {
          const cv = evalExpr(colE);
          const cs = typeof cv === 'string' && cv.length > 0 && cv !== 'na' ? cv : null;
          if (!fDef.color && cs) fDef.color = cs;
          if (!fDef.barColors) fDef.barColors = new Array<string | null>(bars.length).fill(null);
          fDef.barColors[curBarIdx] = cs;
        }
      }
      return null;
    }

    // User-Defined Type constructor: TypeName.new(...)
    if (name.endsWith('.new')) {
      const typeName = name.slice(0, -4);
      const tFields = typeDefs.get(typeName);
      if (tFields) {
        const fields: Record<string, PineVal> = {};
        for (let i = 0; i < tFields.length; i++) {
          const f = tFields[i];
          const argExpr = getArg(args, i, [f.name]) ?? f.defaultExpr;
          fields[f.name] = argExpr ? evalExpr(argExpr) : NaN;
        }
        return { __pineType: 'udt', typeName, fields };
      }
    }

    // Real chart.point.* constructors (Pine Script v5/v6)
    if (name.startsWith('chart.point.')) {
      const fn = name.slice(12);
      if (fn === 'from_index') {
        const idx = toNum(evalExpr(getArg(args, 0, ['index']) ?? { kind: 'num', value: curBarIdx, line }));
        const price = toNum(evalExpr(getArg(args, 1, ['price']) ?? { kind: 'num', value: NaN, line }));
        return { __pineType: 'chart.point', index: Math.round(idx), price };
      }
      if (fn === 'from_time') {
        const tm = toNum(evalExpr(getArg(args, 0, ['time']) ?? { kind: 'num', value: bar.time * 1000, line }));
        const price = toNum(evalExpr(getArg(args, 1, ['price']) ?? { kind: 'num', value: NaN, line }));
        const bestIdx = resolveTimeToBarIndex(tm);
        return { __pineType: 'chart.point', index: bestIdx, price, time: tm };
      }
      if (fn === 'now') {
        const price = toNum(evalExpr(getArg(args, 0, ['price']) ?? { kind: 'num', value: bar.close, line }));
        return { __pineType: 'chart.point', index: curBarIdx, price };
      }
      if (fn === 'new') {
        const timeArg = getArg(args, 0, ['time']);
        const idxArg = getArg(args, 1, ['index']);
        const priceArg = getArg(args, 2, ['price']);
        const tm = timeArg ? toNum(evalExpr(timeArg)) : NaN;
        const rawIdx = idxArg ? toNum(evalExpr(idxArg)) : NaN;
        const price = priceArg ? toNum(evalExpr(priceArg)) : NaN;
        const resolvedIdx = Number.isFinite(rawIdx)
          ? Math.round(rawIdx)
          : Number.isFinite(tm)
            ? resolveTimeToBarIndex(tm)
            : curBarIdx;
        return {
          __pineType: 'chart.point',
          index: resolvedIdx,
          price,
          time: Number.isFinite(tm) ? tm : undefined,
        };
      }
      if (fn === 'copy') {
        const p = args[0] ? evalExpr(args[0].expr) : null;
        return isPineChartPoint(p) ? { ...p } : null;
      }
      return null;
    }

    // Real polyline.* drawing engine
    if (name.startsWith('polyline.')) {
      const fn = name.slice(9);
      if (fn === 'new') {
        const ptsArg = getArg(args, 0, ['points']);
        const ptsVal = ptsArg ? evalExpr(ptsArg) : null;
        const pts: PinePolylinePoint[] = [];
        if (Array.isArray(ptsVal)) {
          for (const item of ptsVal) {
            if (isPineChartPoint(item) && Number.isFinite(item.index) && Number.isFinite(item.price)) {
              pts.push({ index: item.index, price: item.price });
            }
          }
        }
        const closedE = getArg(args, 2, ['closed']);
        const lineColE = getArg(args, 4, ['line_color']);
        const fillColE = getArg(args, 5, ['fill_color']);
        const lsE = getArg(args, 6, ['line_style']);
        const lwE = getArg(args, 7, ['line_width']);
        const forceOvE = getArg(args, -1, ['force_overlay']);
        const lcVal = lineColE ? evalExpr(lineColE) : null;
        const fcVal = fillColE ? evalExpr(fillColE) : null;
        const lsVal = lsE ? String(evalExpr(lsE) ?? 'solid') : 'solid';
        const lineWidth = lwE ? Math.max(1, Math.min(5, toNum(evalExpr(lwE)))) : 1.5;
        const id = `poly_${nextPolyId++}`;
        if (pts.length >= 2) {
          polylineMap.set(id, {
            id,
            points: pts,
            lineColor: typeof lcVal === 'string' && lcVal !== 'na' ? lcVal : '#2962ff',
            fillColor: typeof fcVal === 'string' && fcVal !== 'na' ? fcVal : undefined,
            lineWidth: Number.isFinite(lineWidth) ? lineWidth : 1.5,
            lineStyle: lsVal.includes('dash') ? 'dashed' : lsVal.includes('dot') ? 'dotted' : 'solid',
            closed: closedE ? toBool(evalExpr(closedE)) : false,
            overlay: forceOvE ? toBool(evalExpr(forceOvE)) : config.overlay,
          });
        }
        return id;
      }
      if (fn === 'delete') {
        const idVal = args[0] ? evalExpr(args[0].expr) : null;
        if (typeof idVal === 'string') polylineMap.delete(idVal);
        return null;
      }
      return null;
    }

    // Real line.* drawing engine
    if (name.startsWith('line.')) {
      const fn = name.slice(5);
      if (fn === 'new') {
        const fpArg = getArg(args, -1, ['first_point']);
        const spArg = getArg(args, -1, ['second_point']);
        const firstVal = fpArg ? evalExpr(fpArg) : args[0] && !args[0].name ? evalExpr(args[0].expr) : null;
        const isPointOverload = Boolean(fpArg || spArg || isPineChartPoint(firstVal));

        let x1: number;
        let y1: number;
        let x2: number;
        let y2: number;
        let xlocRaw: string;
        let extE: Expr | undefined;
        let colE: Expr | undefined;
        let styE: Expr | undefined;
        let wE: Expr | undefined;

        if (isPointOverload) {
          const secondVal = spArg
            ? evalExpr(spArg)
            : args[1] && !args[1].name
              ? evalExpr(args[1].expr)
              : null;
          const p1 = isPineChartPoint(firstVal) ? firstVal : null;
          const p2 = isPineChartPoint(secondVal) ? secondVal : null;
          x1 = p1 ? p1.index : NaN;
          y1 = p1 ? p1.price : NaN;
          x2 = p2 ? p2.index : NaN;
          y2 = p2 ? p2.price : NaN;
          const xlocE = getArg(args, 2, ['xloc']);
          xlocRaw = xlocE ? String(evalExpr(xlocE) ?? 'bar_index') : 'bar_index';
          extE = getArg(args, 3, ['extend']);
          colE = getArg(args, 4, ['color']);
          styE = getArg(args, 5, ['style']);
          wE = getArg(args, 6, ['width']);
        } else {
          const rawX1 = toNum(evalExpr(getArg(args, 0, ['x1']) ?? { kind: 'num', value: curBarIdx, line }));
          y1 = toNum(evalExpr(getArg(args, 1, ['y1']) ?? { kind: 'num', value: NaN, line }));
          const rawX2 = toNum(evalExpr(getArg(args, 2, ['x2']) ?? { kind: 'num', value: curBarIdx, line }));
          y2 = toNum(evalExpr(getArg(args, 3, ['y2']) ?? { kind: 'num', value: NaN, line }));
          const xlocE = getArg(args, 4, ['xloc']);
          xlocRaw = xlocE ? String(evalExpr(xlocE) ?? 'bar_index') : 'bar_index';
          x1 = xlocRaw === 'bar_time' ? resolveTimeToBarIndex(rawX1) : rawX1;
          x2 = xlocRaw === 'bar_time' ? resolveTimeToBarIndex(rawX2) : rawX2;
          extE = getArg(args, 5, ['extend']);
          colE = getArg(args, 6, ['color']);
          styE = getArg(args, 7, ['style']);
          wE = getArg(args, 8, ['width']);
        }

        const forceOvE = getArg(args, -1, ['force_overlay']);
        const colVal = colE ? evalExpr(colE) : null;
        const styRaw = styE ? String(evalExpr(styE) ?? 'solid') : 'solid';
        const extRaw = extE ? String(evalExpr(extE) ?? 'none') : 'none';
        const id = `line_${nextLineId++}`;
        setCappedDrawing(lineMap, id, {
          id,
          x1,
          y1,
          x2,
          y2,
          color: typeof colVal === 'string' && colVal !== 'na' ? colVal : '#2962ff',
          width: wE ? Math.max(1, Math.min(5, toNum(evalExpr(wE)))) : 1.2,
          style: styRaw.includes('dash') ? 'dashed' : styRaw.includes('dot') ? 'dotted' : 'solid',
          extend: extRaw === 'left' || extRaw === 'right' || extRaw === 'both' ? extRaw : 'none',
          overlay: forceOvE ? toBool(evalExpr(forceOvE)) : config.overlay,
        });
        return id;
      }
      const idVal = args[0] ? evalExpr(args[0].expr) : null;
      return execLineMethod(fn, idVal, args.slice(1));
    }

    // Real box.* drawing engine (Order Blocks, FVGs, Premium/Discount zones)
    if (name.startsWith('box.')) {
      const fn = name.slice(4);
      if (fn === 'new') {
        const tlArg = getArg(args, -1, ['top_left']);
        const brArg = getArg(args, -1, ['bottom_right']);
        const firstVal = tlArg ? evalExpr(tlArg) : args[0] && !args[0].name ? evalExpr(args[0].expr) : null;
        const isPointOverload = Boolean(tlArg || brArg || isPineChartPoint(firstVal));

        let left: number;
        let top: number;
        let right: number;
        let bottom: number;
        let borderColE: Expr | undefined;
        let borderWE: Expr | undefined;
        let borderStyE: Expr | undefined;
        let extE: Expr | undefined;
        let bgColE: Expr | undefined;
        let textE: Expr | undefined;
        let textSizeE: Expr | undefined;
        let textColE: Expr | undefined;
        let textHAE: Expr | undefined;
        let textVAE: Expr | undefined;

        if (isPointOverload) {
          const secondVal = brArg
            ? evalExpr(brArg)
            : args[1] && !args[1].name
              ? evalExpr(args[1].expr)
              : null;
          const p1 = isPineChartPoint(firstVal) ? firstVal : null;
          const p2 = isPineChartPoint(secondVal) ? secondVal : null;
          left = p1 ? p1.index : curBarIdx;
          top = p1 ? p1.price : NaN;
          right = p2 ? p2.index : curBarIdx;
          bottom = p2 ? p2.price : NaN;
          borderColE = getArg(args, 2, ['border_color']);
          borderWE = getArg(args, 3, ['border_width']);
          borderStyE = getArg(args, 4, ['border_style']);
          extE = getArg(args, 5, ['extend']);
          bgColE = getArg(args, 7, ['bgcolor']);
          textE = getArg(args, 8, ['text']);
          textSizeE = getArg(args, 9, ['text_size']);
          textColE = getArg(args, 10, ['text_color']);
          textHAE = getArg(args, 11, ['text_halign']);
          textVAE = getArg(args, 12, ['text_valign']);
        } else {
          const xlocE = getArg(args, 8, ['xloc']);
          const xlocRaw = xlocE ? String(evalExpr(xlocE) ?? 'bar_index') : 'bar_index';
          const rawL = toNum(evalExpr(getArg(args, 0, ['left']) ?? { kind: 'num', value: curBarIdx, line }));
          top = toNum(evalExpr(getArg(args, 1, ['top']) ?? { kind: 'num', value: NaN, line }));
          const rawR = toNum(evalExpr(getArg(args, 2, ['right']) ?? { kind: 'num', value: curBarIdx, line }));
          bottom = toNum(evalExpr(getArg(args, 3, ['bottom']) ?? { kind: 'num', value: NaN, line }));
          left = coerceCoordToBarIndex(rawL, xlocRaw);
          right = coerceCoordToBarIndex(rawR, xlocRaw);
          borderColE = getArg(args, 4, ['border_color']);
          borderWE = getArg(args, 5, ['border_width']);
          borderStyE = getArg(args, 6, ['border_style']);
          extE = getArg(args, 7, ['extend']);
          bgColE = getArg(args, 9, ['bgcolor']);
          textE = getArg(args, 10, ['text']);
          textSizeE = getArg(args, 11, ['text_size']);
          textColE = getArg(args, 12, ['text_color']);
          textHAE = getArg(args, 13, ['text_halign']);
          textVAE = getArg(args, 14, ['text_valign']);
        }

        const forceOvE = getArg(args, -1, ['force_overlay']);
        const haRaw = textHAE ? String(evalExpr(textHAE) ?? 'center') : 'center';
        const vaRaw = textVAE ? String(evalExpr(textVAE) ?? 'center') : 'center';
        const id = `box_${nextBoxId++}`;
        setCappedDrawing(boxMap, id, {
          id,
          left,
          top,
          right,
          bottom,
          borderColor: borderColE ? normColorOrTransparent(evalExpr(borderColE), '#2962ff') : '#2962ff',
          borderWidth: borderWE ? Math.max(0, Math.min(5, toNum(evalExpr(borderWE)))) : 1,
          borderStyle: borderStyE ? normLineStyle(evalExpr(borderStyE)) : 'solid',
          bgColor: bgColE ? normColorOrTransparent(evalExpr(bgColE), 'rgba(41,98,255,0.2)') : 'rgba(41,98,255,0.2)',
          extend: extE ? normExtend(evalExpr(extE)) : 'none',
          text: textE ? String(evalExpr(textE) ?? '') : undefined,
          textColor: textColE ? normColorOrTransparent(evalExpr(textColE), '#e2e8f0') : '#e2e8f0',
          textSize: textSizeE ? normDrawSize(evalExpr(textSizeE)) : 'normal',
          textHAlign: haRaw === 'left' || haRaw === 'right' ? haRaw : 'center',
          textVAlign: vaRaw === 'top' || vaRaw === 'bottom' ? vaRaw : 'center',
          overlay: forceOvE ? toBool(evalExpr(forceOvE)) : config.overlay,
        });
        return id;
      }
      const idVal = args[0] ? evalExpr(args[0].expr) : null;
      return execBoxMethod(fn, idVal, args.slice(1));
    }

    // Real label.* drawing engine (BOS, CHoCH, EQH/EQL, HH/LH/HL/LL, Strong/Weak)
    if (name.startsWith('label.')) {
      const fn = name.slice(6);
      if (fn === 'new') {
        const ptArg = getArg(args, -1, ['point']);
        const firstVal = ptArg ? evalExpr(ptArg) : args[0] && !args[0].name ? evalExpr(args[0].expr) : null;
        const isPointOverload = Boolean(ptArg || isPineChartPoint(firstVal));

        let x: number;
        let y: number;
        let textE: Expr | undefined;
        let ylocE: Expr | undefined;
        let colE: Expr | undefined;
        let styE: Expr | undefined;
        let tcE: Expr | undefined;
        let sizeE: Expr | undefined;
        let alignE: Expr | undefined;

        if (isPointOverload) {
          const p = isPineChartPoint(firstVal) ? firstVal : null;
          x = p ? p.index : curBarIdx;
          y = p ? p.price : NaN;
          textE = getArg(args, 1, ['text']);
          ylocE = getArg(args, 3, ['yloc']);
          colE = getArg(args, 4, ['color']);
          styE = getArg(args, 5, ['style']);
          tcE = getArg(args, 6, ['textcolor']);
          sizeE = getArg(args, 7, ['size']);
          alignE = getArg(args, 8, ['textalign']);
        } else {
          const xlocE = getArg(args, 3, ['xloc']);
          const xlocRaw = xlocE ? String(evalExpr(xlocE) ?? 'bar_index') : 'bar_index';
          const rawX = toNum(evalExpr(getArg(args, 0, ['x']) ?? { kind: 'num', value: curBarIdx, line }));
          x = coerceCoordToBarIndex(rawX, xlocRaw);
          y = toNum(evalExpr(getArg(args, 1, ['y']) ?? { kind: 'num', value: NaN, line }));
          textE = getArg(args, 2, ['text']);
          ylocE = getArg(args, 4, ['yloc']);
          colE = getArg(args, 5, ['color']);
          styE = getArg(args, 6, ['style']);
          tcE = getArg(args, 7, ['textcolor']);
          sizeE = getArg(args, 8, ['size']);
          alignE = getArg(args, 9, ['textalign']);
        }

        const forceOvE = getArg(args, -1, ['force_overlay']);
        const ylocRaw = ylocE ? String(evalExpr(ylocE) ?? 'price') : 'price';
        const alignRaw = alignE ? String(evalExpr(alignE) ?? 'center') : 'center';
        const id = `label_${nextLabelId++}`;
        setCappedDrawing(labelMap, id, {
          id,
          x,
          y,
          text: textE ? String(evalExpr(textE) ?? '') : '',
          color: colE ? normColorOrTransparent(evalExpr(colE), '#2962ff') : '#2962ff',
          textColor: tcE ? normColorOrTransparent(evalExpr(tcE), '#ffffff') : '#ffffff',
          style: styE ? normLabelStyle(evalExpr(styE)) : 'labeldown',
          size: sizeE ? normDrawSize(evalExpr(sizeE)) : 'normal',
          yloc: ylocRaw === 'abovebar' || ylocRaw === 'belowbar' ? ylocRaw : 'price',
          textAlign: alignRaw === 'left' || alignRaw === 'right' ? alignRaw : 'center',
          overlay: forceOvE ? toBool(evalExpr(forceOvE)) : config.overlay,
        });
        return id;
      }
      const idVal = args[0] ? evalExpr(args[0].expr) : null;
      return execLabelMethod(fn, idVal, args.slice(1));
    }

    // Real linefill.* engine
    if (name.startsWith('linefill.')) {
      const fn = name.slice(9);
      if (fn === 'new') {
        const l1 = getArg(args, 0, ['line1']);
        const l2 = getArg(args, 1, ['line2']);
        const colE = getArg(args, 2, ['color']);
        const id1 = l1 ? String(evalExpr(l1) ?? '') : '';
        const id2 = l2 ? String(evalExpr(l2) ?? '') : '';
        const id = `linefill_${nextLineFillId++}`;
        if (id1 && id2) {
          setCappedDrawing(lineFillMap, id, {
            id,
            line1Id: id1,
            line2Id: id2,
            color: colE ? normColorOrTransparent(evalExpr(colE), 'rgba(41,98,255,0.12)') : 'rgba(41,98,255,0.12)',
            overlay: config.overlay,
          });
        }
        return id;
      }
      const idVal = args[0] ? evalExpr(args[0].expr) : null;
      return execLineFillMethod(fn, idVal, args.slice(1));
    }

    // Real barcolor() candle coloring
    if (name === 'barcolor') {
      const colArg = getArg(args, 0, ['color']);
      const offArg = getArg(args, 1, ['offset']);
      const c = colArg ? normColorOrTransparent(evalExpr(colArg), 'transparent') : 'transparent';
      const off = offArg ? Math.round(toNum(evalExpr(offArg))) : 0;
      const targetBar = curBarIdx + (Number.isFinite(off) ? off : 0);
      if (c !== 'transparent' && targetBar >= 0 && targetBar < bars.length) {
        barColorMap.set(targetBar, c);
      }
      return null;
    }

    // Visual / alert / drawing helpers accepted cleanly so real Pine v6 indicators run without throwing
    if (
      name === 'alertcondition' ||
      name === 'alert' ||
      name === 'plotarrow' ||
      name === 'plotcandle' ||
      name === 'plotbar' ||
      name === 'runtime.error' ||
      name.startsWith('table.') ||
      name.startsWith('log.')
    ) {
      if (name.endsWith('.new')) {
        return `${name.split('.')[0]}_${nextDrawId++}`;
      }
      if (name.includes('.get_')) return NaN;
      return null;
    }

    // Single-timeframe fallback for request.security / request.security_lower_tf
    if (name === 'request.security' || name === 'request.security_lower_tf') {
      const exprArg = getArg(args, 2, ['expression']);
      return exprArg ? evalExpr(exprArg) : NaN;
    }

    if (name === 'timeframe.in_seconds') {
      const tfMap: Record<string, number> = {
        '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
        '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200,
        '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000,
      };
      return tfMap[interval] ?? 86400;
    }

    // User-defined function call
    const ufn = userFuncs.get(name);
    if (ufn) {
      const callerDepth = localScopes.length;
      const scope = new Map<string, PineVal>();
      const exprScope = new Map<string, { expr: Expr; scopeDepth: number }>();
      for (let p = 0; p < ufn.params.length; p++) {
        const argE = getArg(args, p, [ufn.params[p]]);
        if (argE) {
          scope.set(ufn.params[p], evalExpr(argE));
          exprScope.set(ufn.params[p], { expr: argE, scopeDepth: callerDepth });
        } else if (ufn.defaults[p]) {
          scope.set(ufn.params[p], evalExpr(ufn.defaults[p]!));
          exprScope.set(ufn.params[p], { expr: ufn.defaults[p]!, scopeDepth: callerDepth });
        } else {
          scope.set(ufn.params[p], NaN);
        }
      }
      const prevPrefix = callPrefix;
      callPrefix = `${prevPrefix}/${name}@${callId}`;
      localScopes.push(scope);
      localExprScopes.push(exprScope);
      let ret: PineVal = null;
      for (const s of ufn.body) {
        ret = execStmt(s);
      }
      localExprScopes.pop();
      localScopes.pop();
      callPrefix = prevPrefix;
      return ret;
    }

    throw new PineSyntaxError(`Unknown function '${name}'`, line);
  };

  function evalExpr(expr: Expr, assignedVarName?: string): PineVal {
    switch (expr.kind) {
      case 'num': return expr.value;
      case 'str': return expr.value;
      case 'bool': return expr.value;
      case 'na': return NaN;
      case 'ident': return getVarValue(expr.name, 0);
      case 'tuple': return expr.items.map((it) => evalExpr(it));
      case 'unary': {
        const v = evalExpr(expr.expr);
        if (expr.op === '-') return -toNum(v);
        if (expr.op === '+') return +toNum(v);
        if (expr.op === 'not') return !toBool(v);
        return v;
      }
      case 'binary': {
        if (expr.op === 'and') {
          const l = toBool(evalExpr(expr.left));
          if (!l) return false;
          return toBool(evalExpr(expr.right));
        }
        if (expr.op === 'or') {
          const l = toBool(evalExpr(expr.left));
          if (l) return true;
          return toBool(evalExpr(expr.right));
        }
        const lv = evalExpr(expr.left);
        const rv = evalExpr(expr.right);
        if (expr.op === '+' && (typeof lv === 'string' || typeof rv === 'string')) {
          return String(lv ?? '') + String(rv ?? '');
        }
        const ln = toNum(lv);
        const rn = toNum(rv);
        switch (expr.op) {
          case '+': return ln + rn;
          case '-': return ln - rn;
          case '*': return ln * rn;
          case '/': return rn === 0 ? NaN : ln / rn;
          case '%': return rn === 0 ? NaN : ln % rn;
          case '<': return Number.isFinite(ln) && Number.isFinite(rn) && ln < rn;
          case '<=': return Number.isFinite(ln) && Number.isFinite(rn) && ln <= rn;
          case '>': return Number.isFinite(ln) && Number.isFinite(rn) && ln > rn;
          case '>=': return Number.isFinite(ln) && Number.isFinite(rn) && ln >= rn;
          case '==':
            if (typeof lv === 'string' || typeof rv === 'string') return lv === rv;
            if (typeof lv === 'boolean' && typeof rv === 'boolean') return lv === rv;
            return Number.isFinite(ln) && Number.isFinite(rn) && ln === rn;
          case '!=':
            if (typeof lv === 'string' || typeof rv === 'string') return lv !== rv;
            if (typeof lv === 'boolean' && typeof rv === 'boolean') return lv !== rv;
            return Number.isFinite(ln) && Number.isFinite(rn) && ln !== rn;
          default: return NaN;
        }
      }
      case 'ternary': {
        return toBool(evalExpr(expr.cond))
          ? evalExpr(expr.thenExpr)
          : evalExpr(expr.elseExpr);
      }
      case 'index': {
        const offset = Math.max(0, Math.round(toNum(evalExpr(expr.index))));
        if (expr.target.kind === 'ident') {
          return getVarValue(expr.target.name, offset);
        }
        // Fallback for indexed expressions: track by AST position
        const v = evalExpr(expr.target);
        const key = `idx_${expr.line}_${expr.target.kind}`;
        const hist = getState<PineVal[]>(key, () => []);
        hist[curBarIdx] = v;
        const targetBar = curBarIdx - offset;
        return targetBar >= 0 && targetBar < hist.length ? hist[targetBar] : NaN;
      }
      case 'field': {
        const obj = evalExpr(expr.target);
        if (isPineUdtObject(obj)) return obj.fields[expr.field] ?? NaN;
        if (isPineChartPoint(obj)) {
          if (expr.field === 'index') return obj.index;
          if (expr.field === 'price') return obj.price;
          if (expr.field === 'time') return obj.time ?? NaN;
        }
        return NaN;
      }
      case 'methodCall': {
        const targetVal = evalExpr(expr.target);
        if (Array.isArray(targetVal)) {
          if (ARRAY_METHODS.has(expr.method)) {
            return evalArrayOp(expr.method, targetVal, expr.args);
          }
        }
        if (isPineMap(targetVal) && MAP_METHODS.has(expr.method)) {
          return evalMapOp(expr.method, targetVal, expr.args);
        }
        if (isPineUdtObject(targetVal) && expr.method === 'copy') {
          return { __pineType: 'udt', typeName: targetVal.typeName, fields: { ...targetVal.fields } };
        }
        if (isPineMatrix(targetVal)) {
          return evalMatrixOp(expr.method, targetVal, expr.args);
        }
        const uMethod = userFuncs.get(expr.method);
        if (uMethod?.isMethod) {
          const callerDepth = localScopes.length;
          const scope = new Map<string, PineVal>();
          const exprScope = new Map<string, { expr: Expr; scopeDepth: number }>();
          if (uMethod.params.length > 0) scope.set(uMethod.params[0], targetVal);
          for (let p = 1; p < uMethod.params.length; p++) {
            const argE = getArg(expr.args, p - 1, [uMethod.params[p]]);
            if (argE) {
              scope.set(uMethod.params[p], evalExpr(argE));
              exprScope.set(uMethod.params[p], { expr: argE, scopeDepth: callerDepth });
            } else if (uMethod.defaults[p]) {
              scope.set(uMethod.params[p], evalExpr(uMethod.defaults[p]!));
              exprScope.set(uMethod.params[p], { expr: uMethod.defaults[p]!, scopeDepth: callerDepth });
            } else {
              scope.set(uMethod.params[p], NaN);
            }
          }
          const prevPrefix = callPrefix;
          callPrefix = `${prevPrefix}/${expr.method}@${expr.callId}`;
          localScopes.push(scope);
          localExprScopes.push(exprScope);
          let ret: PineVal = null;
          for (const s of uMethod.body) ret = execStmt(s);
          localExprScopes.pop();
          localScopes.pop();
          callPrefix = prevPrefix;
          return ret;
        }
        if (typeof targetVal === 'string' && targetVal.startsWith('line_') && DRAWING_METHODS.has(expr.method)) {
          return execLineMethod(expr.method, targetVal, expr.args);
        }
        if (typeof targetVal === 'string' && targetVal.startsWith('box_') && DRAWING_METHODS.has(expr.method)) {
          return execBoxMethod(expr.method, targetVal, expr.args);
        }
        if (typeof targetVal === 'string' && targetVal.startsWith('label_') && DRAWING_METHODS.has(expr.method)) {
          return execLabelMethod(expr.method, targetVal, expr.args);
        }
        if (typeof targetVal === 'string' && targetVal.startsWith('linefill_') && DRAWING_METHODS.has(expr.method)) {
          return execLineFillMethod(expr.method, targetVal, expr.args);
        }
        if (typeof targetVal === 'string' && targetVal.startsWith('poly_') && expr.method === 'delete') {
          polylineMap.delete(targetVal);
          return null;
        }
        if (
          !isPineMatrix(targetVal) &&
          !Array.isArray(targetVal) &&
          (DRAWING_METHODS.has(expr.method) || expr.method.startsWith('set_') || expr.method.startsWith('get_'))
        ) {
          return (DRAWING_GETTER_METHODS.has(expr.method) || expr.method.startsWith('get_')) ? NaN : null;
        }
        return NaN;
      }
      case 'call':
        return evalCall(expr, assignedVarName);
      case 'ifexpr': {
        for (const br of expr.branches) {
          if (toBool(evalExpr(br.cond))) {
            let last: PineVal = null;
            for (const s of br.body) last = execStmt(s);
            return last;
          }
        }
        let last: PineVal = null;
        for (const s of expr.elseBody) last = execStmt(s);
        return last;
      }
      case 'switch': {
        const subjVal = expr.subject ? evalExpr(expr.subject) : undefined;
        for (const c of expr.cases) {
          const match =
            c.cond === undefined
              ? true
              : subjVal !== undefined
                ? evalExpr(c.cond) === subjVal
                : toBool(evalExpr(c.cond));
          if (match) {
            let last: PineVal = null;
            for (const s of c.body) last = execStmt(s);
            return last;
          }
        }
        return NaN;
      }
    }
  };

  function execStmt(stmt: Stmt): PineVal {
    if (breakFlag || continueFlag) return null;
    switch (stmt.kind) {
      case 'funcDef':
      case 'enumDef':
      case 'typeDef':
        return null;
      case 'break':
        breakFlag = true;
        return null;
      case 'continue':
        continueFlag = true;
        return null;
      case 'assign': {
        if (stmt.isVar) {
          if (localScopes.length > 0) {
            let fv = funcVarValues.get(callPrefix);
            if (!fv) {
              fv = new Map<string, PineVal>();
              funcVarValues.set(callPrefix, fv);
            }
            if (!fv.has(stmt.target)) {
              const val = evalExpr(stmt.expr, stmt.target);
              fv.set(stmt.target, val);
              return val;
            }
            return fv.get(stmt.target)!;
          }
          if (!varInitialized.has(stmt.target)) {
            const val = evalExpr(stmt.expr, stmt.target);
            setVarValue(stmt.target, val);
            varInitialized.add(stmt.target);
            return val;
          }
          return varValues.get(stmt.target) ?? NaN;
        }
        if (stmt.op === '=' || stmt.op === ':=') {
          const val = evalExpr(stmt.expr, stmt.target);
          setVarValue(stmt.target, val, stmt.op === '=' && localScopes.length > 0);
          return val;
        }
        const curr = toNum(getVarValue(stmt.target, 0));
        const rhs = toNum(evalExpr(stmt.expr));
        const next =
          stmt.op === '+='
            ? curr + rhs
            : stmt.op === '-='
              ? curr - rhs
              : stmt.op === '*='
                ? curr * rhs
                : stmt.op === '/='
                  ? rhs === 0
                    ? NaN
                    : curr / rhs
                  : curr % rhs;
        setVarValue(stmt.target, next);
        return next;
      }
      case 'tupleAssign': {
        const res = evalExpr(stmt.expr);
        const arr = Array.isArray(res) ? res : [res];
        for (let i = 0; i < stmt.targets.length; i++) {
          if (stmt.targets[i] !== '_') {
            setVarValue(stmt.targets[i], arr[i] ?? NaN, localScopes.length > 0);
          }
        }
        return res;
      }
      case 'expr':
        return evalExpr(stmt.expr);
      case 'if': {
        for (const br of stmt.branches) {
          if (toBool(evalExpr(br.cond))) {
            let last: PineVal = null;
            for (const s of br.body) {
              last = execStmt(s);
              if (breakFlag || continueFlag) break;
            }
            return last;
          }
        }
        let last: PineVal = null;
        for (const s of stmt.elseBody) {
          last = execStmt(s);
          if (breakFlag || continueFlag) break;
        }
        return last;
      }
      case 'switch': {
        const subjVal = stmt.subject ? evalExpr(stmt.subject) : undefined;
        for (const c of stmt.cases) {
          const match =
            c.cond === undefined
              ? true
              : subjVal !== undefined
                ? evalExpr(c.cond) === subjVal
                : toBool(evalExpr(c.cond));
          if (match) {
            let last: PineVal = null;
            for (const s of c.body) {
              last = execStmt(s);
              if (breakFlag || continueFlag) break;
            }
            return last;
          }
        }
        return null;
      }
      case 'forIn': {
        const iter = evalExpr(stmt.iterable);
        if (!Array.isArray(iter)) return null;
        const inFn = localScopes.length > 0;
        for (let idx = 0; idx < iter.length && idx < 5000; idx++) {
          if (stmt.indexVar) setVarValue(stmt.indexVar, idx, inFn);
          setVarValue(stmt.valueVar, iter[idx], inFn);
          continueFlag = false;
          for (const s of stmt.body) {
            execStmt(s);
            if (breakFlag || continueFlag) break;
          }
          if (breakFlag) break;
        }
        breakFlag = false;
        continueFlag = false;
        return null;
      }
      case 'for': {
        const start = Math.round(toNum(evalExpr(stmt.start)));
        const end = Math.round(toNum(evalExpr(stmt.end)));
        const step = stmt.step ? Math.round(toNum(evalExpr(stmt.step))) : start <= end ? 1 : -1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || step === 0) return null;
        let guard = 0;
        const maxIter = 5000;
        const inFn = localScopes.length > 0;
        if (step > 0) {
          for (let v = start; v <= end && guard < maxIter; v += step, guard++) {
            setVarValue(stmt.varName, v, inFn);
            continueFlag = false;
            for (const s of stmt.body) {
              execStmt(s);
              if (breakFlag || continueFlag) break;
            }
            if (breakFlag) break;
          }
        } else {
          for (let v = start; v >= end && guard < maxIter; v += step, guard++) {
            setVarValue(stmt.varName, v, inFn);
            continueFlag = false;
            for (const s of stmt.body) {
              execStmt(s);
              if (breakFlag || continueFlag) break;
            }
            if (breakFlag) break;
          }
        }
        breakFlag = false;
        continueFlag = false;
        return null;
      }
    }
  };

  // Run bar-by-bar simulation
  try {
    for (let i = 0; i < bars.length; i++) {
      curBarIdx = i;
      const bar = bars[i];

      // 1. Fill pending orders from previous bar at this bar's open (standard Pine behavior)
      if (!config.processOrdersOnClose && pendingOrders.length > 0) {
        processPendingOrders(bar.open, i);
      }

      // 2. Evaluate active stop/limit/trailing exits intrabar
      evaluateExitRulesIntrabar(i);

      // 3. Execute Pine Script statements for this bar
      for (const stmt of stmts) {
        execStmt(stmt);
      }

      // 4. Optional same-bar close execution
      if (config.processOrdersOnClose && pendingOrders.length > 0) {
        processPendingOrders(bar.close, i);
      }

      // 5. Commit user variable history for [n] series lookups
      for (const [k, v] of varValues.entries()) {
        let hist = varHistory.get(k);
        if (!hist) {
          hist = new Array<PineVal>(bars.length).fill(NaN);
          varHistory.set(k, hist);
        }
        hist[i] = v;
      }

      // 6. Mark-to-market equity snapshot
      const eq = currentEquity(bar.close);
      if (eq > peakEquity) peakEquity = eq;
      const ddAbs = peakEquity - eq;
      const ddPct = peakEquity > 0 ? (ddAbs / peakEquity) * 100 : 0;
      const bhEq = buyHoldShares * bar.close;

      equityCurve.push({
        barIndex: i,
        time: bar.time,
        date: bar.date,
        equity: eq,
        buyHoldEquity: bhEq,
        drawdownPct: -ddPct,
        drawdownAbs: -ddAbs,
        returnPct: config.initialCapital > 0 ? ((eq - config.initialCapital) / config.initialCapital) * 100 : 0,
        buyHoldReturnPct:
          config.initialCapital > 0 ? ((bhEq - config.initialCapital) / config.initialCapital) * 100 : 0,
        positionQty: currentPositionQty(),
      });
    }
  } catch (err) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const line = err instanceof PineSyntaxError ? err.line : 1;
    const col = err instanceof PineSyntaxError ? err.col : 1;
    diagnostics.push({
      severity: 'error',
      line,
      column: col,
      message: err instanceof Error ? err.message : 'Runtime error during backtest.',
    });
    return {
      ok: false,
      executionMs: Math.round((t1 - t0) * 10) / 10,
      config,
      inputs,
      appliedInputValues,
      plots: Array.from(plotMap.values()),
      hlines,
      plotShapes: Array.from(shapeMap.values()),
      bgColors,
      fills: Array.from(fillMap.values()),
      polylines: Array.from(polylineMap.values()),
      lines: Array.from(lineMap.values()).filter(
        (ln) => Number.isFinite(ln.x1) && Number.isFinite(ln.y1) && Number.isFinite(ln.x2) && Number.isFinite(ln.y2)
      ),
      boxes: Array.from(boxMap.values()).filter(
        (bx) => Number.isFinite(bx.left) && Number.isFinite(bx.top) && Number.isFinite(bx.right) && Number.isFinite(bx.bottom)
      ),
      labels: Array.from(labelMap.values()).filter(
        (lb) => Number.isFinite(lb.x) && Number.isFinite(lb.y)
      ),
      lineFills: Array.from(lineFillMap.values()),
      barColors: Array.from(barColorMap.entries()).map(([barIndex, color]) => ({ barIndex, color })),
      trades,
      equityCurve,
      metrics: emptyMetrics(config.initialCapital),
      diagnostics,
    };
  }

  // Append open positions as mark-to-market open trades
  let openPositionPnl = 0;
  if (bars.length > 0 && openLots.length > 0) {
    const lastBar = bars[bars.length - 1];
    for (const lot of openLots) {
      const grossPnl =
        lot.direction === 'long'
          ? (lastBar.close - lot.entryPrice) * lot.qty
          : (lot.entryPrice - lastBar.close) * lot.qty;
      const netPnl = grossPnl - lot.entryCommission;
      const entryVal = lot.entryPrice * lot.qty;
      openPositionPnl += netPnl;
      trades.push({
        id: tradeCounter++,
        entryId: lot.entryId,
        exitId: 'Open',
        direction: lot.direction,
        entryBar: lot.entryBar,
        entryTime: lot.entryTime,
        entryDate: lot.entryDate,
        entryPrice: lot.entryPrice,
        exitBar: bars.length - 1,
        exitTime: lastBar.time,
        exitDate: lastBar.date,
        exitPrice: lastBar.close,
        qty: lot.qty,
        entryValue: entryVal,
        commission: lot.entryCommission,
        grossPnl,
        netPnl,
        returnPct: entryVal > 0 ? (netPnl / entryVal) * 100 : 0,
        cumPnl: cumulativePnl + netPnl,
        cumReturnPct:
          config.initialCapital > 0
            ? ((cumulativePnl + netPnl) / config.initialCapital) * 100
            : 0,
        barsHeld: Math.max(0, bars.length - 1 - lot.entryBar),
        mfePct:
          lot.direction === 'long'
            ? ((lot.mfePrice - lot.entryPrice) / lot.entryPrice) * 100
            : ((lot.entryPrice - lot.mfePrice) / lot.entryPrice) * 100,
        maePct:
          lot.direction === 'long'
            ? ((lot.maePrice - lot.entryPrice) / lot.entryPrice) * 100
            : ((lot.entryPrice - lot.maePrice) / lot.entryPrice) * 100,
        entryComment: lot.entryComment,
        exitComment: 'Open position',
        isOpen: true,
      });
    }
  }

  const metrics = computeBacktestMetrics(
    bars,
    equityCurve,
    trades,
    config.initialCapital,
    interval,
    openPositionPnl
  );

  // Subtle compiler info notes
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const executionMs = Math.round((t1 - t0) * 10) / 10;

  diagnostics.push({
    severity: 'info',
    line: 1,
    column: 1,
    message: `Compiled "${config.title}" · ${bars.length} bars · ${trades.filter((t) => !t.isOpen).length} closed trades · ${executionMs}ms`,
  });

  if (trades.length === 0 && !config.isIndicator) {
    diagnostics.push({
      severity: 'warning',
      line: 1,
      column: 1,
      message: 'No trades were triggered on this dataset. Adjust strategy parameters or expand the date range.',
    });
  }

  return {
    ok: true,
    executionMs,
    config,
    inputs,
    appliedInputValues,
    plots: Array.from(plotMap.values()),
    hlines,
    plotShapes: Array.from(shapeMap.values()),
    bgColors,
    fills: Array.from(fillMap.values()),
    polylines: Array.from(polylineMap.values()),
    lines: Array.from(lineMap.values()).filter(
      (ln) => Number.isFinite(ln.x1) && Number.isFinite(ln.y1) && Number.isFinite(ln.x2) && Number.isFinite(ln.y2)
    ),
    boxes: Array.from(boxMap.values()).filter(
      (bx) => Number.isFinite(bx.left) && Number.isFinite(bx.top) && Number.isFinite(bx.right) && Number.isFinite(bx.bottom)
    ),
    labels: Array.from(labelMap.values()).filter(
      (lb) => Number.isFinite(lb.x) && Number.isFinite(lb.y)
    ),
    lineFills: Array.from(lineFillMap.values()),
    barColors: Array.from(barColorMap.entries()).map(([barIndex, color]) => ({ barIndex, color })),
    trades,
    equityCurve,
    metrics,
    diagnostics,
  };
}

// ---------------------------------------------------------------------------
// 7. Parameter Sweep Optimizer
// ---------------------------------------------------------------------------

export function runParameterSweep(
  code: string,
  bars: OHLCVBar[],
  interval: Timeframe,
  baseOverrides: PineInputOverrides,
  param1: { name: string; min: number; max: number; step: number },
  param2?: { name: string; min: number; max: number; step: number },
  maxRuns = 81
): SweepPoint[] {
  const buildVals = (min: number, max: number, step: number): number[] => {
    const safeStep = step > 0 ? step : 1;
    const out: number[] = [];
    for (let v = min; v <= max + safeStep * 1e-6 && out.length < 15; v += safeStep) {
      out.push(Number(v.toFixed(4)));
    }
    return out;
  };

  const v1 = buildVals(param1.min, param1.max, param1.step);
  const v2 = param2 ? buildVals(param2.min, param2.max, param2.step) : [undefined];

  const results: SweepPoint[] = [];
  let runs = 0;

  for (const x of v1) {
    for (const y of v2) {
      if (runs >= maxRuns) break;
      runs += 1;
      const overrides: PineInputOverrides = {
        ...baseOverrides,
        [param1.name]: x,
      };
      if (param2 && y !== undefined) {
        overrides[param2.name] = y;
      }
      const res = runPineBacktest(code, bars, interval, overrides);
      if (!res.ok) continue;
      const m = res.metrics;
      const score = m.sharpeRatio * 0.5 + (m.netProfitPct / 20) * 0.35 - (m.maxDrawdownPct / 20) * 0.15;
      results.push({
        param1Value: x,
        param2Value: y,
        netProfitPct: m.netProfitPct,
        sharpeRatio: m.sharpeRatio,
        maxDrawdownPct: m.maxDrawdownPct,
        profitFactor: m.all.profitFactor,
        winRatePct: m.all.winRatePct,
        totalTrades: m.all.totalTrades,
        score,
      });
    }
  }

  return results.sort((a, b) => b.sharpeRatio - a.sharpeRatio);
}
