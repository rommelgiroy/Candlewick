// Incremental / causal Technical Analysis helper state types matching Pine Script v5 semantics

export interface RollingWindowState {
  values: number[];
}

export interface EmaState {
  prev: number;
  count: number;
  seedSum: number;
}

export interface RmaState {
  prev: number;
  count: number;
  seedSum: number;
}

export interface RsiState {
  prevSrc: number;
  avgGain: number;
  avgLoss: number;
  count: number;
  gainSum: number;
  lossSum: number;
}

export interface MacdState {
  fast: EmaState;
  slow: EmaState;
  signal: EmaState;
}

export interface AtrState {
  prevClose: number;
  rma: RmaState;
}

export interface SupertrendState {
  atr: AtrState;
  prevUpper: number;
  prevLower: number;
  prevClose: number;
  prevDir: number;
  prevSt: number;
  initialized: boolean;
}

export interface DmiState {
  prevHigh: number;
  prevLow: number;
  prevClose: number;
  trRma: RmaState;
  plusDmRma: RmaState;
  minusDmRma: RmaState;
  adxRma: RmaState;
  hasPrev: boolean;
}

export interface CrossState {
  prevA: number;
  prevB: number;
  hasPrev: boolean;
}

export interface BarsSinceState {
  count: number;
}

export interface ValueWhenState {
  history: number[];
}

export interface CumState {
  sum: number;
}

export interface VwapState {
  cumPV: number;
  cumVol: number;
  lastBucket: string;
}

export function isNa(v: number): boolean {
  return !Number.isFinite(v);
}

export function stepSma(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let sum = 0;
  for (let i = 0; i < state.values.length; i++) {
    const v = state.values[i];
    if (isNa(v)) return NaN;
    sum += v;
  }
  return sum / n;
}

export function stepEma(state: EmaState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  if (isNa(src)) return state.prev;
  const alpha = 2 / (n + 1);
  if (isNa(state.prev)) {
    state.count += 1;
    state.seedSum += src;
    if (state.count === n) {
      state.prev = state.seedSum / n;
      return state.prev;
    }
    return NaN;
  }
  state.prev = alpha * src + (1 - alpha) * state.prev;
  return state.prev;
}

export function stepRma(state: RmaState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  if (isNa(src)) return state.prev;
  const alpha = 1 / n;
  if (isNa(state.prev)) {
    state.count += 1;
    state.seedSum += src;
    if (state.count === n) {
      state.prev = state.seedSum / n;
      return state.prev;
    }
    return NaN;
  }
  state.prev = alpha * src + (1 - alpha) * state.prev;
  return state.prev;
}

export function stepWma(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let norm = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = state.values[i];
    if (isNa(v)) return NaN;
    const w = i + 1;
    norm += w;
    sum += v * w;
  }
  return sum / norm;
}

export function stepVwma(
  pvState: RollingWindowState,
  volState: RollingWindowState,
  src: number,
  vol: number,
  len: number
): number {
  const n = Math.max(1, Math.round(len));
  const safeVol = isNa(vol) ? 0 : vol;
  pvState.values.push(isNa(src) ? NaN : src * safeVol);
  volState.values.push(safeVol);
  if (pvState.values.length > n) pvState.values.shift();
  if (volState.values.length > n) volState.values.shift();
  if (pvState.values.length < n) return NaN;
  let pvSum = 0;
  let vSum = 0;
  for (let i = 0; i < n; i++) {
    if (isNa(pvState.values[i])) return NaN;
    pvSum += pvState.values[i];
    vSum += volState.values[i];
  }
  return vSum === 0 ? NaN : pvSum / vSum;
}

export function stepStdev(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i])) return NaN;
    sum += state.values[i];
  }
  const mean = sum / n;
  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = state.values[i] - mean;
    varSum += d * d;
  }
  return Math.sqrt(varSum / n);
}

export function stepHighest(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i])) return NaN;
    if (state.values[i] > max) max = state.values[i];
  }
  return max;
}

export function stepLowest(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i])) return NaN;
    if (state.values[i] < min) min = state.values[i];
  }
  return min;
}

