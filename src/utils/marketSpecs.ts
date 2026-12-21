import { isCryptoPair, isForexSymbol, isFuturesSymbol, TICKER_PRESETS } from '../data/marketData';

export type AssetCategory = 'Crypto' | 'Forex' | 'Futures' | 'Equities';

export interface AssetSpec {
  symbol: string;
  displaySymbol: string;
  assetClass: AssetCategory;
  priceDecimals: number;
  tickSize: number;
  pipSize: number | null;
  pipLabel: 'pip' | 'tick' | 'pt';
  unitValueHint: string;
  defaultFeePct: number;
  feePresetLabel: string;
}

const FUTURES_TICK_SPECS: Record<string, { decimals: number; tick: number; shortLabel: string; unitHint: string }> = {
  'ES=F': { decimals: 2, tick: 0.25, shortLabel: 'ES (S&P 500)', unitHint: '$12.50 / tick' },
  'NQ=F': { decimals: 2, tick: 0.25, shortLabel: 'NQ (Nasdaq)', unitHint: '$5.00 / tick' },
  'YM=F': { decimals: 0, tick: 1, shortLabel: 'YM (Dow)', unitHint: '$5.00 / pt' },
  'RTY=F': { decimals: 1, tick: 0.1, shortLabel: 'RTY (Russell)', unitHint: '$5.00 / tick' },
  'GC=F': { decimals: 1, tick: 0.1, shortLabel: 'GC (Gold)', unitHint: '$10.00 / tick' },
  'SI=F': { decimals: 3, tick: 0.005, shortLabel: 'SI (Silver)', unitHint: '$25.00 / tick' },
  'CL=F': { decimals: 2, tick: 0.01, shortLabel: 'CL (Crude Oil)', unitHint: '$10.00 / tick' },
  'NG=F': { decimals: 3, tick: 0.001, shortLabel: 'NG (Nat Gas)', unitHint: '$10.00 / tick' },
  'BTC=F': { decimals: 0, tick: 5, shortLabel: 'BTC (CME)', unitHint: '$25.00 / tick' },
};

export function getDisplaySymbol(symbol: string): string {
  const upper = (symbol || '').trim().toUpperCase();
  if (isForexSymbol(upper)) {
    const pair = upper.slice(0, -2);
    if (pair.length === 6) {
      return `${pair.slice(0, 3)}/${pair.slice(3)}`;
    }
    return pair;
  }
  if (isFuturesSymbol(upper)) {
    return upper.slice(0, -2);
  }
  return upper;
}

export function getAssetCategory(symbol: string): AssetCategory {
  const upper = (symbol || '').trim().toUpperCase();
  if (isCryptoPair(upper)) return 'Crypto';
  if (isForexSymbol(upper)) return 'Forex';
  if (isFuturesSymbol(upper)) return 'Futures';
  return 'Equities';
}

