import type {
  CcxtExchangeId,
  DateRange,
  LiveTickerSnapshot,
  MarketDataset,
  OHLCVBar,
  Timeframe,
} from '../types/trading';

export interface CcxtExchangeMeta {
  id: CcxtExchangeId;
  name: string;
  defaultQuote: 'USDT' | 'USD';
}

export const CCXT_EXCHANGES: CcxtExchangeMeta[] = [
  { id: 'binance', name: 'Binance', defaultQuote: 'USDT' },
  { id: 'okx', name: 'OKX', defaultQuote: 'USDT' },
  { id: 'kucoin', name: 'KuCoin', defaultQuote: 'USDT' },
  { id: 'bybit', name: 'Bybit', defaultQuote: 'USDT' },
  { id: 'bitget', name: 'Bitget', defaultQuote: 'USDT' },
  { id: 'coinbase', name: 'Coinbase', defaultQuote: 'USD' },
  { id: 'kraken', name: 'Kraken', defaultQuote: 'USD' },
];

export interface TimeframeOption {
  id: Timeframe;
  label: string;
  seconds: number;
  group: 'Minutes' | 'Hours' | 'Days+';
  quick?: boolean;
}

export const TIMEFRAME_OPTIONS: TimeframeOption[] = [
  { id: '1m', label: '1m', seconds: 60, group: 'Minutes', quick: true },
  { id: '3m', label: '3m', seconds: 180, group: 'Minutes' },
  { id: '5m', label: '5m', seconds: 300, group: 'Minutes', quick: true },
  { id: '15m', label: '15m', seconds: 900, group: 'Minutes', quick: true },
  { id: '30m', label: '30m', seconds: 1800, group: 'Minutes' },
  { id: '1h', label: '1H', seconds: 3600, group: 'Hours', quick: true },
  { id: '2h', label: '2H', seconds: 7200, group: 'Hours' },
  { id: '4h', label: '4H', seconds: 14400, group: 'Hours', quick: true },
  { id: '6h', label: '6H', seconds: 21600, group: 'Hours' },
  { id: '12h', label: '12H', seconds: 43200, group: 'Hours' },
  { id: '1d', label: '1D', seconds: 86400, group: 'Days+', quick: true },
  { id: '3d', label: '3D', seconds: 259200, group: 'Days+' },
  { id: '1w', label: '1W', seconds: 604800, group: 'Days+', quick: true },
  { id: '1M', label: '1M', seconds: 2592000, group: 'Days+' },
];

export function timeframeToSeconds(tf: Timeframe): number {
  return TIMEFRAME_OPTIONS.find((t) => t.id === tf)?.seconds ?? 3600;
}

export function isIntradayTimeframe(tf: Timeframe): boolean {
  return timeframeToSeconds(tf) < 86400;
}

export function isCryptoPair(symbol: string): boolean {
  return symbol.includes('/');
}

