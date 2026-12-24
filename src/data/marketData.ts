import type {
  CcxtExchangeId,
  DateRange,
  LiveTickerSnapshot,
  MarketDataset,
  OHLCVBar,
  Timeframe,
} from '../types/trading';
import { downloadTextFile } from '../utils/storage';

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

export function isForexSymbol(symbol: string): boolean {
  return symbol.toUpperCase().endsWith('=X');
}

export function isFuturesSymbol(symbol: string): boolean {
  return symbol.toUpperCase().endsWith('=F');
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
  assetClass: 'Crypto' | 'Forex' | 'Futures' | 'Index ETF' | 'Equity' | 'Commodity' | 'Bond ETF';
  basePrice: number;
  annualDrift: number;
  annualVol: number;
  currency: string;
}

export const TICKER_PRESETS: TickerPreset[] = [
  // Crypto (CCXT live)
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
  // Forex (Yahoo FX live)
  { symbol: 'EURUSD=X', name: 'EUR/USD Euro Dollar', assetClass: 'Forex', basePrice: 1.084, annualDrift: 0.01, annualVol: 0.08, currency: 'USD' },
  { symbol: 'GBPUSD=X', name: 'GBP/USD Pound Dollar', assetClass: 'Forex', basePrice: 1.268, annualDrift: 0.01, annualVol: 0.09, currency: 'USD' },
  { symbol: 'USDJPY=X', name: 'USD/JPY Dollar Yen', assetClass: 'Forex', basePrice: 152.4, annualDrift: 0.02, annualVol: 0.1, currency: 'JPY' },
  { symbol: 'AUDUSD=X', name: 'AUD/USD Aussie Dollar', assetClass: 'Forex', basePrice: 0.654, annualDrift: 0.01, annualVol: 0.1, currency: 'USD' },
  { symbol: 'USDCAD=X', name: 'USD/CAD Dollar Loonie', assetClass: 'Forex', basePrice: 1.385, annualDrift: 0.01, annualVol: 0.08, currency: 'CAD' },
  { symbol: 'USDCHF=X', name: 'USD/CHF Dollar Franc', assetClass: 'Forex', basePrice: 0.882, annualDrift: 0.0, annualVol: 0.08, currency: 'CHF' },
  { symbol: 'EURGBP=X', name: 'EUR/GBP Euro Pound', assetClass: 'Forex', basePrice: 0.855, annualDrift: 0.0, annualVol: 0.07, currency: 'GBP' },
  { symbol: 'NZDUSD=X', name: 'NZD/USD Kiwi Dollar', assetClass: 'Forex', basePrice: 0.598, annualDrift: 0.0, annualVol: 0.1, currency: 'USD' },
  // Futures (CME / COMEX / NYMEX live)
  { symbol: 'ES=F', name: 'S&P 500 E-Mini Futures', assetClass: 'Futures', basePrice: 5980, annualDrift: 0.12, annualVol: 0.16, currency: 'USD' },
  { symbol: 'NQ=F', name: 'Nasdaq 100 E-Mini Futures', assetClass: 'Futures', basePrice: 21150, annualDrift: 0.16, annualVol: 0.22, currency: 'USD' },
  { symbol: 'YM=F', name: 'Dow Jones E-Mini Futures', assetClass: 'Futures', basePrice: 43800, annualDrift: 0.1, annualVol: 0.15, currency: 'USD' },
  { symbol: 'RTY=F', name: 'Russell 2000 E-Mini Futures', assetClass: 'Futures', basePrice: 2310, annualDrift: 0.11, annualVol: 0.23, currency: 'USD' },
  { symbol: 'GC=F', name: 'Gold Futures (COMEX)', assetClass: 'Futures', basePrice: 2680, annualDrift: 0.11, annualVol: 0.16, currency: 'USD' },
  { symbol: 'SI=F', name: 'Silver Futures (COMEX)', assetClass: 'Futures', basePrice: 31.2, annualDrift: 0.12, annualVol: 0.28, currency: 'USD' },
  { symbol: 'CL=F', name: 'WTI Crude Oil Futures', assetClass: 'Futures', basePrice: 70.5, annualDrift: 0.04, annualVol: 0.34, currency: 'USD' },
  { symbol: 'NG=F', name: 'Natural Gas Futures', assetClass: 'Futures', basePrice: 2.95, annualDrift: 0.02, annualVol: 0.52, currency: 'USD' },
  { symbol: 'BTC=F', name: 'CME Bitcoin Futures', assetClass: 'Futures', basePrice: 95200, annualDrift: 0.36, annualVol: 0.54, currency: 'USD' },
  // Equities & ETFs
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', assetClass: 'Index ETF', basePrice: 590, annualDrift: 0.13, annualVol: 0.16, currency: 'USD' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', assetClass: 'Index ETF', basePrice: 510, annualDrift: 0.17, annualVol: 0.22, currency: 'USD' },
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'Equity', basePrice: 235, annualDrift: 0.16, annualVol: 0.24, currency: 'USD' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', assetClass: 'Equity', basePrice: 138, annualDrift: 0.42, annualVol: 0.46, currency: 'USD' },
];

