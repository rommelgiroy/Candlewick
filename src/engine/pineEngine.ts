import type {
  BacktestMetrics,
  BacktestResult,
  BgColorEvent,
  DiagnosticMessage,
  EquityPoint,
  HLineDef,
  OHLCVBar,
  PineInputDef,
  PineInputOverrides,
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

function tokenize(source: string): Token[] {
  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const tokens: Token[] = [];
  const indentStack: number[] = [0];
  let parenDepth = 0;
  let inBlockComment = false;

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

    // Emit INDENT / DEDENT only at top-level delimiter depth
    if (parenDepth === 0) {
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
            str += next === 'n' ? '\n' : next === 't' ? '\t' : next;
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

      throw new PineSyntaxError(`Unexpected character '${ch}'`, lineNum, col);
    }

    if (parenDepth === 0) {
      tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col: raw.length + 1 });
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
  | { kind: 'funcDef'; name: string; params: string[]; body: Stmt[]; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number };

const TYPE_QUALIFIERS = new Set([
  'int',
  'float',
  'bool',
  'string',
  'color',
  'series',
  'simple',
  'const',
  'input',
  'line',
  'label',
  'box',
  'table',
]);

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

  private isFunctionDefLookahead(): boolean {
    let k = 0;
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

    // User-defined function: myFn(a, b) => ...
    if (this.isFunctionDefLookahead()) {
      const fnName = this.advance().value;
      this.expect('LPAREN');
      const params: string[] = [];
      if (this.peek().type !== 'RPAREN') {
        while (true) {
          // Optional type qualifier(s) before param name (e.g. `series float src`)
          let pTok = this.expect('IDENT');
          while (TYPE_QUALIFIERS.has(pTok.value) && this.peek().type === 'IDENT') {
            pTok = this.advance();
          }
          params.push(pTok.value);
          // Skip optional default value syntax in signature
          if (this.peek().type === 'OP' && this.peek().value === '=') {
            this.advance();
            this.parseExpr();
          }
          if (this.peek().type === 'COMMA') {
            this.advance();
          } else {
            break;
          }
        }
      }
      this.expect('RPAREN');
      this.expect('ARROW');
      const body = this.parseBlock();
      return { kind: 'funcDef', name: fnName, params, body, line: tok.line };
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

    // Variable declaration with optional var/varip + type qualifier
    const savedPos = this.pos;
    let isVar = false;
    if (this.peek().type === 'IDENT' && (this.peek().value === 'var' || this.peek().value === 'varip')) {
      isVar = true;
      this.advance();
    }

    // Skip optional type annotations like `series float` or `int`
    if (
      this.peek().type === 'IDENT' &&
      TYPE_QUALIFIERS.has(this.peek().value) &&
      this.peek(1).type === 'IDENT'
    ) {
      this.advance();
      if (
        this.peek().type === 'IDENT' &&
        TYPE_QUALIFIERS.has(this.peek().value) &&
        this.peek(1).type === 'IDENT'
      ) {
        this.advance();
      }
    }

    if (
      this.peek().type === 'IDENT' &&
      this.peek(1).type === 'OP' &&
      ['=', ':=', '+=', '-=', '*=', '/=', '%='].includes(this.peek(1).value)
    ) {
      const target = this.advance().value;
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

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (this.peek().type === 'LBRACKET') {
      const br = this.advance();
      const index = this.parseExpr();
      this.expect('RBRACKET');
      expr = { kind: 'index', target: expr, index, line: br.line };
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

      // Skip Pine v5/v6 generic type params e.g. array.new<float>(0)
      if (
        name.startsWith('array.') &&
        this.peek().type === 'OP' &&
        this.peek().value === '<' &&
        this.peek(1).type === 'IDENT' &&
        this.peek(2).type === 'OP' &&
        this.peek(2).value === '>'
      ) {
        this.advance();
        this.advance();
        this.advance();
      }

      if (this.peek().type === 'LPAREN') {
        this.advance();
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
  'color.gray': '#64748b',
  'color.green': '#10b981',
  'color.lime': '#22c55e',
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
  'label.style_none': 'none',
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
};

function colorWithAlpha(hexOrColor: string, transp: number): string {
  const alpha = Math.max(0, Math.min(1, 1 - transp / 100));
  const c = PINE_COLORS[hexOrColor] ?? hexOrColor;
  if (typeof c === 'string' && c.startsWith('#') && (c.length === 7 || c.length === 4)) {
    const full =
      c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c;
    const r = parseInt(full.slice(1, 3), 16);
    const g = parseInt(full.slice(3, 5), 16);
    const b = parseInt(full.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
  }
  return c;
}

// ---------------------------------------------------------------------------
// 4. Runtime Value Helpers
// ---------------------------------------------------------------------------

type PineVal = number | boolean | string | null | PineVal[];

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
  for (const s of stmts) {
    if (s.kind === 'enumDef') {
      for (const m of s.members) {
        enumMap.set(`${s.name}.${m}`, m);
      }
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
  const taStates = new Map<string, unknown>();

  // Output collectors
  const plotMap = new Map<string, PlotSeries>();
  const hlines: HLineDef[] = [];
  const hlineSeen = new Set<string>();
  const shapeMap = new Map<string, PlotShapeDef>();
  const bgColors: BgColorEvent[] = [];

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
    if (name in ENUM_CONSTANTS) return ENUM_CONSTANTS[name];
    if (enumMap.has(name)) return enumMap.get(name)!;
    if (name === 'last_bar_index') return Math.max(0, bars.length - 1);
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
        name === 'strategy.equity'
      ) {
        return NaN;
      }
      return undefined;
    }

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
      for (let s = localScopes.length - 1; s >= 0; s--) {
        if (localScopes[s].has(name)) return localScopes[s].get(name)!;
      }
    }
    const targetIdx = curBarIdx - offset;
    const builtIn = getBuiltIn(name, targetIdx);
    if (builtIn !== undefined) {
      return targetIdx < 0 ? NaN : builtIn;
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

  const getState = <T,>(key: string, init: () => T): T => {
    if (!taStates.has(key)) {
      taStates.set(key, init());
    }
    return taStates.get(key) as T;
  };

  const evalCall = (
    call: Extract<Expr, { kind: 'call' }>,
    assignedVarName?: string
  ): PineVal => {
    const { name, args, callId, line } = call;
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

    // Array library (Pine Script v6 with negative index support!)
    const resolveArrIdx = (arrLen: number, rawIdx: number): number => {
      const idx = Math.trunc(rawIdx);
      return idx < 0 ? arrLen + idx : idx;
    };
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
      switch (fn) {
        case 'push':
          arrVal.push(args[1] ? evalExpr(args[1].expr) : NaN);
          return null;
        case 'pop':
          return arrVal.length > 0 ? arrVal.pop()! : NaN;
        case 'shift':
          return arrVal.length > 0 ? arrVal.shift()! : NaN;
        case 'unshift':
          arrVal.unshift(args[1] ? evalExpr(args[1].expr) : NaN);
          return null;
        case 'clear':
          arrVal.length = 0;
          return null;
        case 'size':
          return arrVal.length;
        case 'get': {
          const i = resolveArrIdx(arrVal.length, args[1] ? toNum(evalExpr(args[1].expr)) : 0);
          return i >= 0 && i < arrVal.length ? arrVal[i] : NaN;
        }
        case 'set': {
          const i = resolveArrIdx(arrVal.length, args[1] ? toNum(evalExpr(args[1].expr)) : 0);
          const v = args[2] ? evalExpr(args[2].expr) : NaN;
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
        case 'includes': {
          const target = args[1] ? evalExpr(args[1].expr) : NaN;
          return arrVal.includes(target);
        }
        default:
          return NaN;
      }
    }

    // Method-call syntax on array variables (e.g. arr.push(x), arr.get(-1), arr.avg())
    if (name.includes('.') && !name.startsWith('ta.') && !name.startsWith('math.') && !name.startsWith('strategy.') && !name.startsWith('color.') && !name.startsWith('input.')) {
      const dotIdx = name.lastIndexOf('.');
      const targetName = name.slice(0, dotIdx);
      const method = name.slice(dotIdx + 1);
      const targetVal = getVarValue(targetName, 0);
      if (Array.isArray(targetVal)) {
        switch (method) {
          case 'push': targetVal.push(args[0] ? evalExpr(args[0].expr) : NaN); return null;
          case 'pop': return targetVal.length > 0 ? targetVal.pop()! : NaN;
          case 'shift': return targetVal.length > 0 ? targetVal.shift()! : NaN;
          case 'clear': targetVal.length = 0; return null;
          case 'size': return targetVal.length;
          case 'first': return targetVal.length > 0 ? targetVal[0] : NaN;
          case 'last': return targetVal.length > 0 ? targetVal[targetVal.length - 1] : NaN;
          case 'get': {
            const i = resolveArrIdx(targetVal.length, args[0] ? toNum(evalExpr(args[0].expr)) : 0);
            return i >= 0 && i < targetVal.length ? targetVal[i] : NaN;
          }
          case 'set': {
            const i = resolveArrIdx(targetVal.length, args[0] ? toNum(evalExpr(args[0].expr)) : 0);
            const v = args[1] ? evalExpr(args[1].expr) : NaN;
            if (i >= 0 && i < targetVal.length) targetVal[i] = v;
            return null;
          }
          case 'avg': {
            const nums = targetVal.map(toNum).filter(Number.isFinite);
            return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
          }
          case 'sum':
            return targetVal.reduce<number>((s, x) => s + (Number.isFinite(toNum(x)) ? toNum(x) : 0), 0);
          case 'max': {
            const nums = targetVal.map(toNum).filter(Number.isFinite);
            return nums.length > 0 ? Math.max(...nums) : NaN;
          }
          case 'min': {
            const nums = targetVal.map(toNum).filter(Number.isFinite);
            return nums.length > 0 ? Math.min(...nums) : NaN;
          }
        }
      }
    }

    // Color helpers
    if (name === 'color.new') {
      const colArg = getArg(args, 0, ['color']);
      const c = colArg ? String(evalExpr(colArg) ?? '#2962ff') : '#2962ff';
      const transp = toNum(evalExpr(getArg(args, 1, ['transp']) ?? { kind: 'num', value: 0, line }));
      return colorWithAlpha(c, Number.isFinite(transp) ? transp : 0);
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
          const bucket = bar.date.slice(0, 10);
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
      const id = `plot_${callId}`;
      let series = plotMap.get(id);
      if (!series) {
        const titleE = getArg(args, 1, ['title']);
        const colorE = getArg(args, 2, ['color']);
        const lwE = getArg(args, 3, ['linewidth']);
        const styleE = getArg(args, 4, ['style']);
        const forceOvE = getArg(args, -1, ['force_overlay']);
        const title = titleE ? String(evalExpr(titleE) ?? `Plot ${plotMap.size + 1}`) : `Plot ${plotMap.size + 1}`;
        const palette = ['#2962ff', '#f59e0b', '#a855f7', '#089981', '#f23645', '#eab308'];
        const color = colorE ? String(evalExpr(colorE) ?? palette[plotMap.size % palette.length]) : palette[plotMap.size % palette.length];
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
      return val;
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
      return null;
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

    // Visual / alert / drawing helpers accepted cleanly so real Pine v6 indicators run without throwing
    if (
      name === 'fill' ||
      name === 'alertcondition' ||
      name === 'alert' ||
      name === 'barcolor' ||
      name === 'plotarrow' ||
      name === 'plotcandle' ||
      name === 'plotbar' ||
      name === 'runtime.error' ||
      name.startsWith('label.') ||
      name.startsWith('line.') ||
      name.startsWith('box.') ||
      name.startsWith('table.') ||
      name.startsWith('polyline.') ||
      name.startsWith('log.')
    ) {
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
      const scope = new Map<string, PineVal>();
      for (let p = 0; p < ufn.params.length; p++) {
        const argE = getArg(args, p, [ufn.params[p]]);
        scope.set(ufn.params[p], argE ? evalExpr(argE) : NaN);
      }
      const prevPrefix = callPrefix;
      callPrefix = `${prevPrefix}/${name}@${callId}`;
      localScopes.push(scope);
      let ret: PineVal = null;
      for (const s of ufn.body) {
        ret = execStmt(s);
      }
      localScopes.pop();
      callPrefix = prevPrefix;
      return ret;
    }

    throw new PineSyntaxError(`Unknown function '${name}'`, line);
  };

  const evalExpr = (expr: Expr, assignedVarName?: string): PineVal => {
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

  const execStmt = (stmt: Stmt): PineVal => {
    if (breakFlag || continueFlag) return null;
    switch (stmt.kind) {
      case 'funcDef':
      case 'enumDef':
        return null;
      case 'break':
        breakFlag = true;
        return null;
      case 'continue':
        continueFlag = true;
        return null;
      case 'assign': {
        if (stmt.isVar) {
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
        for (let idx = 0; idx < iter.length && idx < 5000; idx++) {
          if (stmt.indexVar) setVarValue(stmt.indexVar, idx);
          setVarValue(stmt.valueVar, iter[idx]);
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
        if (step > 0) {
          for (let v = start; v <= end && guard < maxIter; v += step, guard++) {
            setVarValue(stmt.varName, v);
            continueFlag = false;
            for (const s of stmt.body) {
              execStmt(s);
              if (breakFlag || continueFlag) break;
            }
            if (breakFlag) break;
          }
        } else {
          for (let v = start; v >= end && guard < maxIter; v += step, guard++) {
            setVarValue(stmt.varName, v);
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