export function stepRsi(state: RsiState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  if (isNa(src)) return NaN;
  if (isNa(state.prevSrc)) {
    state.prevSrc = src;
    return NaN;
  }
  const change = src - state.prevSrc;
  state.prevSrc = src;
  const gain = Math.max(change, 0);
  const loss = Math.max(-change, 0);

  if (isNa(state.avgGain)) {
    state.count += 1;
    state.gainSum += gain;
    state.lossSum += loss;
    if (state.count === n) {
      state.avgGain = state.gainSum / n;
      state.avgLoss = state.lossSum / n;
    } else {
      return NaN;
    }
  } else {
    state.avgGain = (state.avgGain * (n - 1) + gain) / n;
    state.avgLoss = (state.avgLoss * (n - 1) + loss) / n;
  }

  if (state.avgLoss === 0) return 100;
  if (state.avgGain === 0) return 0;
  const rs = state.avgGain / state.avgLoss;
  return 100 - 100 / (1 + rs);
}

export function stepTr(prevClose: number, high: number, low: number, handleNa = false): number {
  if (isNa(prevClose)) {
    return handleNa ? high - low : NaN;
  }
  return Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
}

export function stepAtr(state: AtrState, high: number, low: number, close: number, len: number): number {
  const tr = stepTr(state.prevClose, high, low, true);
  state.prevClose = close;
  return stepRma(state.rma, tr, len);
}

export function stepMacd(
  state: MacdState,
  src: number,
  fastLen: number,
  slowLen: number,
  sigLen: number
): [number, number, number] {
  const f = stepEma(state.fast, src, fastLen);
  const s = stepEma(state.slow, src, slowLen);
  const macdLine = isNa(f) || isNa(s) ? NaN : f - s;
  const sigLine = stepEma(state.signal, macdLine, sigLen);
  const hist = isNa(macdLine) || isNa(sigLine) ? NaN : macdLine - sigLine;
  return [macdLine, sigLine, hist];
}

export function stepSupertrend(
  state: SupertrendState,
  high: number,
  low: number,
  close: number,
  factor: number,
  atrPeriod: number
): [number, number] {
  const atr = stepAtr(state.atr, high, low, close, atrPeriod);
  if (isNa(atr)) {
    state.prevClose = close;
    return [NaN, 1];
  }
  const hl2 = (high + low) / 2;
  let upperBand = hl2 + factor * atr;
  let lowerBand = hl2 - factor * atr;

  if (!state.initialized) {
    state.initialized = true;
    state.prevUpper = upperBand;
    state.prevLower = lowerBand;
    state.prevClose = close;
    state.prevDir = -1;
    state.prevSt = lowerBand;
    return [lowerBand, -1];
  }

  lowerBand = lowerBand > state.prevLower || state.prevClose < state.prevLower ? lowerBand : state.prevLower;
  upperBand = upperBand < state.prevUpper || state.prevClose > state.prevUpper ? upperBand : state.prevUpper;

  let dir = state.prevDir;
  let st = NaN;
  if (state.prevSt === state.prevUpper) {
    dir = close > upperBand ? -1 : 1;
  } else {
    dir = close < lowerBand ? 1 : -1;
  }
  st = dir === -1 ? lowerBand : upperBand;

  state.prevUpper = upperBand;
  state.prevLower = lowerBand;
  state.prevClose = close;
  state.prevDir = dir;
  state.prevSt = st;
  return [st, dir];
}

export function stepDmi(
  state: DmiState,
  high: number,
  low: number,
  close: number,
  diLen: number,
  adxSmooth: number
): [number, number, number] {
  if (!state.hasPrev) {
    state.hasPrev = true;
    state.prevHigh = high;
    state.prevLow = low;
    state.prevClose = close;
    return [NaN, NaN, NaN];
  }
  const up = high - state.prevHigh;
  const down = state.prevLow - low;
  const plusDm = up > down && up > 0 ? up : 0;
  const minusDm = down > up && down > 0 ? down : 0;
  const tr = stepTr(state.prevClose, high, low, true);

  state.prevHigh = high;
  state.prevLow = low;
  state.prevClose = close;

  const smTr = stepRma(state.trRma, tr, diLen);
  const smPlus = stepRma(state.plusDmRma, plusDm, diLen);
  const smMinus = stepRma(state.minusDmRma, minusDm, diLen);

  if (isNa(smTr) || smTr === 0 || isNa(smPlus) || isNa(smMinus)) {
    return [NaN, NaN, NaN];
  }
  const plusDi = (100 * smPlus) / smTr;
  const minusDi = (100 * smMinus) / smTr;
  const sum = plusDi + minusDi;
  const dx = sum === 0 ? 0 : (100 * Math.abs(plusDi - minusDi)) / sum;
  const adx = stepRma(state.adxRma, dx, adxSmooth);
  return [plusDi, minusDi, adx];
}