export const CRYPTO_WATCHLIST_SYMBOLS = TICKER_PRESETS.filter((t) => t.assetClass === 'Crypto').map(
  (t) => t.symbol
);

export const NON_CRYPTO_WATCHLIST_SYMBOLS = TICKER_PRESETS.filter((t) => t.assetClass !== 'Crypto').map(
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
      assetClass: isCryptoPair(cleanSym)
        ? ('Crypto' as const)
        : isForexSymbol(cleanSym)
          ? ('Forex' as const)
          : isFuturesSymbol(cleanSym)
            ? ('Futures' as const)
            : ('Equity' as const),
      basePrice: isCryptoPair(cleanSym) ? 100 : isForexSymbol(cleanSym) ? 1.1 : 120,
      annualDrift: isForexSymbol(cleanSym) ? 0.01 : 0.14,
      annualVol: isCryptoPair(cleanSym) ? 0.6 : isForexSymbol(cleanSym) ? 0.09 : 0.25,
      currency: isCryptoPair(cleanSym) ? cleanSym.split('/')[1] || 'USDT' : 'USD',
    };

  const isCrypto = preset.assetClass === 'Crypto';
  const isFx = preset.assetClass === 'Forex';
  const tfSec = timeframeToSeconds(interval);
  const count = 1500;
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

    const decimals = isFx
      ? cleanSym.includes('JPY')
        ? 3
        : 5
      : price > 500
        ? 2
        : price > 10
          ? 3
          : price > 0.1
            ? 4
            : 6;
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

export async function fetchCcxtOrderBook(
  exchange: CcxtExchangeId,
  symbol: string,
  limit = 50,
  signal?: AbortSignal
): Promise<import('../types/trading').OrderBookSnapshot> {
  const params = new URLSearchParams({
    exchange,
    symbol: symbol.trim().toUpperCase(),
    limit: String(limit),
  });
  const res = await fetch(`/api/ccxt/orderbook?${params.toString()}`, { signal });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as import('../types/trading').OrderBookSnapshot;
}

export async function fetchCcxtTrades(
  exchange: CcxtExchangeId,
  symbol: string,
  limit = 60,
  signal?: AbortSignal
): Promise<import('../types/trading').MarketTradesSnapshot> {
  const params = new URLSearchParams({
    exchange,
    symbol: symbol.trim().toUpperCase(),
    limit: String(limit),
  });
  const res = await fetch(`/api/ccxt/trades?${params.toString()}`, { signal });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as import('../types/trading').MarketTradesSnapshot;
}

export async function fetchYahooWatchlistTickers(
  symbols: string[]
): Promise<Record<string, LiveTickerSnapshot>> {
  if (symbols.length === 0) return {};
  try {
    const params = new URLSearchParams({ symbols: symbols.join(',') });
    const res = await fetch(`/api/yahoo/tickers?${params.toString()}`);
    if (!res.ok) return {};
    const data = (await res.json()) as { tickers?: Record<string, LiveTickerSnapshot> };
    return data.tickers ?? {};
  } catch {
    return {};
  }
}

const DATASET_CACHE_MAX = 40;
const datasetCache = new Map<string, { expiresAt: number; data: MarketDataset }>();
const inflightDatasets = new Map<string, Promise<MarketDataset>>();

