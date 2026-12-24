import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import ccxt, { type Exchange } from 'ccxt';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
interface UpstreamWs {
  readyState: number;
  send(data: string): void;
  close(): void;
  on(event: 'open' | 'close', cb: () => void): void;
  on(event: 'message', cb: (data: Buffer | string) => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
}
const WsCtor = require('ws') as new (url: string) => UpstreamWs;

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface OHLCVBar {
  time: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface CacheEntry<T> {
  expiresAt: number;
  payload: T;
}

interface DatasetPayload {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  interval: string;
  range: string;
  source: string;
  bars: OHLCVBar[];
}

interface TickerPayload {
  symbol: string;
  exchange: string;
  last: number;
  bid?: number;
  ask?: number;
  open?: number;
  high?: number;
  low?: number;
  changePct?: number;
  quoteVolume?: number;
  baseVolume?: number;
  timestamp: number;
}

interface OrderBookLevel {
  price: number;
  size: number;
  total: number;
}

interface OrderBookPayload {
  symbol: string;
  exchange: string;
  timestamp: number;
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  spread: number | null;
  spreadPct: number | null;
  bidVolume: number;
  askVolume: number;
  imbalancePct: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

interface MarketTradeItem {
  id: string;
  timestamp: number;
  price: number;
  amount: number;
  notional: number;
  side: 'buy' | 'sell';
}

interface MarketTradesPayload {
  symbol: string;
  exchange: string;
  timestamp: number;
  trades: MarketTradeItem[];
}

const marketCache = new Map<string, CacheEntry<DatasetPayload>>();
const ccxtOhlcvCache = new Map<string, CacheEntry<DatasetPayload>>();
const ccxtOhlcvInflight = new Map<string, Promise<DatasetPayload>>();
const ccxtTickerCache = new Map<string, CacheEntry<TickerPayload>>();
const ccxtBatchTickerCache = new Map<string, CacheEntry<Record<string, TickerPayload>>>();
const ccxtOrderBookCache = new Map<string, CacheEntry<OrderBookPayload>>();
const ccxtTradesCache = new Map<string, CacheEntry<MarketTradesPayload>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

const SYMBOL_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;
const CRYPTO_PAIR_REGEX = /^[A-Z0-9]{1,12}\/[A-Z0-9]{1,12}$/;
const ALLOWED_RANGES = new Set(['3mo', '6mo', '1y', '2y', '5y', 'max']);
const ALLOWED_YAHOO_INTERVALS = new Set(['1h', '1d', '1wk']);

const CCXT_EXCHANGES: Array<{ id: string; name: string; defaultQuote: string }> = [
  { id: 'binance', name: 'Binance', defaultQuote: 'USDT' },
  { id: 'okx', name: 'OKX', defaultQuote: 'USDT' },
  { id: 'kucoin', name: 'KuCoin', defaultQuote: 'USDT' },
  { id: 'bybit', name: 'Bybit', defaultQuote: 'USDT' },
  { id: 'bitget', name: 'Bitget', defaultQuote: 'USDT' },
  { id: 'coinbase', name: 'Coinbase', defaultQuote: 'USD' },
  { id: 'kraken', name: 'Kraken', defaultQuote: 'USD' },
];
const ALLOWED_CCXT_EXCHANGES = new Set(CCXT_EXCHANGES.map((e) => e.id));

const ALLOWED_CCXT_TIMEFRAMES = new Set([
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
  '1d',
  '3d',
  '1w',
  '1M',
]);

const INTRADAY_TIMEFRAMES = new Set([
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
]);

const MAX_OHLCV_LIMIT = 10000;
const TIMEFRAME_MS: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
};

function timeframeToMs(tf: string): number {
  return TIMEFRAME_MS[tf] ?? 86_400_000;
}

const exchangeInstances = new Map<string, Exchange>();

function getCcxtExchange(id: string): Exchange {
  const existing = exchangeInstances.get(id);
  if (existing) return existing;
  const ExchangeCtor = (ccxt as unknown as Record<string, new (cfg: object) => Exchange>)[id];
  if (!ExchangeCtor) {
    throw new Error(`Exchange "${id}" is not supported.`);
  }
  const instance = new ExchangeCtor({
    enableRateLimit: true,
    timeout: 8000,
  });
  exchangeInstances.set(id, instance);
  return instance;
}

function getAlternativePair(symbol: string): string | null {
  const [base, quote] = symbol.split('/');
  if (!base || !quote) return null;
  if (quote === 'USDT') return `${base}/USD`;
  if (quote === 'USD') return `${base}/USDT`;
  return null;
}

async function resolveCcxtSymbol(ex: Exchange, rawSymbol: string): Promise<string> {
  if (!ex.markets) {
    await ex.loadMarkets();
  }
  if (ex.markets && ex.markets[rawSymbol]) return rawSymbol;
  const alt = getAlternativePair(rawSymbol);
  if (alt && ex.markets && ex.markets[alt]) return alt;
  // Kraken sometimes aliases BTC as XBT in older symbols, ccxt unifies to BTC/USD
  if (rawSymbol.startsWith('BTC/') && ex.markets && ex.markets['BTC/USDC']) {
    return 'BTC/USDC';
  }
  return rawSymbol;
}

function formatBarDate(timestampSec: number, interval: string): string {
  const d = new Date(timestampSec * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  if (INTRADAY_TIMEFRAMES.has(interval)) {
    const hour = String(d.getUTCHours()).padStart(2, '0');
    const min = String(d.getUTCMinutes()).padStart(2, '0');
    return `${year}-${month}-${day} ${hour}:${min}`;
  }
  return `${year}-${month}-${day}`;
}

function roundPrice(p: number): number {
  if (p >= 1000) return Number(p.toFixed(2));
  if (p >= 1) return Number(p.toFixed(4));
  if (p >= 0.01) return Number(p.toFixed(5));
  return Number(p.toFixed(7));
}

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, ttlMs: number, payload: T, maxSize = 80) {
  if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + ttlMs, payload });
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // CCXT supported exchanges catalog
  app.get('/api/ccxt/exchanges', (_req, res) => {
    res.json({ exchanges: CCXT_EXCHANGES, timeframes: Array.from(ALLOWED_CCXT_TIMEFRAMES) });
  });