export function formatBarDate(timestampSec: number, interval: Timeframe): string {
  const d = new Date(timestampSec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  if (isIntradayTimeframe(interval)) {
    const h = String(d.getUTCHours()).padStart(2, '0');
    const min = String(d.getUTCMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${h}:${min}`;
  }
  return `${y}-${m}-${day}`;
}

export interface TickerPreset {
  symbol: string;
  name: string;
  assetClass: 'Crypto' | 'Index ETF' | 'Equity' | 'Commodity' | 'Bond ETF';
  basePrice: number;
  annualDrift: number;
  annualVol: number;
  currency: string;
}

export const TICKER_PRESETS: TickerPreset[] = [
  { symbol: 'BTC/USDT', name: 'Bitcoin / Tether', assetClass: 'Crypto', basePrice: 94500, annualDrift: 0.36, annualVol: 0.54, currency: 'USDT' },
  { symbol: 'ETH/USDT', name: 'Ethereum / Tether', assetClass: 'Crypto', basePrice: 3320, annualDrift: 0.28, annualVol: 0.62, currency: 'USDT' },
  { symbol: 'SOL/USDT', name: 'Solana / Tether', assetClass: 'Crypto', basePrice: 185, annualDrift: 0.45, annualVol: 0.78, currency: 'USDT' },
  { symbol: 'BNB/USDT', name: 'BNB / Tether', assetClass: 'Crypto', basePrice: 640, annualDrift: 0.25, annualVol: 0.52, currency: 'USDT' },
  { symbol: 'XRP/USDT', name: 'XRP / Tether', assetClass: 'Crypto', basePrice: 2.15, annualDrift: 0.22, annualVol: 0.72, currency: 'USDT' },
  { symbol: 'DOGE/USDT', name: 'Dogecoin / Tether', assetClass: 'Crypto', basePrice: 0.32, annualDrift: 0.25, annualVol: 0.85, currency: 'USDT' },
  { symbol: 'AVAX/USDT', name: 'Avalanche / Tether', assetClass: 'Crypto', basePrice: 38.5, annualDrift: 0.24, annualVol: 0.76, currency: 'USDT' },
  { symbol: 'LINK/USDT', name: 'Chainlink / Tether', assetClass: 'Crypto', basePrice: 22.4, annualDrift: 0.28, annualVol: 0.68, currency: 'USDT' },
  { symbol: 'ADA/USDT', name: 'Cardano / Tether', assetClass: 'Crypto', basePrice: 0.88, annualDrift: 0.18, annualVol: 0.74, currency: 'USDT' },
  { symbol: 'SUI/USDT', name: 'Sui / Tether', assetClass: 'Crypto', basePrice: 3.45, annualDrift: 0.38, annualVol: 0.82, currency: 'USDT' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', assetClass: 'Index ETF', basePrice: 590, annualDrift: 0.13, annualVol: 0.16, currency: 'USD' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', assetClass: 'Index ETF', basePrice: 510, annualDrift: 0.17, annualVol: 0.22, currency: 'USD' },
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'Equity', basePrice: 235, annualDrift: 0.16, annualVol: 0.24, currency: 'USD' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', assetClass: 'Equity', basePrice: 138, annualDrift: 0.42, annualVol: 0.46, currency: 'USD' },
];

export const CRYPTO_WATCHLIST_SYMBOLS = TICKER_PRESETS.filter((t) => t.assetClass === 'Crypto').map(
  (t) => t.symbol
);

// Deterministic PRNG (Mulberry32) so reference fallback datasets remain consistent across reloads
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

export function generateReferenceDataset(
  symbol: string,
  interval: Timeframe,
  range: DateRange = '1y',
  exchange = 'binance'
): MarketDataset {
  const cleanSym = symbol.toUpperCase();
  const preset =
    TICKER_PRESETS.find((t) => t.symbol === cleanSym) ?? {
      symbol: cleanSym,
      name: `${cleanSym} Reference`,
      assetClass: isCryptoPair(cleanSym) ? ('Crypto' as const) : ('Equity' as const),
      basePrice: isCryptoPair(cleanSym) ? 100 : 120,
      annualDrift: 0.14,
      annualVol: isCryptoPair(cleanSym) ? 0.6 : 0.25,
      currency: isCryptoPair(cleanSym) ? cleanSym.split('/')[1] || 'USDT' : 'USD',
    };

  const isCrypto = preset.assetClass === 'Crypto';
  const tfSec = timeframeToSeconds(interval);
  const count = 300;
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = Math.floor(nowSec / tfSec) * tfSec;
  const startSec = alignedEnd - (count - 1) * tfSec;

  const rng = createRng(hashSeed(`${preset.symbol}:${interval}`));
  const secondsPerYear = (isCrypto ? 365 : 252) * 86400;
  const dt = tfSec / secondsPerYear;
  const volStep = preset.annualVol * Math.sqrt(dt);
  const baseDriftStep = preset.annualDrift * dt;

  let regime: 'bull' | 'chop' | 'drawdown' = 'bull';
  let regimeLeft = 45;
  let price = preset.basePrice;
  const bars: OHLCVBar[] = [];

  for (let i = 0; i < count; i++) {
    regimeLeft -= 1;
    if (regimeLeft <= 0) {
      const r = rng();
      if (regime === 'bull') {
        regime = r < 0.65 ? 'chop' : 'drawdown';
        regimeLeft = regime === 'chop' ? 28 + Math.floor(rng() * 35) : 18 + Math.floor(rng() * 26);
      } else if (regime === 'drawdown') {
        regime = r < 0.72 ? 'bull' : 'chop';
        regimeLeft = regime === 'bull' ? 50 + Math.floor(rng() * 60) : 22 + Math.floor(rng() * 30);
      } else {
        regime = r < 0.7 ? 'bull' : 'drawdown';
        regimeLeft = regime === 'bull' ? 45 + Math.floor(rng() * 60) : 16 + Math.floor(rng() * 24);
      }
    }

    const regimeDrift =
      regime === 'bull'
        ? baseDriftStep * 1.4
        : regime === 'drawdown'
          ? -Math.abs(volStep) * 0.22
          : 0;
    const regimeVol =
      regime === 'drawdown' ? volStep * 1.4 : regime === 'chop' ? volStep * 0.8 : volStep;

    const ts = startSec + i * tfSec;
    const gap = gaussian(rng) * regimeVol * 0.12;
    const open = Math.max(price * 0.1, price * (1 + gap));
    const ret = regimeDrift + gaussian(rng) * regimeVol;
    const close = Math.max(open * 0.5, open * Math.exp(ret));

    const bodyHi = Math.max(open, close);
    const bodyLo = Math.min(open, close);
    const wickUp = Math.abs(gaussian(rng)) * regimeVol * 0.45 * bodyHi;
    const wickDn = Math.abs(gaussian(rng)) * regimeVol * 0.45 * bodyLo;
    const high = bodyHi + wickUp;
    const low = Math.max(0.0001, bodyLo - wickDn);

    const baseVol = isCrypto ? 2400 : 12000000;
    const volMult = regime === 'drawdown' ? 1.5 : 1 + Math.abs(ret / Math.max(volStep, 0.0001)) * 0.5;
    const volume = Number((baseVol * volMult * (0.65 + rng() * 0.7)).toFixed(isCrypto ? 2 : 0));

    const decimals = price > 500 ? 2 : price > 10 ? 3 : price > 0.1 ? 4 : 6;
    bars.push({
      time: ts,
      date: formatBarDate(ts, interval),
      open: Number(open.toFixed(decimals)),
      high: Number(high.toFixed(decimals)),
      low: Number(low.toFixed(decimals)),
      close: Number(close.toFixed(decimals)),
      volume,
    });
    price = close;
  }

  return {
    symbol: preset.symbol,
    name: preset.name,
    currency: preset.currency,
    exchange: isCrypto ? exchange : 'REFERENCE',
    interval,
    range,
    source: 'reference',
    bars,
    notice: 'Live exchange feed unavailable — running on deterministic multi-regime reference series.',
  };
}

export async function fetchCcxtDataset(
  exchange: CcxtExchangeId,
  symbol: string,
  timeframe: Timeframe,
  limit = 500,
  sinceMs?: number
): Promise<MarketDataset> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const params = new URLSearchParams({
    exchange,
    symbol: cleanSymbol,
    timeframe,
    limit: String(limit),
  });
  if (typeof sinceMs === 'number' && Number.isFinite(sinceMs) && sinceMs > 0) {
    params.set('since', String(Math.floor(sinceMs)));
  }
  const res = await fetch(`/api/ccxt/ohlcv?${params.toString()}`);
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `CCXT returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as MarketDataset;
  if (!Array.isArray(data.bars) || data.bars.length < 15) {
    throw new Error('Exchange returned insufficient OHLCV candles.');
  }
  return {
    ...data,
    source: 'ccxt',
  };
}

export async function fetchCcxtTicker(
  exchange: CcxtExchangeId,
  symbol: string
): Promise<LiveTickerSnapshot | null> {
  try {
    const params = new URLSearchParams({
      exchange,
      symbol: symbol.trim().toUpperCase(),
    });
    const res = await fetch(`/api/ccxt/ticker?${params.toString()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveTickerSnapshot;
    return Number.isFinite(data.last) && data.last > 0 ? data : null;
  } catch {
    return null;
  }
}

export async function fetchCcxtWatchlistTickers(
  exchange: CcxtExchangeId,
  symbols: string[]
): Promise<Record<string, LiveTickerSnapshot>> {
  try {
    const params = new URLSearchParams({
      exchange,
      symbols: symbols.join(','),
    });
    const res = await fetch(`/api/ccxt/tickers?${params.toString()}`);
    if (!res.ok) return {};
    const data = (await res.json()) as { tickers?: Record<string, LiveTickerSnapshot> };
    return data.tickers ?? {};
  } catch {
    return {};
  }
}

export async function fetchMarketDataset(
  symbol: string,
  interval: Timeframe,
  range: DateRange,
  exchange: CcxtExchangeId = 'binance',
  sinceMs?: number
): Promise<MarketDataset> {
  const cleanSymbol = symbol.trim().toUpperCase() || 'BTC/USDT';

  // Route crypto pairs (e.g. BTC/USDT, ETH/USD) through CCXT
  if (isCryptoPair(cleanSymbol)) {
    try {
      return await fetchCcxtDataset(exchange, cleanSymbol, interval, sinceMs ? 1000 : 500, sinceMs);
    } catch {
      return generateReferenceDataset(cleanSymbol, interval, range, exchange);
    }
  }

  // Equities / ETFs route through Yahoo Finance historical endpoint
  const yahooInterval =
    interval === '1w' || interval === '1M'
      ? '1wk'
      : isIntradayTimeframe(interval)
        ? '1h'
        : '1d';
  try {
    const params = new URLSearchParams({
      symbol: cleanSymbol,
      range,
      interval: yahooInterval,
    });
    const res = await fetch(`/api/market-data?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as MarketDataset;
      if (Array.isArray(data.bars) && data.bars.length >= 15) {
        return {
          ...data,
          interval,
          source: 'yahoo',
        };
      }
    }
  } catch {
    // Fallback cleanly
  }

  return generateReferenceDataset(cleanSymbol, interval, range, exchange);
}

// ---------------------------------------------------------------------------
// Robust CSV OHLCV Parser (TradingView, Yahoo Finance, Binance, Generic)
// ---------------------------------------------------------------------------

export function parseCsvToDataset(csvText: string, fileName: string): MarketDataset {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 10) {
    throw new Error('CSV must contain a header row and at least 10 OHLCV data rows.');
  }

  const splitRow = (row: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  const findCol = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h === c || h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const timeIdx = findCol(['date', 'time', 'timestamp', 'datetime', 'opentime']);
  const openIdx = findCol(['open']);
  const highIdx = findCol(['high']);
  const lowIdx = findCol(['low']);
  const closeIdx = findCol(['adjclose', 'close', 'last', 'price']);
  const volIdx = findCol(['volume', 'vol']);

  if (openIdx === -1 || highIdx === -1 || lowIdx === -1 || closeIdx === -1) {
    throw new Error('CSV headers must include Open, High, Low, and Close columns.');
  }

  const bars: OHLCVBar[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    if (cols.length <= Math.max(openIdx, highIdx, lowIdx, closeIdx)) continue;

    const open = Number(cols[openIdx].replace(/[$,]/g, ''));
    const high = Number(cols[highIdx].replace(/[$,]/g, ''));
    const low = Number(cols[lowIdx].replace(/[$,]/g, ''));
    const close = Number(cols[closeIdx].replace(/[$,]/g, ''));
    const volume = volIdx !== -1 ? Number((cols[volIdx] || '0').replace(/[$,]/g, '')) : 0;

    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) continue;

    let timeSec = 0;
    let dateStr = '';
    if (timeIdx !== -1 && cols[timeIdx]) {
      const rawT = cols[timeIdx];
      const numT = Number(rawT);
      if (Number.isFinite(numT) && numT > 1e8) {
        timeSec = numT > 1e12 ? Math.floor(numT / 1000) : Math.floor(numT);
        dateStr = formatBarDate(timeSec, '1d');
      } else {
        const parsed = Date.parse(rawT);
        if (Number.isFinite(parsed)) {
          timeSec = Math.floor(parsed / 1000);
          const hasTime = /\d{2}:\d{2}/.test(rawT);
          dateStr = formatBarDate(timeSec, hasTime ? '1h' : '1d');
        } else {
          continue;
        }
      }
    } else {
      timeSec = Math.floor(Date.UTC(2024, 0, 1) / 1000) + i * 86400;
      dateStr = formatBarDate(timeSec, '1d');
    }

    bars.push({
      time: timeSec,
      date: dateStr,
      open,
      high: Math.max(open, high, low, close),
      low: Math.min(open, high, low, close),
      close,
      volume: Number.isFinite(volume) ? Math.max(0, Math.round(volume)) : 0,
    });
  }

  bars.sort((a, b) => a.time - b.time);

  if (bars.length < 15) {
    throw new Error('Parsed fewer than 15 valid OHLCV rows from this CSV file.');
  }

  const baseName = fileName.replace(/\.csv$/i, '').toUpperCase().slice(0, 14) || 'CSV';
  return {
    symbol: baseName,
    name: `Uploaded CSV (${fileName})`,
    currency: 'USD',
    exchange: 'CSV',
    interval: '1d',
    range: 'custom',
    source: 'csv',
    bars,
  };
}