function setDatasetCache(key: string, data: MarketDataset, interval: Timeframe) {
  if (datasetCache.size >= DATASET_CACHE_MAX) {
    const oldest = datasetCache.keys().next().value;
    if (oldest) datasetCache.delete(oldest);
  }
  const ttlMs = isIntradayTimeframe(interval) ? 20_000 : 60_000;
  datasetCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

export async function fetchMarketDataset(
  symbol: string,
  interval: Timeframe,
  range: DateRange,
  exchange: CcxtExchangeId = 'binance',
  sinceMs?: number,
  limit = 1500
): Promise<MarketDataset> {
  const cleanSymbol = symbol.trim().toUpperCase() || 'BTC/USDT';
  const useCache = sinceMs === undefined && limit >= 500;
  const cacheKey = `${isCryptoPair(cleanSymbol) ? exchange : 'yahoo'}:${cleanSymbol}:${interval}:${range}:${limit}`;

  if (useCache) {
    const hit = datasetCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
    const existing = inflightDatasets.get(cacheKey);
    if (existing) return existing;
  }

  const run = async (): Promise<MarketDataset> => {
    // Route crypto pairs (e.g. BTC/USDT, ETH/USD) through CCXT
    if (isCryptoPair(cleanSymbol)) {
      try {
        const ds = await fetchCcxtDataset(exchange, cleanSymbol, interval, limit, sinceMs);
        if (useCache) setDatasetCache(cacheKey, ds, interval);
        return ds;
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
          const ds: MarketDataset = {
            ...data,
            interval,
            source: 'yahoo',
          };
          if (useCache) setDatasetCache(cacheKey, ds, interval);
          return ds;
        }
      }
    } catch {
      // Fallback cleanly
    }

    return generateReferenceDataset(cleanSymbol, interval, range, exchange);
  };

  if (!useCache) {
    return run();
  }

  const promise = run().finally(() => {
    inflightDatasets.delete(cacheKey);
  });
  inflightDatasets.set(cacheKey, promise);
  return promise;
}

export interface HistoricalDownloadResult extends MarketDataset {
  actualInterval: Timeframe;
  fromDate: string;
  toDate: string;
  count: number;
  truncated: boolean;
}

export async function fetchHistoricalToPresent(opts: {
  symbol: string;
  exchange: CcxtExchangeId;
  interval: Timeframe;
  fromDate: string;
  toDate?: string;
}): Promise<HistoricalDownloadResult> {
  const params = new URLSearchParams({
    symbol: opts.symbol.trim().toUpperCase(),
    exchange: opts.exchange,
    interval: opts.interval,
    from: opts.fromDate.trim(),
  });
  if (opts.toDate && opts.toDate.trim()) {
    params.set('to', opts.toDate.trim());
  } else {
    params.set('to', 'present');
  }

  const res = await fetch(`/api/history/download?${params.toString()}`);
  const body = (await res.json().catch(() => ({}))) as Partial<HistoricalDownloadResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(body.error || `Historical download failed (HTTP ${res.status})`);
  }
  if (!Array.isArray(body.bars) || body.bars.length === 0) {
    throw new Error('No historical bars returned for that range.');
  }
  return {
    symbol: body.symbol || opts.symbol.toUpperCase(),
    name: body.name || opts.symbol.toUpperCase(),
    currency: body.currency || 'USD',
    exchange: body.exchange || opts.exchange,
    interval: (body.actualInterval || body.interval || opts.interval) as Timeframe,
    actualInterval: (body.actualInterval || body.interval || opts.interval) as Timeframe,
    range: 'max',
    source: (body.source || (isCryptoPair(opts.symbol) ? 'ccxt' : 'yahoo')) as MarketDataset['source'],
    bars: body.bars,
    notice: body.notice,
    fromDate: body.fromDate || body.bars[0].date.slice(0, 10),
    toDate: body.toDate || body.bars[body.bars.length - 1].date.slice(0, 10),
    count: body.count ?? body.bars.length,
    truncated: Boolean(body.truncated),
  };
}

export function exportOhlcvCsv(
  symbol: string,
  interval: string,
  bars: OHLCVBar[],
  fromDate: string,
  toDate: string
): void {
  const safeSym = symbol.replace(/[^A-Za-z0-9_-]/g, '_');
  const lines = ['timestamp,date,open,high,low,close,volume'];
  for (const b of bars) {
    lines.push(`${b.time},"${b.date}",${b.open},${b.high},${b.low},${b.close},${b.volume}`);
  }
  downloadTextFile(
    `${safeSym}_${interval}_${fromDate}_to_${toDate}.csv`,
    lines.join('\n'),
    'text/csv;charset=utf-8'
  );
}