export function stepCci(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i])) return NaN;
    sum += state.values[i];
  }
  const mean = sum / n;
  let devSum = 0;
  for (let i = 0; i < n; i++) {
    devSum += Math.abs(state.values[i] - mean);
  }
  const meanDev = devSum / n;
  return meanDev === 0 ? 0 : (src - mean) / (0.015 * meanDev);
}

export function stepChange(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n + 1) state.values.shift();
  if (state.values.length <= n) return NaN;
  const prev = state.values[0];
  if (isNa(prev) || isNa(src)) return NaN;
  return src - prev;
}

export function stepRoc(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n + 1) state.values.shift();
  if (state.values.length <= n) return NaN;
  const prev = state.values[0];
  if (isNa(prev) || isNa(src) || prev === 0) return NaN;
  return ((src - prev) / prev) * 100;
}

export function stepRising(state: RollingWindowState, src: number, len: number): boolean {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n + 1) state.values.shift();
  if (state.values.length <= n) return false;
  const curr = state.values[state.values.length - 1];
  if (isNa(curr)) return false;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i]) || curr <= state.values[i]) return false;
  }
  return true;
}

export function stepFalling(state: RollingWindowState, src: number, len: number): boolean {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n + 1) state.values.shift();
  if (state.values.length <= n) return false;
  const curr = state.values[state.values.length - 1];
  if (isNa(curr)) return false;
  for (let i = 0; i < n; i++) {
    if (isNa(state.values[i]) || curr >= state.values[i]) return false;
  }
  return true;
}

export function stepCross(
  state: CrossState,
  a: number,
  b: number,
  mode: 'over' | 'under' | 'both'
): boolean {
  if (!state.hasPrev) {
    state.prevA = a;
    state.prevB = b;
    state.hasPrev = true;
    return false;
  }
  const pa = state.prevA;
  const pb = state.prevB;
  state.prevA = a;
  state.prevB = b;
  if (isNa(pa) || isNa(pb) || isNa(a) || isNa(b)) return false;
  const over = pa <= pb && a > b;
  const under = pa >= pb && a < b;
  if (mode === 'over') return over;
  if (mode === 'under') return under;
  return over || under;
}

export interface ObvState {
  prevClose: number;
  obv: number;
}

export function stepObv(state: ObvState, close: number, volume: number): number {
  if (isNa(state.prevClose)) {
    state.prevClose = close;
    return state.obv;
  }
  if (close > state.prevClose) state.obv += volume;
  else if (close < state.prevClose) state.obv -= volume;
  state.prevClose = close;
  return state.obv;
}

export interface MfiState {
  prevTyp: number;
  pos: number[];
  neg: number[];
}

export function stepMfi(state: MfiState, src: number, volume: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  if (isNa(state.prevTyp)) {
    state.prevTyp = src;
    return NaN;
  }
  const mf = src * volume;
  state.pos.push(src > state.prevTyp ? mf : 0);
  state.neg.push(src < state.prevTyp ? mf : 0);
  state.prevTyp = src;
  if (state.pos.length > n) state.pos.shift();
  if (state.neg.length > n) state.neg.shift();
  if (state.pos.length < n) return NaN;
  const posSum = state.pos.reduce((a, b) => a + b, 0);
  const negSum = state.neg.reduce((a, b) => a + b, 0);
  if (negSum === 0) return 100;
  return 100 - 100 / (1 + posSum / negSum);
}

export function stepPercentRank(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n + 1) state.values.shift();
  if (state.values.length <= n || isNa(src)) return NaN;
  let lessEq = 0;
  for (let i = 0; i < n; i++) {
    if (state.values[i] <= src) lessEq += 1;
  }
  return (lessEq / n) * 100;
}

export function stepMedian(state: RollingWindowState, src: number, len: number): number {
  const n = Math.max(1, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  const sorted = [...state.values].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function stepLinreg(state: RollingWindowState, src: number, len: number, offset = 0): number {
  const n = Math.max(2, Math.round(len));
  state.values.push(src);
  if (state.values.length > n) state.values.shift();
  if (state.values.length < n) return NaN;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  for (let i = 0; i < n; i++) {
    const y = state.values[i];
    if (isNa(y)) return NaN;
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumX2 += i * i;
  }
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return NaN;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return intercept + slope * (n - 1 - offset);
}