  // CCXT live OHLCV endpoint
  app.get('/api/ccxt/ohlcv', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? 'BTC/USDT').trim().toUpperCase();
    const timeframe = String(req.query.timeframe ?? '15m').trim();
    const limitParam = Number(req.query.limit ?? 500);
    const limit = Number.isFinite(limitParam) ? Math.max(30, Math.min(MAX_OHLCV_LIMIT, Math.round(limitParam))) : 500;
    const sinceRaw = req.query.since ? String(req.query.since).trim() : '';
    let sinceMs: number | undefined;
    if (sinceRaw) {
      const asNum = Number(sinceRaw);
      if (Number.isFinite(asNum) && asNum > 1_000_000_000_000) {
        sinceMs = Math.floor(asNum);
      } else {
        const parsed = Date.parse(sinceRaw);
        if (Number.isFinite(parsed) && parsed > 1_000_000_000_000) {
          sinceMs = Math.floor(parsed);
        }
      }
    }

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: `Unsupported exchange "${exchangeId}".` });
      return;
    }
    if (!CRYPTO_PAIR_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid crypto pair format (expected e.g. BTC/USDT).' });
      return;
    }
    if (!ALLOWED_CCXT_TIMEFRAMES.has(timeframe)) {
      res.status(400).json({ error: `Unsupported timeframe "${timeframe}".` });
      return;
    }

    const cacheKey = `${exchangeId}:${rawSymbol}:${timeframe}:${limit}:${sinceMs ?? 'latest'}`;
    const cached = ccxtOhlcvCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      let inflight = ccxtOhlcvInflight.get(cacheKey);
      if (!inflight) {
        inflight = (async (): Promise<DatasetPayload> => {
          const ex = getCcxtExchange(exchangeId);
          const resolvedSymbol = await resolveCcxtSymbol(ex, rawSymbol);

          if (ex.timeframes && !ex.timeframes[timeframe]) {
            const err = new Error(`${exchangeId.toUpperCase()} does not support "${timeframe}" candles.`);
            (err as Error & { status?: number }).status = 400;
            throw err;
          }

          const PAGE_LIMIT = 1000;
          const barMap = new Map<number, OHLCVBar>();
          const appendRows = (rows: unknown[]): { minMs: number; maxMs: number; added: number } => {
            let minMs = Infinity;
            let maxMs = -1;
            let added = 0;
            for (const row of rows) {
              if (!Array.isArray(row)) continue;
              const [tsMs, o, h, l, c, v] = row;
              if (
                typeof tsMs !== 'number' ||
                typeof o !== 'number' ||
                typeof h !== 'number' ||
                typeof l !== 'number' ||
                typeof c !== 'number' ||
                !Number.isFinite(o) ||
                !Number.isFinite(h) ||
                !Number.isFinite(l) ||
                !Number.isFinite(c)
              ) {
                continue;
              }
              if (tsMs < minMs) minMs = tsMs;
              if (tsMs > maxMs) maxMs = tsMs;
              const timeSec = Math.floor(tsMs / 1000);
              if (!barMap.has(timeSec)) added++;
              barMap.set(timeSec, {
                time: timeSec,
                date: formatBarDate(timeSec, timeframe),
                open: roundPrice(o),
                high: roundPrice(Math.max(o, h, l, c)),
                low: roundPrice(Math.min(o, h, l, c)),
                close: roundPrice(c),
                volume: typeof v === 'number' && Number.isFinite(v) ? Number(Math.max(0, v).toFixed(4)) : 0,
              });
            }
            return { minMs, maxMs, added };
          };

          if (limit <= PAGE_LIMIT) {
            const rawCandles = await ex.fetchOHLCV(resolvedSymbol, timeframe, sinceMs, limit);
            if (Array.isArray(rawCandles)) {
              appendRows(rawCandles);
            }
          } else {
            const MAX_PAGES = 24;
            const tfMs = timeframeToMs(timeframe);
            if (sinceMs !== undefined) {
              let cursorMs = sinceMs;
              let lastSeenMs = -1;
              for (let page = 0; page < MAX_PAGES && barMap.size < limit; page++) {
                let rawCandles: unknown[];
                try {
                  rawCandles = await ex.fetchOHLCV(resolvedSymbol, timeframe, cursorMs, PAGE_LIMIT);
                } catch (pageErr) {
                  if (page === 0) throw pageErr;
                  break;
                }
                if (!Array.isArray(rawCandles) || rawCandles.length === 0) break;
                const { maxMs, added } = appendRows(rawCandles);
                if (maxMs <= lastSeenMs || added === 0 || rawCandles.length < 2) break;
                lastSeenMs = maxMs;
                cursorMs = maxMs + 1;
              }
            } else {
              let cursorEndMs = Date.now();
              let lastMinMs = Infinity;
              let stepBars = PAGE_LIMIT;
              for (let page = 0; page < MAX_PAGES && barMap.size < limit; page++) {
                const windowSince = Math.max(0, cursorEndMs - stepBars * tfMs);
                let rawCandles: unknown[];
                try {
                  rawCandles = await ex.fetchOHLCV(
                    resolvedSymbol,
                    timeframe,
                    page === 0 ? undefined : windowSince,
                    PAGE_LIMIT
                  );
                } catch (pageErr) {
                  if (page === 0) throw pageErr;
                  break;
                }
                if (!Array.isArray(rawCandles) || rawCandles.length === 0) break;
                if (page === 0 && rawCandles.length >= 50 && rawCandles.length < PAGE_LIMIT) {
                  stepBars = rawCandles.length;
                }
                const { minMs, added } = appendRows(rawCandles);
                if (!Number.isFinite(minMs) || minMs >= lastMinMs || added === 0) break;
                lastMinMs = minMs;
                cursorEndMs = minMs - 1;
                if (rawCandles.length < 2) break;
              }
            }
          }

          const sortedBars = Array.from(barMap.values()).sort((a, b) => a.time - b.time);
          const bars = sinceMs !== undefined
            ? sortedBars.slice(0, limit)
            : sortedBars.slice(-limit);

          if (bars.length < 15) {
            const err = new Error(`Insufficient ${timeframe} candles returned for ${resolvedSymbol}.`);
            (err as Error & { status?: number }).status = 404;
            throw err;
          }

          const [, quote] = resolvedSymbol.split('/');
          const exMeta = CCXT_EXCHANGES.find((e) => e.id === exchangeId);
          const payload: DatasetPayload = {
            symbol: resolvedSymbol,
            name: `${resolvedSymbol} · ${exMeta?.name ?? exchangeId.toUpperCase()}`,
            currency: quote || 'USDT',
            exchange: exchangeId,
            interval: timeframe,
            range: 'custom',
            source: 'ccxt',
            bars,
          };

          const ttlMs = bars.length > 1000
            ? 30_000
            : INTRADAY_TIMEFRAMES.has(timeframe)
              ? 12_000
              : 60_000;
          setBoundedCache(ccxtOhlcvCache, cacheKey, ttlMs, payload, 64);
          return payload;
        })().finally(() => {
          ccxtOhlcvInflight.delete(cacheKey);
        });
        ccxtOhlcvInflight.set(cacheKey, inflight);
      }

      const payload = await inflight;
      res.json(payload);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      const msg = err instanceof Error ? err.message : 'Exchange OHLCV fetch failed.';
      if (status === 400 || status === 404) {
        res.status(status).json({ error: msg });
        return;
      }
      res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 180)}` });
    }
  });

  // CCXT live single ticker endpoint (used for real-time candle ticking)
  app.get('/api/ccxt/ticker', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? 'BTC/USDT').trim().toUpperCase();

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: 'Unsupported exchange.' });
      return;
    }
    if (!CRYPTO_PAIR_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid crypto pair format.' });
      return;
    }

    const cacheKey = `${exchangeId}:${rawSymbol}`;
    const cached = ccxtTickerCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const ex = getCcxtExchange(exchangeId);
      const resolvedSymbol = await resolveCcxtSymbol(ex, rawSymbol);
      const t = await ex.fetchTicker(resolvedSymbol);
      const last = Number(t.last ?? t.close ?? t.bid ?? t.ask);
      if (!Number.isFinite(last) || last <= 0) {
        res.status(502).json({ error: 'Exchange returned an empty ticker price.' });
        return;
      }
      const payload: TickerPayload = {
        symbol: resolvedSymbol,
        exchange: exchangeId,
        last: roundPrice(last),
        bid: typeof t.bid === 'number' && Number.isFinite(t.bid) ? roundPrice(t.bid) : undefined,
        ask: typeof t.ask === 'number' && Number.isFinite(t.ask) ? roundPrice(t.ask) : undefined,
        open: typeof t.open === 'number' && Number.isFinite(t.open) ? roundPrice(t.open) : undefined,
        high: typeof t.high === 'number' && Number.isFinite(t.high) ? roundPrice(t.high) : undefined,
        low: typeof t.low === 'number' && Number.isFinite(t.low) ? roundPrice(t.low) : undefined,
        changePct:
          typeof t.percentage === 'number' && Number.isFinite(t.percentage)
            ? Number(t.percentage.toFixed(2))
            : undefined,
        quoteVolume:
          typeof t.quoteVolume === 'number' && Number.isFinite(t.quoteVolume)
            ? Number(t.quoteVolume.toFixed(2))
            : undefined,
        baseVolume:
          typeof t.baseVolume === 'number' && Number.isFinite(t.baseVolume)
            ? Number(t.baseVolume.toFixed(4))
            : undefined,
        timestamp: typeof t.timestamp === 'number' && Number.isFinite(t.timestamp) ? t.timestamp : Date.now(),
      };
      setBoundedCache(ccxtTickerCache, cacheKey, 1400, payload, 120);
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ticker fetch failed.';
      res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 140)}` });
    }
  });

  // CCXT batch tickers for Watchlist
  app.get('/api/ccxt/tickers', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbols = String(req.query.symbols ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => CRYPTO_PAIR_REGEX.test(s))
      .slice(0, 20);

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId) || rawSymbols.length === 0) {
      res.status(400).json({ error: 'Invalid exchange or symbols list.' });
      return;
    }

    const cacheKey = `${exchangeId}:${rawSymbols.join(',')}`;
    const cached = ccxtBatchTickerCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ tickers: cached.payload });
      return;
    }

    try {
      const ex = getCcxtExchange(exchangeId);
      if (!ex.markets) await ex.loadMarkets();
      const mapBack = new Map<string, string>();
      const querySymbols: string[] = [];
      for (const s of rawSymbols) {
        const resolved = await resolveCcxtSymbol(ex, s);
        if (ex.markets && ex.markets[resolved]) {
          querySymbols.push(resolved);
          mapBack.set(resolved, s);
        }
      }
      if (querySymbols.length === 0) {
        res.json({ tickers: {} });
        return;
      }

      const rawTickers = await ex.fetchTickers(querySymbols);
      const result: Record<string, TickerPayload> = {};
      for (const [resolved, t] of Object.entries(rawTickers)) {
        const last = Number(t.last ?? t.close ?? t.bid ?? t.ask);
        if (!Number.isFinite(last) || last <= 0) continue;
        const canonical = mapBack.get(resolved) || resolved;
        result[canonical] = {
          symbol: resolved,
          exchange: exchangeId,
          last: roundPrice(last),
          bid: typeof t.bid === 'number' && Number.isFinite(t.bid) ? roundPrice(t.bid) : undefined,
          ask: typeof t.ask === 'number' && Number.isFinite(t.ask) ? roundPrice(t.ask) : undefined,
          high: typeof t.high === 'number' && Number.isFinite(t.high) ? roundPrice(t.high) : undefined,
          low: typeof t.low === 'number' && Number.isFinite(t.low) ? roundPrice(t.low) : undefined,
          changePct:
            typeof t.percentage === 'number' && Number.isFinite(t.percentage)
              ? Number(t.percentage.toFixed(2))
              : undefined,
          quoteVolume:
            typeof t.quoteVolume === 'number' && Number.isFinite(t.quoteVolume)
              ? Number(t.quoteVolume.toFixed(2))
              : undefined,
          timestamp: typeof t.timestamp === 'number' && Number.isFinite(t.timestamp) ? t.timestamp : Date.now(),
        };
      }
      setBoundedCache(ccxtBatchTickerCache, cacheKey, 4500, result, 30);
      res.json({ tickers: result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch ticker fetch failed.';
      res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 140)}` });
    }
  });

  // CCXT live Level-2 order book endpoint (short-TTL cached)
  app.get('/api/ccxt/orderbook', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? 'BTC/USDT').trim().toUpperCase();
    const limitParam = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(limitParam) ? Math.max(10, Math.min(100, Math.round(limitParam))) : 50;

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: `Unsupported exchange "${exchangeId}".` });
      return;
    }
    if (!CRYPTO_PAIR_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid crypto pair format (expected e.g. BTC/USDT).' });
      return;
    }

    const cacheKey = `${exchangeId}:${rawSymbol}:${limit}`;
    const cached = ccxtOrderBookCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const ex = getCcxtExchange(exchangeId);
      const resolvedSymbol = await resolveCcxtSymbol(ex, rawSymbol);
      const book = await ex.fetchOrderBook(resolvedSymbol, limit);

      const cleanBids: Array<[number, number]> = [];
      for (const row of book.bids ?? []) {
        const price = Number(row[0]);
        const size = Number(row[1]);
        if (Number.isFinite(price) && price > 0 && Number.isFinite(size) && size > 0) {
          cleanBids.push([price, size]);
        }
      }
      cleanBids.sort((a, b) => b[0] - a[0]);

      const cleanAsks: Array<[number, number]> = [];
      for (const row of book.asks ?? []) {
        const price = Number(row[0]);
        const size = Number(row[1]);
        if (Number.isFinite(price) && price > 0 && Number.isFinite(size) && size > 0) {
          cleanAsks.push([price, size]);
        }
      }
      cleanAsks.sort((a, b) => a[0] - b[0]);

      let bidTotal = 0;
      const bids: OrderBookLevel[] = cleanBids.slice(0, limit).map(([price, size]) => {
        bidTotal += size;
        return {
          price,
          size,
          total: bidTotal,
        };
      });

      let askTotal = 0;
      const asks: OrderBookLevel[] = cleanAsks.slice(0, limit).map(([price, size]) => {
        askTotal += size;
        return {
          price,
          size,
          total: askTotal,
        };
      });

      const bestBid = bids.length > 0 ? bids[0].price : null;
      const bestAsk = asks.length > 0 ? asks[0].price : null;
      const midPrice =
        bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : bestBid ?? bestAsk;
      const spread =
        bestBid !== null && bestAsk !== null && bestAsk >= bestBid ? bestAsk - bestBid : null;
      const spreadPct =
        spread !== null && midPrice && midPrice > 0 ? (spread / midPrice) * 100 : null;
      const totalVol = bidTotal + askTotal;
      const imbalancePct = totalVol > 0 ? (bidTotal / totalVol) * 100 : 50;

      const payload: OrderBookPayload = {
        symbol: resolvedSymbol,
        exchange: exchangeId,
        timestamp:
          typeof book.timestamp === 'number' && Number.isFinite(book.timestamp)
            ? book.timestamp
            : Date.now(),
        bestBid,
        bestAsk,
        midPrice,
        spread,
        spreadPct,
        bidVolume: bidTotal,
        askVolume: askTotal,
        imbalancePct,
        bids,
        asks,
      };

      setBoundedCache(ccxtOrderBookCache, cacheKey, 800, payload, 60);
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Order book fetch failed.';
      res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 140)}` });
    }
  });

  // CCXT live recent trades tape endpoint (short-TTL cached)
  app.get('/api/ccxt/trades', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? 'BTC/USDT').trim().toUpperCase();
    const limitParam = Number(req.query.limit ?? 60);
    const limit = Number.isFinite(limitParam) ? Math.max(10, Math.min(100, Math.round(limitParam))) : 60;

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: `Unsupported exchange "${exchangeId}".` });
      return;
    }
    if (!CRYPTO_PAIR_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid crypto pair format (expected e.g. BTC/USDT).' });
      return;
    }

    const cacheKey = `${exchangeId}:${rawSymbol}:${limit}`;
    const cached = ccxtTradesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const ex = getCcxtExchange(exchangeId);
      const resolvedSymbol = await resolveCcxtSymbol(ex, rawSymbol);
      const rawTrades = await ex.fetchTrades(resolvedSymbol, undefined, limit);

      const trades: MarketTradeItem[] = [];
      let prevPrice: number | null = null;
      for (const tr of rawTrades) {
        const price = Number(tr.price);
        const amount = Number(tr.amount);
        const ts =
          typeof tr.timestamp === 'number' && Number.isFinite(tr.timestamp)
            ? tr.timestamp
            : Date.now();
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) {
          continue;
        }
        let side: 'buy' | 'sell' = 'buy';
        if (tr.side === 'buy' || tr.side === 'sell') {
          side = tr.side;
        } else if (prevPrice !== null && price < prevPrice) {
          side = 'sell';
        }
        prevPrice = price;
        trades.push({
          id: String(tr.id ?? `${ts}-${price}-${amount}-${trades.length}`),
          timestamp: ts,
          price,
          amount,
          notional: price * amount,
          side,
        });
      }

      trades.sort((a, b) => b.timestamp - a.timestamp);

      const payload: MarketTradesPayload = {
        symbol: resolvedSymbol,
        exchange: exchangeId,
        timestamp: Date.now(),
        trades: trades.slice(0, limit),
      };

      setBoundedCache(ccxtTradesCache, cacheKey, 800, payload, 60);
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Recent trades fetch failed.';
      res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 140)}` });
    }
  });

  // Helper to normalize raw bids/asks into OrderBookPayload
  function buildOrderBookPayload(
    symbol: string,
    exchangeId: string,
    rawBids: Array<[number | string, number | string]>,
    rawAsks: Array<[number | string, number | string]>,
    limit = 60,
    timestamp = Date.now()
  ): OrderBookPayload {
    const cleanBids: Array<[number, number]> = [];
    for (const row of rawBids) {
      const p = Number(row[0]);
      const s = Number(row[1]);
      if (Number.isFinite(p) && p > 0 && Number.isFinite(s) && s > 0) cleanBids.push([p, s]);
    }
    cleanBids.sort((a, b) => b[0] - a[0]);

    const cleanAsks: Array<[number, number]> = [];
    for (const row of rawAsks) {
      const p = Number(row[0]);
      const s = Number(row[1]);
      if (Number.isFinite(p) && p > 0 && Number.isFinite(s) && s > 0) cleanAsks.push([p, s]);
    }
    cleanAsks.sort((a, b) => a[0] - b[0]);

    let bidTotal = 0;
    const bids: OrderBookLevel[] = cleanBids.slice(0, limit).map(([price, size]) => {
      bidTotal += size;
      return { price, size, total: bidTotal };
    });

    let askTotal = 0;
    const asks: OrderBookLevel[] = cleanAsks.slice(0, limit).map(([price, size]) => {
      askTotal += size;
      return { price, size, total: askTotal };
    });

    const bestBid = bids.length > 0 ? bids[0].price : null;
    const bestAsk = asks.length > 0 ? asks[0].price : null;
    const midPrice =
      bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : bestBid ?? bestAsk;
    const spread =
      bestBid !== null && bestAsk !== null && bestAsk >= bestBid ? bestAsk - bestBid : null;
    const spreadPct =
      spread !== null && midPrice && midPrice > 0 ? (spread / midPrice) * 100 : null;
    const totalVol = bidTotal + askTotal;
    const imbalancePct = totalVol > 0 ? (bidTotal / totalVol) * 100 : 50;

    return {
      symbol,
      exchange: exchangeId,
      timestamp,
      bestBid,
      bestAsk,
      midPrice,
      spread,
      spreadPct,
      bidVolume: bidTotal,
      askVolume: askTotal,
      imbalancePct,
      bids,
      asks,
    };
  }

  // Real-time SSE DOM stream: native 100ms exchange WS (Binance / Bybit / OKX) with automatic CCXT fallback
  interface DomStreamHub {
    clients: Set<express.Response>;
    lastBook: OrderBookPayload | null;
    lastTrades: MarketTradeItem[];
    seenIds: Set<string>;
    ws: UpstreamWs | null;
    pollTimer: NodeJS.Timeout | null;
    wsWatchdog: NodeJS.Timeout | null;
    heartbeat: NodeJS.Timeout | null;
    usingFallback: boolean;
    closed: boolean;
    bybitBids: Map<string, number>;
    bybitAsks: Map<string, number>;
    wsPingTimer: NodeJS.Timeout | null;
  }

  const domHubs = new Map<string, DomStreamHub>();

  function broadcastSse(hub: DomStreamHub, event: string, data: unknown) {
    if (hub.clients.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of hub.clients) {
      try {
        client.write(frame);
      } catch {
        hub.clients.delete(client);
      }
    }
  }

  function destroyHub(key: string, hub: DomStreamHub) {
    hub.closed = true;
    if (hub.ws) {
      try {
        hub.ws.close();
      } catch {
        // ignore
      }
      hub.ws = null;
    }
    if (hub.pollTimer) clearTimeout(hub.pollTimer);
    if (hub.wsWatchdog) clearTimeout(hub.wsWatchdog);
    if (hub.heartbeat) clearInterval(hub.heartbeat);
    if (hub.wsPingTimer) clearInterval(hub.wsPingTimer);
    hub.pollTimer = null;
    hub.wsWatchdog = null;
    hub.heartbeat = null;
    hub.wsPingTimer = null;
    domHubs.delete(key);
  }

  function startDomFallbackPoll(hub: DomStreamHub, exchangeId: string, rawSymbol: string) {
    if (hub.closed || hub.usingFallback) return;
    hub.usingFallback = true;
    if (hub.ws) {
      try {
        hub.ws.close();
      } catch {
        // ignore
      }
      hub.ws = null;
    }
    if (hub.wsPingTimer) {
      clearInterval(hub.wsPingTimer);
      hub.wsPingTimer = null;
    }

    const runLoop = async () => {
      if (hub.closed || hub.clients.size === 0) return;
      try {
        const ex = getCcxtExchange(exchangeId);
        const resolved = await resolveCcxtSymbol(ex, rawSymbol);
        const [rawBook, rawTrades] = await Promise.all([
          ex.fetchOrderBook(resolved, 60),
          ex.fetchTrades(resolved, undefined, 80),
        ]);
        if (hub.closed) return;

        const bookPayload = buildOrderBookPayload(
          resolved,
          exchangeId,
          rawBook.bids as Array<[number, number]>,
          rawBook.asks as Array<[number, number]>,
          60,
          typeof rawBook.timestamp === 'number' ? rawBook.timestamp : Date.now()
        );
        hub.lastBook = bookPayload;
        broadcastSse(hub, 'book', bookPayload);

        const fresh: MarketTradeItem[] = [];
        for (const tr of rawTrades) {
          const price = Number(tr.price);
          const amount = Number(tr.amount);
          const ts = typeof tr.timestamp === 'number' ? tr.timestamp : Date.now();
          if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) continue;
          const id = String(tr.id ?? `${ts}-${price}-${amount}`);
          if (hub.seenIds.has(id)) continue;
          hub.seenIds.add(id);
          fresh.push({
            id,
            timestamp: ts,
            price,
            amount,
            notional: price * amount,
            side: tr.side === 'sell' ? 'sell' : 'buy',
          });
        }
        if (hub.seenIds.size > 1200) {
          hub.seenIds = new Set(fresh.map((t) => t.id));
        }
        if (fresh.length > 0) {
          fresh.sort((a, b) => a.timestamp - b.timestamp);
          hub.lastTrades = [...hub.lastTrades, ...fresh].slice(-120);
          broadcastSse(hub, 'trades', fresh);
        }
      } catch {
        // transient exchange error — keep trying softly
      } finally {
        if (!hub.closed && hub.clients.size > 0) {
          hub.pollTimer = setTimeout(() => void runLoop(), 400);
        }
      }
    };

    void runLoop();
  }

  function startExchangeWs(hub: DomStreamHub, exchangeId: string, rawSymbol: string) {
    const [base, quote] = rawSymbol.split('/');
    if (!base || !quote) {
      startDomFallbackPoll(hub, exchangeId, rawSymbol);
      return;
    }

    let gotWsMessage = false;
    const armWatchdog = () => {
      hub.wsWatchdog = setTimeout(() => {
        if (!gotWsMessage && !hub.closed) {
          startDomFallbackPoll(hub, exchangeId, rawSymbol);
        }
      }, 2800);
    };

    try {
      if (exchangeId === 'binance') {
        const pairLower = `${base}${quote}`.toLowerCase();
        const ws = new WsCtor(
          `wss://stream.binance.com:9443/stream?streams=${pairLower}@depth20@100ms/${pairLower}@aggTrade`
        );
        hub.ws = ws;
        armWatchdog();

        ws.on('message', (buf) => {
          if (hub.closed) return;
          try {
            const msg = JSON.parse(buf.toString()) as {
              stream?: string;
              data?: {
                bids?: Array<[string, string]>;
                asks?: Array<[string, string]>;
                a?: number;
                p?: string;
                q?: string;
                T?: number;
                m?: boolean;
              };
            };
            const d = msg.data;
            if (!d) return;
            gotWsMessage = true;

            if (msg.stream?.includes('@depth') && d.bids && d.asks) {
              const book = buildOrderBookPayload(rawSymbol, exchangeId, d.bids, d.asks, 60, Date.now());
              hub.lastBook = book;
              broadcastSse(hub, 'book', book);
            } else if (msg.stream?.includes('@aggTrade') && d.p && d.q) {
              const price = Number(d.p);
              const amount = Number(d.q);
              const ts = Number(d.T) || Date.now();
              const id = String(d.a ?? `${ts}-${price}-${amount}`);
              if (Number.isFinite(price) && price > 0 && Number.isFinite(amount) && amount > 0 && !hub.seenIds.has(id)) {
                hub.seenIds.add(id);
                const item: MarketTradeItem = {
                  id,
                  timestamp: ts,
                  price,
                  amount,
                  notional: price * amount,
                  side: d.m ? 'sell' : 'buy',
                };
                hub.lastTrades = [...hub.lastTrades, item].slice(-120);
                broadcastSse(hub, 'trades', [item]);
              }
            }
          } catch {
            // ignore malformed frame
          }
        });
        ws.on('error', () => {
          if (!gotWsMessage && !hub.closed) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        ws.on('close', () => {
          if (!hub.closed && !hub.usingFallback) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        return;
      }

      if (exchangeId === 'bybit') {
        const pairUpper = `${base}${quote}`.toUpperCase();
        const ws = new WsCtor('wss://stream.bybit.com/v5/public/spot');
        hub.ws = ws;
        armWatchdog();

        ws.on('open', () => {
          ws.send(
            JSON.stringify({
              op: 'subscribe',
              args: [`orderbook.50.${pairUpper}`, `publicTrade.${pairUpper}`],
            })
          );
          hub.wsPingTimer = setInterval(() => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ op: 'ping' }));
          }, 15_000);
        });

        ws.on('message', (buf) => {
          if (hub.closed) return;
          try {
            const msg = JSON.parse(buf.toString()) as {
              topic?: string;
              type?: 'snapshot' | 'delta';
              ts?: number;
              data?: {
                b?: Array<[string, string]>;
                a?: Array<[string, string]>;
              } | Array<{
                i?: string;
                T?: number;
                p?: string;
                v?: string;
                S?: 'Buy' | 'Sell';
              }>;
            };
            if (!msg.topic || !msg.data) return;
            gotWsMessage = true;

            if (msg.topic.startsWith('orderbook.') && !Array.isArray(msg.data)) {
              if (msg.type === 'snapshot') {
                hub.bybitBids.clear();
                hub.bybitAsks.clear();
              }
              for (const [p, s] of msg.data.b ?? []) {
                const sz = Number(s);
                if (sz <= 0) hub.bybitBids.delete(p);
                else hub.bybitBids.set(p, sz);
              }
              for (const [p, s] of msg.data.a ?? []) {
                const sz = Number(s);
                if (sz <= 0) hub.bybitAsks.delete(p);
                else hub.bybitAsks.set(p, sz);
              }
              const book = buildOrderBookPayload(
                rawSymbol,
                exchangeId,
                Array.from(hub.bybitBids.entries()),
                Array.from(hub.bybitAsks.entries()),
                60,
                msg.ts ?? Date.now()
              );
              hub.lastBook = book;
              broadcastSse(hub, 'book', book);
            } else if (msg.topic.startsWith('publicTrade.') && Array.isArray(msg.data)) {
              const fresh: MarketTradeItem[] = [];
              for (const t of msg.data) {
                const price = Number(t.p);
                const amount = Number(t.v);
                const ts = Number(t.T) || Date.now();
                const id = String(t.i ?? `${ts}-${price}-${amount}`);
                if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0 || hub.seenIds.has(id)) continue;
                hub.seenIds.add(id);
                fresh.push({
                  id,
                  timestamp: ts,
                  price,
                  amount,
                  notional: price * amount,
                  side: t.S === 'Sell' ? 'sell' : 'buy',
                });
              }
              if (fresh.length > 0) {
                hub.lastTrades = [...hub.lastTrades, ...fresh].slice(-120);
                broadcastSse(hub, 'trades', fresh);
              }
            }
          } catch {
            // ignore
          }
        });
        ws.on('error', () => {
          if (!gotWsMessage && !hub.closed) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        ws.on('close', () => {
          if (!hub.closed && !hub.usingFallback) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        return;
      }

      if (exchangeId === 'okx') {
        const instId = `${base}-${quote}`.toUpperCase();
        const ws = new WsCtor('wss://ws.okx.com:8443/ws/v5/public');
        hub.ws = ws;
        armWatchdog();

        ws.on('open', () => {
          ws.send(
            JSON.stringify({
              op: 'subscribe',
              args: [
                { channel: 'books5', instId },
                { channel: 'trades', instId },
              ],
            })
          );
          hub.wsPingTimer = setInterval(() => {
            if (ws.readyState === 1) ws.send('ping');
          }, 15_000);
        });

        ws.on('message', (buf) => {
          if (hub.closed) return;
          const text = buf.toString();
          if (text === 'pong') return;
          try {
            const msg = JSON.parse(text) as {
              arg?: { channel?: string };
              data?: Array<{
                bids?: Array<[string, string]>;
                asks?: Array<[string, string]>;
                ts?: string;
                tradeId?: string;
                px?: string;
                sz?: string;
                side?: 'buy' | 'sell';
              }>;
            };
            if (!msg.arg?.channel || !Array.isArray(msg.data)) return;
            gotWsMessage = true;

            if (msg.arg.channel === 'books5' && msg.data[0]?.bids && msg.data[0]?.asks) {
              const book = buildOrderBookPayload(
                rawSymbol,
                exchangeId,
                msg.data[0].bids,
                msg.data[0].asks,
                60,
                Number(msg.data[0].ts) || Date.now()
              );
              hub.lastBook = book;
              broadcastSse(hub, 'book', book);
            } else if (msg.arg.channel === 'trades') {
              const fresh: MarketTradeItem[] = [];
              for (const t of msg.data) {
                const price = Number(t.px);
                const amount = Number(t.sz);
                const ts = Number(t.ts) || Date.now();
                const id = String(t.tradeId ?? `${ts}-${price}-${amount}`);
                if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0 || hub.seenIds.has(id)) continue;
                hub.seenIds.add(id);
                fresh.push({
                  id,
                  timestamp: ts,
                  price,
                  amount,
                  notional: price * amount,
                  side: t.side === 'sell' ? 'sell' : 'buy',
                });
              }
              if (fresh.length > 0) {
                hub.lastTrades = [...hub.lastTrades, ...fresh].slice(-120);
                broadcastSse(hub, 'trades', fresh);
              }
            }
          } catch {
            // ignore
          }
        });
        ws.on('error', () => {
          if (!gotWsMessage && !hub.closed) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        ws.on('close', () => {
          if (!hub.closed && !hub.usingFallback) startDomFallbackPoll(hub, exchangeId, rawSymbol);
        });
        return;
      }
    } catch {
      // fall through to polling
    }

    startDomFallbackPoll(hub, exchangeId, rawSymbol);
  }

  app.get('/api/ccxt/dom-stream', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? 'BTC/USDT').trim().toUpperCase();

    if (!ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: `Unsupported exchange "${exchangeId}".` });
      return;
    }
    if (!CRYPTO_PAIR_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid crypto pair format.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const key = `${exchangeId}:${rawSymbol}`;
    let hub = domHubs.get(key);
    if (!hub) {
      hub = {
        clients: new Set(),
        lastBook: null,
        lastTrades: [],
        seenIds: new Set(),
        ws: null,
        pollTimer: null,
        wsWatchdog: null,
        heartbeat: null,
        usingFallback: false,
        closed: false,
        bybitBids: new Map(),
        bybitAsks: new Map(),
        wsPingTimer: null,
      };
      hub.heartbeat = setInterval(() => {
        if (hub && !hub.closed) {
          for (const client of hub.clients) {
            try {
              client.write(': ping\n\n');
            } catch {
              hub.clients.delete(client);
            }
          }
        }
      }, 15_000);
      domHubs.set(key, hub);

      // Seed initial snapshot via CCXT so Frame 1 is populated immediately with deep book + recent prints
      const activeHub = hub;
      void (async () => {
        try {
          const ex = getCcxtExchange(exchangeId);
          const resolved = await resolveCcxtSymbol(ex, rawSymbol);
          const [rawBook, rawTrades] = await Promise.all([
            ex.fetchOrderBook(resolved, 60),
            ex.fetchTrades(resolved, undefined, 100),
          ]);
          if (activeHub.closed) return;
          if (!activeHub.lastBook) {
            const seedBook = buildOrderBookPayload(
              resolved,
              exchangeId,
              rawBook.bids as Array<[number, number]>,
              rawBook.asks as Array<[number, number]>,
              60,
              typeof rawBook.timestamp === 'number' ? rawBook.timestamp : Date.now()
            );
            activeHub.lastBook = seedBook;
            broadcastSse(activeHub, 'book', seedBook);
          }
          const seedTrades: MarketTradeItem[] = [];
          for (const tr of rawTrades) {
            const price = Number(tr.price);
            const amount = Number(tr.amount);
            const ts = typeof tr.timestamp === 'number' ? tr.timestamp : Date.now();
            if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) continue;
            const id = String(tr.id ?? `${ts}-${price}-${amount}`);
            if (activeHub.seenIds.has(id)) continue;
            activeHub.seenIds.add(id);
            seedTrades.push({
              id,
              timestamp: ts,
              price,
              amount,
              notional: price * amount,
              side: tr.side === 'sell' ? 'sell' : 'buy',
            });
          }
          if (seedTrades.length > 0) {
            seedTrades.sort((a, b) => a.timestamp - b.timestamp);
            activeHub.lastTrades = seedTrades.slice(-120);
            broadcastSse(activeHub, 'trades', seedTrades);
          }
        } catch {
          // WS stream will still populate
        }
      })();

      startExchangeWs(hub, exchangeId, rawSymbol);
    }

    hub.clients.add(res);
    if (hub.lastBook) {
      res.write(`event: book\ndata: ${JSON.stringify(hub.lastBook)}\n\n`);
    }
    if (hub.lastTrades.length > 0) {
      res.write(`event: trades\ndata: ${JSON.stringify(hub.lastTrades)}\n\n`);
    }

    req.on('close', () => {
      if (!hub) return;
      hub.clients.delete(res);
      if (hub.clients.size === 0) {
        destroyHub(key, hub);
      }
    });
  });

  // Secure historical OHLCV proxy for equities/ETFs (Yahoo Finance)
  app.get('/api/market-data', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'SPY').trim().toUpperCase();
    const rawRange = String(req.query.range ?? '2y').trim().toLowerCase();
    const rawInterval = String(req.query.interval ?? '1d').trim().toLowerCase();

    if (!SYMBOL_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid ticker symbol format.' });
      return;
    }
    if (!ALLOWED_RANGES.has(rawRange)) {
      res.status(400).json({ error: 'Unsupported date range.' });
      return;
    }
    if (!ALLOWED_YAHOO_INTERVALS.has(rawInterval)) {
      res.status(400).json({ error: 'Unsupported bar interval.' });
      return;
    }

    // Enforce valid Yahoo Finance range for hourly bars
    const effectiveRange =
      rawInterval === '1h' && (rawRange === '2y' || rawRange === '5y' || rawRange === 'max')
        ? '1y'
        : rawRange;

    const cacheKey = `${rawSymbol}:${effectiveRange}:${rawInterval}`;
    const cached = marketCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const encodedSymbol = encodeURIComponent(rawSymbol);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?range=${effectiveRange}&interval=${rawInterval}&includePrePost=false&events=div%2Csplits`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PineBench/1.0)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        res.status(502).json({
          error: `Market data feed returned HTTP ${response.status}.`,
        });
        return;
      }

      const json = (await response.json()) as {
        chart?: {
          error?: { description?: string } | null;
          result?: Array<{
            meta?: {
              symbol?: string;
              shortName?: string;
              longName?: string;
              currency?: string;
              exchangeName?: string;
            };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };

      const result = json.chart?.result?.[0];
      if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
        const desc = json.chart?.error?.description || 'No historical bars returned.';
        res.status(404).json({ error: desc });
        return;
      }

      const timestamps = result.timestamp;
      const quote = result.indicators.quote[0];
      const opens = quote.open ?? [];
      const highs = quote.high ?? [];
      const lows = quote.low ?? [];
      const closes = quote.close ?? [];
      const volumes = quote.volume ?? [];

      const bars: OHLCVBar[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const t = timestamps[i];
        const o = opens[i];
        const h = highs[i];
        const l = lows[i];
        const c = closes[i];
        const v = volumes[i] ?? 0;

        if (
          typeof t !== 'number' ||
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof c !== 'number' ||
          !Number.isFinite(o) ||
          !Number.isFinite(h) ||
          !Number.isFinite(l) ||
          !Number.isFinite(c)
        ) {
          continue;
        }

        bars.push({
          time: t,
          date: formatBarDate(t, rawInterval),
          open: Number(o.toFixed(4)),
          high: Number(Math.max(o, h, l, c).toFixed(4)),
          low: Number(Math.min(o, h, l, c).toFixed(4)),
          close: Number(c.toFixed(4)),
          volume: Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0,
        });
      }

      if (bars.length < 15) {
        res.status(404).json({ error: 'Insufficient historical bars for this ticker.' });
        return;
      }

      const payload = {
        symbol: rawSymbol,
        name: result.meta?.shortName || result.meta?.longName || rawSymbol,
        currency: result.meta?.currency || 'USD',
        exchange: result.meta?.exchangeName || '',
        interval: rawInterval,
        range: effectiveRange,
        source: 'yahoo',
        bars,
      };

      // Evict oldest entry when cache grows large
      if (marketCache.size > 60) {
        const oldestKey = marketCache.keys().next().value;
        if (oldestKey) marketCache.delete(oldestKey);
      }
      marketCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        payload,
      });

      res.json(payload);
    } catch {
      clearTimeout(timeoutId);
      res.status(502).json({
        error: 'Unable to reach live historical market feed from this environment.',
      });
    }
  });

  interface HistoricalDownloadPayload {
    symbol: string;
    name: string;
    currency: string;
    exchange: string;
    interval: string;
    actualInterval: string;
    fromDate: string;
    toDate: string;
    count: number;
    truncated: boolean;
    notice?: string;
    source: string;
    bars: OHLCVBar[];
  }

  const historyDownloadCache = new Map<string, CacheEntry<HistoricalDownloadPayload>>();

  function parseDateBoundaryMs(raw: string, isEndOfDay: boolean): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const iso = isEndOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : null;
    }
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 946_684_800_000) {
      return Math.floor(asNum);
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 946_684_800_000 ? Math.floor(parsed) : null;
  }

  function roundDownloadPrice(p: number, symbol: string): number {
    if (symbol.endsWith('=X')) {
      return Number(p.toFixed(symbol.includes('JPY') ? 3 : 5));
    }
    return roundPrice(p);
  }

  function toCsvString(bars: OHLCVBar[]): string {
    const lines = ['timestamp,date,open,high,low,close,volume'];
    for (const b of bars) {
      lines.push(`${b.time},"${b.date}",${b.open},${b.high},${b.low},${b.close},${b.volume}`);
    }
    return lines.join('\n');
  }

  function mapToYahooInterval(tf: string): { yahooInterval: string; remapped: boolean; maxDays: number | null } {
    switch (tf) {
      case '1m':
        return { yahooInterval: '1m', remapped: false, maxDays: 7 };
      case '3m':
        return { yahooInterval: '1m', remapped: true, maxDays: 7 };
      case '5m':
        return { yahooInterval: '5m', remapped: false, maxDays: 59 };
      case '15m':
        return { yahooInterval: '15m', remapped: false, maxDays: 59 };
      case '30m':
        return { yahooInterval: '30m', remapped: false, maxDays: 59 };
      case '1h':
        return { yahooInterval: '1h', remapped: false, maxDays: 729 };
      case '2h':
      case '4h':
      case '6h':
      case '12h':
        return { yahooInterval: '1h', remapped: true, maxDays: 729 };
      case '1d':
        return { yahooInterval: '1d', remapped: false, maxDays: null };
      case '3d':
        return { yahooInterval: '1d', remapped: true, maxDays: null };
      case '1w':
        return { yahooInterval: '1wk', remapped: false, maxDays: null };
      case '1M':
        return { yahooInterval: '1mo', remapped: false, maxDays: null };
      default:
        return { yahooInterval: '1d', remapped: true, maxDays: null };
    }
  }

  // Paginated historical OHLCV download from a start date through an end date (defaults to present)
  app.get('/api/history/download', async (req, res) => {
    const exchangeId = String(req.query.exchange ?? 'binance').trim().toLowerCase();
    const rawSymbol = String(req.query.symbol ?? '').trim().toUpperCase();
    const rawInterval = String(req.query.interval ?? req.query.timeframe ?? '1d').trim();
    const rawFrom = String(req.query.from ?? '').trim();
    const rawTo = String(req.query.to ?? '').trim();
    const format = String(req.query.format ?? 'json').trim().toLowerCase();

    if (!rawSymbol) {
      res.status(400).json({ error: 'Symbol is required.' });
      return;
    }
    const isCrypto = CRYPTO_PAIR_REGEX.test(rawSymbol);
    if (!isCrypto && !SYMBOL_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid ticker symbol format.' });
      return;
    }
    if (!ALLOWED_CCXT_TIMEFRAMES.has(rawInterval)) {
      res.status(400).json({ error: `Unsupported interval "${rawInterval}".` });
      return;
    }
    if (isCrypto && !ALLOWED_CCXT_EXCHANGES.has(exchangeId)) {
      res.status(400).json({ error: `Unsupported exchange "${exchangeId}".` });
      return;
    }

    const fromMs = parseDateBoundaryMs(rawFrom, false);
    if (fromMs === null) {
      res.status(400).json({ error: 'Valid "from" date (YYYY-MM-DD) is required.' });
      return;
    }
    const nowMs = Date.now();
    const parsedToMs = rawTo && rawTo.toLowerCase() !== 'present' ? parseDateBoundaryMs(rawTo, true) : nowMs;
    if (parsedToMs === null) {
      res.status(400).json({ error: 'Invalid "to" date (use YYYY-MM-DD or omit for present).' });
      return;
    }
    const toMs = Math.min(parsedToMs, nowMs);
    if (fromMs >= toMs) {
      res.status(400).json({ error: '"From" date must be earlier than "To" date.' });
      return;
    }

    const fromDate = new Date(fromMs).toISOString().slice(0, 10);
    const toDate = new Date(toMs).toISOString().slice(0, 10);
    const cacheKey = `${isCrypto ? exchangeId : 'yahoo'}:${rawSymbol}:${rawInterval}:${fromDate}:${toDate}`;

    const sendResult = (payload: HistoricalDownloadPayload) => {
      if (format === 'csv') {
        const safeSym = rawSymbol.replace(/[^A-Z0-9_-]/g, '_');
        const filename = `${safeSym}_${rawInterval}_${fromDate}_to_${toDate}.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(toCsvString(payload.bars));
        return;
      }
      res.json(payload);
    };

    const cached = historyDownloadCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      sendResult(cached.payload);
      return;
    }

    if (isCrypto) {
      try {
        const ex = getCcxtExchange(exchangeId);
        const resolvedSymbol = await resolveCcxtSymbol(ex, rawSymbol);
        const MAX_PAGES = 25;
        const MAX_BARS = 20_000;
        const PAGE_LIMIT = 1000;
        const fromSec = Math.floor(fromMs / 1000);
        const toSec = Math.floor(toMs / 1000);
        const barMap = new Map<number, OHLCVBar>();
        let cursorMs = fromMs;
        let truncated = false;
        let lastSeenMs = -1;

        for (let page = 0; page < MAX_PAGES; page++) {
          if (cursorMs >= toMs || barMap.size >= MAX_BARS) {
            if (cursorMs < toMs && barMap.size >= MAX_BARS) truncated = true;
            break;
          }
          const rawCandles = await ex.fetchOHLCV(resolvedSymbol, rawInterval, cursorMs, PAGE_LIMIT);
          if (!Array.isArray(rawCandles) || rawCandles.length === 0) {
            break;
          }

          let pageMaxMs = -1;
          for (const row of rawCandles) {
            const [tsMs, o, h, l, c, v] = row;
            if (
              typeof tsMs !== 'number' ||
              typeof o !== 'number' ||
              typeof h !== 'number' ||
              typeof l !== 'number' ||
              typeof c !== 'number' ||
              !Number.isFinite(o) ||
              !Number.isFinite(h) ||
              !Number.isFinite(l) ||
              !Number.isFinite(c)
            ) {
              continue;
            }
            if (tsMs > pageMaxMs) pageMaxMs = tsMs;
            const tSec = Math.floor(tsMs / 1000);
            if (tSec < fromSec || tSec > toSec) continue;
            barMap.set(tSec, {
              time: tSec,
              date: formatBarDate(tSec, rawInterval),
              open: roundPrice(o),
              high: roundPrice(Math.max(o, h, l, c)),
              low: roundPrice(Math.min(o, h, l, c)),
              close: roundPrice(c),
              volume: typeof v === 'number' && Number.isFinite(v) ? Number(Math.max(0, v).toFixed(4)) : 0,
            });
          }

          if (pageMaxMs <= lastSeenMs || pageMaxMs >= toMs) {
            break;
          }
          lastSeenMs = pageMaxMs;
          cursorMs = pageMaxMs + 1;

          if (rawCandles.length < 2) {
            break;
          }
          if (page === MAX_PAGES - 1 && cursorMs < toMs) {
            truncated = true;
          }
        }

        const bars = Array.from(barMap.values()).sort((a, b) => a.time - b.time).slice(0, MAX_BARS);
        if (bars.length === 0) {
          res.status(404).json({ error: `No historical candles found for ${resolvedSymbol} in ${fromDate} to ${toDate}.` });
          return;
        }

        const actualFrom = bars[0].date.slice(0, 10);
        const actualTo = bars[bars.length - 1].date.slice(0, 10);
        const notices: string[] = [];
        if (truncated) {
          notices.push(`Stopped at ${bars.length.toLocaleString()} bars (${actualFrom} to ${actualTo}). Choose a later start date or higher timeframe for full coverage.`);
        }

        const payload: HistoricalDownloadPayload = {
          symbol: resolvedSymbol,
          name: `${resolvedSymbol} (${exchangeId.toUpperCase()})`,
          currency: resolvedSymbol.split('/')[1] || 'USDT',
          exchange: exchangeId,
          interval: rawInterval,
          actualInterval: rawInterval,
          fromDate: actualFrom,
          toDate: actualTo,
          count: bars.length,
          truncated,
          notice: notices.length > 0 ? notices.join(' ') : undefined,
          source: 'ccxt',
          bars,
        };

        setBoundedCache(historyDownloadCache, cacheKey, 5 * 60 * 1000, payload, 40);
        sendResult(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Exchange historical download failed.';
        res.status(502).json({ error: `CCXT (${exchangeId}): ${msg.slice(0, 160)}` });
      }
      return;
    }

    // Yahoo Finance path for Forex, Futures, and Equities
    const { yahooInterval, remapped, maxDays } = mapToYahooInterval(rawInterval);
    const notices: string[] = [];
    let effectiveFromMs = fromMs;
    if (maxDays !== null) {
      const earliestAllowedMs = nowMs - maxDays * 86_400_000;
      if (effectiveFromMs < earliestAllowedMs) {
        effectiveFromMs = earliestAllowedMs;
        const clampedDate = new Date(effectiveFromMs).toISOString().slice(0, 10);
        notices.push(`Yahoo Finance limits ${yahooInterval} bars to the last ~${maxDays} days (clamped to ${clampedDate}).`);
      }
    }
    if (remapped) {
      notices.push(`Mapped ${rawInterval} to Yahoo's closest native interval (${yahooInterval}).`);
    }

    const period1 = Math.floor(effectiveFromMs / 1000);
    const period2 = Math.floor(toMs / 1000);
    const encodedSymbol = encodeURIComponent(rawSymbol);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?period1=${period1}&period2=${period2}&interval=${yahooInterval}&includePrePost=false&events=div%2Csplits`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PineBench/1.0)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        res.status(502).json({ error: `Market data feed returned HTTP ${response.status}.` });
        return;
      }

      const json = (await response.json()) as {
        chart?: {
          error?: { description?: string } | null;
          result?: Array<{
            meta?: {
              symbol?: string;
              shortName?: string;
              longName?: string;
              currency?: string;
              exchangeName?: string;
            };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };

      const result = json.chart?.result?.[0];
      if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
        const desc = json.chart?.error?.description || 'No historical bars returned for that range.';
        res.status(404).json({ error: desc });
        return;
      }

      const timestamps = result.timestamp;
      const quote = result.indicators.quote[0];
      const opens = quote.open ?? [];
      const highs = quote.high ?? [];
      const lows = quote.low ?? [];
      const closes = quote.close ?? [];
      const volumes = quote.volume ?? [];
      const barMap = new Map<number, OHLCVBar>();

      for (let i = 0; i < timestamps.length; i++) {
        const t = timestamps[i];
        const o = opens[i];
        const h = highs[i];
        const l = lows[i];
        const c = closes[i];
        const v = volumes[i] ?? 0;

        if (
          typeof t !== 'number' ||
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof c !== 'number' ||
          !Number.isFinite(o) ||
          !Number.isFinite(h) ||
          !Number.isFinite(l) ||
          !Number.isFinite(c)
        ) {
          continue;
        }
        barMap.set(t, {
          time: t,
          date: formatBarDate(t, yahooInterval === '1wk' ? '1w' : yahooInterval === '1mo' ? '1M' : yahooInterval),
          open: roundDownloadPrice(o, rawSymbol),
          high: roundDownloadPrice(Math.max(o, h, l, c), rawSymbol),
          low: roundDownloadPrice(Math.min(o, h, l, c), rawSymbol),
          close: roundDownloadPrice(c, rawSymbol),
          volume: Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0,
        });
      }

      const bars = Array.from(barMap.values()).sort((a, b) => a.time - b.time);
      if (bars.length === 0) {
        res.status(404).json({ error: `No historical bars returned for ${rawSymbol}.` });
        return;
      }

      const actualFrom = bars[0].date.slice(0, 10);
      const actualTo = bars[bars.length - 1].date.slice(0, 10);
      const payload: HistoricalDownloadPayload = {
        symbol: rawSymbol,
        name: result.meta?.shortName || result.meta?.longName || rawSymbol,
        currency: result.meta?.currency || 'USD',
        exchange: result.meta?.exchangeName || 'YAHOO',
        interval: rawInterval,
        actualInterval: yahooInterval === '1wk' ? '1w' : yahooInterval === '1mo' ? '1M' : yahooInterval,
        fromDate: actualFrom,
        toDate: actualTo,
        count: bars.length,
        truncated: false,
        notice: notices.length > 0 ? notices.join(' ') : undefined,
        source: 'yahoo',
        bars,
      };

      setBoundedCache(historyDownloadCache, cacheKey, 5 * 60 * 1000, payload, 40);
      sendResult(payload);
    } catch {
      clearTimeout(timeoutId);
      res.status(502).json({
        error: 'Unable to reach live historical market feed from this environment.',
      });
    }
  });

  // Batch live quote snapshots for Forex, Futures, and Equities via Yahoo v8 chart meta
  const yahooBatchCache = new Map<string, CacheEntry<Record<string, TickerPayload>>>();
  app.get('/api/yahoo/tickers', async (req, res) => {
    const rawSymbols = String(req.query.symbols ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => SYMBOL_REGEX.test(s))
      .slice(0, 24);

    if (rawSymbols.length === 0) {
      res.status(400).json({ error: 'Invalid symbols list.' });
      return;
    }

    const cacheKey = rawSymbols.join(',');
    const cached = yahooBatchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ tickers: cached.payload });
      return;
    }

    const result: Record<string, TickerPayload> = {};
    await Promise.all(
      rawSymbols.map(async (sym) => {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 4000);
        try {
          const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d&includePrePost=false`;
          const response = await fetch(url, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; PineBench/1.0)',
              Accept: 'application/json',
            },
          });
          clearTimeout(tid);
          if (!response.ok) return;
          const json = (await response.json()) as {
            chart?: {
              result?: Array<{
                meta?: {
                  symbol?: string;
                  exchangeName?: string;
                  regularMarketPrice?: number;
                  regularMarketDayHigh?: number;
                  regularMarketDayLow?: number;
                  regularMarketVolume?: number;
                  chartPreviousClose?: number;
                  previousClose?: number;
                  regularMarketTime?: number;
                };
                indicators?: {
                  quote?: Array<{
                    close?: Array<number | null>;
                    high?: Array<number | null>;
                    low?: Array<number | null>;
                    volume?: Array<number | null>;
                  }>;
                };
              }>;
            };
          };
          const item = json.chart?.result?.[0];
          const meta = item?.meta;
          const closes = (item?.indicators?.quote?.[0]?.close ?? []).filter(
            (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
          );
          const last =
            typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
              ? meta.regularMarketPrice
              : closes[closes.length - 1];
          if (!Number.isFinite(last) || last <= 0) return;
          const prevClose =
            closes.length >= 2
              ? closes[closes.length - 2]
              : typeof meta?.previousClose === 'number' && meta.previousClose > 0
                ? meta.previousClose
                : typeof meta?.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
                  ? meta.chartPreviousClose
                  : undefined;
          const changePct =
            prevClose && prevClose > 0
              ? Number((((last - prevClose) / prevClose) * 100).toFixed(2))
              : undefined;
          const qHighs = (item?.indicators?.quote?.[0]?.high ?? []).filter(
            (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
          );
          const qLows = (item?.indicators?.quote?.[0]?.low ?? []).filter(
            (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
          );
          const high =
            typeof meta?.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
              ? meta.regularMarketDayHigh
              : qHighs[qHighs.length - 1];
          const low =
            typeof meta?.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
              ? meta.regularMarketDayLow
              : qLows[qLows.length - 1];
          result[sym] = {
            symbol: sym,
            exchange: meta?.exchangeName || 'YAHOO',
            last: roundPrice(last),
            high: high ? roundPrice(high) : undefined,
            low: low ? roundPrice(low) : undefined,
            changePct,
            quoteVolume:
              typeof meta?.regularMarketVolume === 'number' && Number.isFinite(meta.regularMarketVolume)
                ? meta.regularMarketVolume
                : undefined,
            timestamp:
              typeof meta?.regularMarketTime === 'number' ? meta.regularMarketTime * 1000 : Date.now(),
          };
        } catch {
          clearTimeout(tid);
        }
      })
    );

    if (Object.keys(result).length > 0) {
      setBoundedCache(yahooBatchCache, cacheKey, 20000, result, 30);
    }
    res.json({ tickers: result });
  });

  const httpServer = http.createServer(app);

  if (IS_PROD) {
    const fs = await import('fs');
    const candidateDist = fs.existsSync(path.resolve(__dirname, 'index.html'))
      ? __dirname
      : path.resolve(__dirname, 'dist');
    app.use(express.static(candidateDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(candidateDist, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const enableHmr =
      process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    if (!enableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: enableHmr ? { server: httpServer } : true,
        hmr: enableHmr ? { server: httpServer } : false,
        ...(enableHmr ? {} : { ws: false as const, watch: null }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PineBench server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start PineBench server:', err);
  process.exit(1);
});