export function getAssetSpec(symbol: string, referencePrice?: number): AssetSpec {
  const upper = (symbol || '').trim().toUpperCase();
  const displaySymbol = getDisplaySymbol(upper);

  if (isForexSymbol(upper)) {
    const isJpy = upper.includes('JPY');
    const pipSize = isJpy ? 0.01 : 0.0001;
    const priceDecimals = isJpy ? 3 : 5;
    return {
      symbol: upper,
      displaySymbol,
      assetClass: 'Forex',
      priceDecimals,
      tickSize: pipSize / 10,
      pipSize,
      pipLabel: 'pip',
      unitValueHint: isJpy ? '0.01 = 1 pip' : '0.0001 = 1 pip',
      defaultFeePct: 0.015,
      feePresetLabel: 'FX Raw Spread (~0.015%)',
    };
  }

  if (isFuturesSymbol(upper)) {
    const fut = FUTURES_TICK_SPECS[upper];
    if (fut) {
      return {
        symbol: upper,
        displaySymbol,
        assetClass: 'Futures',
        priceDecimals: fut.decimals,
        tickSize: fut.tick,
        pipSize: fut.tick,
        pipLabel: 'tick',
        unitValueHint: fut.unitHint,
        defaultFeePct: 0.02,
        feePresetLabel: 'Futures Round-Turn (~0.02%)',
      };
    }
    const px = referencePrice ?? 100;
    const dec = px >= 1000 ? 2 : px >= 10 ? 2 : 3;
    return {
      symbol: upper,
      displaySymbol,
      assetClass: 'Futures',
      priceDecimals: dec,
      tickSize: dec === 3 ? 0.001 : 0.01,
      pipSize: dec === 3 ? 0.001 : 0.01,
      pipLabel: 'tick',
      unitValueHint: 'Standard tick',
      defaultFeePct: 0.02,
      feePresetLabel: 'Futures Round-Turn (~0.02%)',
    };
  }

  if (isCryptoPair(upper)) {
    const preset = TICKER_PRESETS.find((p) => p.symbol.toUpperCase() === upper);
    const px = referencePrice ?? preset?.basePrice ?? 100;
    const priceDecimals = px >= 1000 ? 2 : px >= 10 ? 3 : px >= 1 ? 4 : 5;
    const tickSize = Math.pow(10, -priceDecimals);
    return {
      symbol: upper,
      displaySymbol,
      assetClass: 'Crypto',
      priceDecimals,
      tickSize,
      pipSize: null,
      pipLabel: 'pt',
      unitValueHint: `${priceDecimals} dec`,
      defaultFeePct: 0.05,
      feePresetLabel: 'Crypto Taker (0.05%)',
    };
  }

  return {
    symbol: upper,
    displaySymbol,
    assetClass: 'Equities',
    priceDecimals: 2,
    tickSize: 0.01,
    pipSize: 0.01,
    pipLabel: 'pt',
    unitValueHint: '$0.01 tick',
    defaultFeePct: 0.01,
    feePresetLabel: 'Equities Zero/Low (0.01%)',
  };
}

export function formatAssetPrice(value: number, symbol?: string): string {
  if (!Number.isFinite(value)) return '—';
  if (symbol) {
    const spec = getAssetSpec(symbol, Math.abs(value));
    return value.toLocaleString('en-US', {
      minimumFractionDigits: spec.priceDecimals,
      maximumFractionDigits: spec.priceDecimals,
    });
  }
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 3 : 5;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatDistanceInUnits(
  entryPrice: number,
  targetPrice: number,
  symbol: string
): string | null {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(targetPrice) || entryPrice <= 0) {
    return null;
  }
  const spec = getAssetSpec(symbol, entryPrice);
  const diff = Math.abs(targetPrice - entryPrice);
  if (spec.assetClass === 'Forex' && spec.pipSize) {
    const pips = diff / spec.pipSize;
    return `${pips.toFixed(1)} pips`;
  }
  if (spec.assetClass === 'Futures' && spec.tickSize > 0) {
    const ticks = diff / spec.tickSize;
    return `${ticks >= 100 ? Math.round(ticks) : ticks.toFixed(1)} ticks`;
  }
  const pct = (diff / entryPrice) * 100;
  return `${pct.toFixed(2)}%`;
}

export function roundToAssetTick(value: number, symbol: string): number {
  if (!Number.isFinite(value) || value <= 0) return value;
  const spec = getAssetSpec(symbol, value);
  return Number(value.toFixed(spec.priceDecimals));
}

export interface FeePresetOption {
  id: 'crypto_maker' | 'crypto_taker' | 'fx_raw' | 'futures_rt' | 'equity';
  label: string;
  feePct: number;
}

export const ASSET_FEE_PRESETS: FeePresetOption[] = [
  { id: 'crypto_maker', label: 'Crypto Maker (0.02%)', feePct: 0.02 },
  { id: 'crypto_taker', label: 'Crypto Taker (0.05%)', feePct: 0.05 },
  { id: 'fx_raw', label: 'FX Raw Spread (0.015%)', feePct: 0.015 },
  { id: 'futures_rt', label: 'Futures Round-Turn (0.02%)', feePct: 0.02 },
  { id: 'equity', label: 'Equities (0.01%)', feePct: 0.01 },
];
