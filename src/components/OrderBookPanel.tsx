import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Crosshair,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { CCXT_EXCHANGES, isCryptoPair } from '../data/marketData';
import type {
  CcxtExchangeId,
  LivePaperOrder,
  LivePaperOrderType,
  LivePaperPosition,
  LivePaperSide,
  MarketTradePrint,
  OrderBookLevel,
  OrderBookSnapshot,
} from '../types/trading';
import { getDisplaySymbol } from '../utils/marketSpecs';
import { calcUnrealizedPnl } from '../utils/paperTrading';
import { formatSignedCurrency } from '../utils/storage';

type ClusterIntervalSec = 10 | 30 | 60 | 300;

interface CScalpPrefs {
  lots: number[];
  activeLotIdx: number;
  leverage: number;
  oneClick: boolean;
  wideMode: boolean;
  clusterSec: ClusterIntervalSec;
  showClusters: boolean;
  wallThresholdUsd: number;
  hugeWallThresholdUsd: number;
  minBubbleUsd: number;
}

const PREFS_STORAGE_KEY = 'pinebench.cscalpDom.v2';
const DEFAULT_LOTS = [250, 500, 1000, 2500, 5000];
const DEFAULT_PREFS: CScalpPrefs = {
  lots: DEFAULT_LOTS,
  activeLotIdx: 2,
  leverage: 5,
  oneClick: false,
  wideMode: false,
  clusterSec: 60,
  showClusters: true,
  wallThresholdUsd: 150_000,
  hugeWallThresholdUsd: 400_000,
  minBubbleUsd: 500,
};

function loadPrefs(): CScalpPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<CScalpPrefs>;
    const clusterSec =
      p.clusterSec === 10 || p.clusterSec === 30 || p.clusterSec === 60 || p.clusterSec === 300
        ? p.clusterSec
        : 60;
    return {
      lots:
        Array.isArray(p.lots) && p.lots.length === 5 && p.lots.every((n) => typeof n === 'number' && n > 0)
          ? p.lots
          : DEFAULT_LOTS,
      activeLotIdx:
        typeof p.activeLotIdx === 'number' && p.activeLotIdx >= 0 && p.activeLotIdx < 5
          ? p.activeLotIdx
          : 2,
      leverage: typeof p.leverage === 'number' && p.leverage >= 1 && p.leverage <= 50 ? p.leverage : 5,
      oneClick: Boolean(p.oneClick),
      wideMode: Boolean(p.wideMode),
      clusterSec,
      showClusters: p.showClusters !== false,
      wallThresholdUsd:
        typeof p.wallThresholdUsd === 'number' && p.wallThresholdUsd >= 0
          ? p.wallThresholdUsd
          : 150_000,
      hugeWallThresholdUsd:
        typeof p.hugeWallThresholdUsd === 'number' && p.hugeWallThresholdUsd >= 0
          ? p.hugeWallThresholdUsd
          : 400_000,
      minBubbleUsd:
        typeof p.minBubbleUsd === 'number' && p.minBubbleUsd >= 0 ? p.minBubbleUsd : 500,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: CScalpPrefs): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface OrderBookPanelProps {
  symbol: string;
  exchange: CcxtExchangeId;
  timezone?: string;
  isSplitHalf?: boolean;
  onToggleSplitHalf?: () => void;
  activePosition?: LivePaperPosition | null;
  pendingOrders?: LivePaperOrder[];
  onPlaceQuickOrder?: (opts: {
    side: LivePaperSide;
    orderType: LivePaperOrderType;
    sizeUsd: number;
    leverage: number;
    limitPrice?: number;
  }) => void;
  onClosePosition?: (positionId: number) => void;
  onCancelOrder?: (orderId: number) => void;
  onSelectPrice: (price: number, suggestedSide: LivePaperSide) => void;
  onSwitchToCrypto: (symbol: string) => void;
  onOpenWatchlist: () => void;
  onClose: () => void;
}

interface ClusterCell {
  buyVol: number;
  sellVol: number;
}

const ROW_H = 18;
const HEADER_H = 22;
const FOOTER_H = 18;
const CLUSTER_COLS = 3;
const TICKS_WINDOW_MS = 35_000; // Smooth rolling 35-second real-time print tape window!

function getTickSteps(refPrice: number): number[] {
  if (!Number.isFinite(refPrice) || refPrice <= 0) return [0.1, 1, 5, 10, 50];
  if (refPrice >= 20000) return [0.1, 0.5, 1, 2, 5, 10, 25, 50, 100];
  if (refPrice >= 2000) return [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];
  if (refPrice >= 200) return [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5];
  if (refPrice >= 20) return [0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1];
  if (refPrice >= 1) return [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];
  if (refPrice >= 0.05) return [0.00005, 0.0001, 0.0002, 0.0005, 0.001, 0.005];
  return [0.000001, 0.000005, 0.00001, 0.00005, 0.0001];
}

function getDefaultTickIdx(refPrice: number, steps: number[]): number {
  if (!Number.isFinite(refPrice) || refPrice <= 0) return 0;
  const ideal = refPrice * 0.00005;
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < steps.length; i++) {
    const diff = Math.abs(steps[i] - ideal);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function getDefaultWalls(symbol: string): { wall: number; huge: number } {
  const base = symbol.split('/')[0]?.toUpperCase() ?? '';
  if (base === 'BTC') return { wall: 200_000, huge: 600_000 };
  if (base === 'ETH') return { wall: 100_000, huge: 300_000 };
  if (base === 'SOL' || base === 'BNB' || base === 'XRP') return { wall: 40_000, huge: 120_000 };
  return { wall: 20_000, huge: 60_000 };
}

function getPriceDecimals(tick: number): number {
  if (tick >= 1) return 0;
  const s = tick.toString();
  const dot = s.indexOf('.');
  if (dot >= 0) return Math.min(7, s.length - dot - 1);
  if (tick < 0.00001) return 6;
  return 2;
}

function formatPrice(price: number, decimals: number): string {
  if (!Number.isFinite(price)) return '—';
  return price.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatLotShort(usd: number): string {
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(usd % 1_000_000 === 0 ? 0 : 1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(usd % 1_000 === 0 ? 0 : 1)}K`;
  return `$${usd}`;
}

function formatQty(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  if (abs >= 100) return val.toFixed(0);
  if (abs >= 10) return val.toFixed(1);
  if (abs >= 1) return val.toFixed(2);
  if (abs >= 0.01) return val.toFixed(3);
  return val.toFixed(4);
}

function formatUsdCompact(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return n.toFixed(0);
}

function snapTickIdx(price: number, tick: number, mode: 'floor' | 'ceil' | 'round'): number {
  return mode === 'floor'
    ? Math.floor(price / tick + 1e-9)
    : mode === 'ceil'
      ? Math.ceil(price / tick - 1e-9)
      : Math.round(price / tick);
}

function formatBucketClock(bucketStartSec: number, intervalSec: ClusterIntervalSec): string {
  const d = new Date(bucketStartSec * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (intervalSec < 60) {
    return `${mm}:${String(d.getSeconds()).padStart(2, '0')}`;
  }
  return `${hh}:${mm}`;
}

export const OrderBookPanel: React.FC<OrderBookPanelProps> = ({
  symbol,
  exchange,
  isSplitHalf = true,
  onToggleSplitHalf,
  activePosition = null,
  pendingOrders = [],
  onPlaceQuickOrder,
  onClosePosition,
  onCancelOrder,
  onSelectPrice,
  onSwitchToCrypto,
  onOpenWatchlist,
  onClose,
}) => {
  const isCrypto = isCryptoPair(symbol);
  const exchangeName =
    CCXT_EXCHANGES.find((e) => e.id === exchange)?.name ?? exchange.toUpperCase();

  const [prefs, setPrefs] = useState<CScalpPrefs>(() => loadPrefs());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const updatePrefs = useCallback((patch: Partial<CScalpPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      prefsRef.current = next;
      savePrefs(next);
      return next;
    });
  }, []);

  const [tickIdx, setTickIdx] = useState<number>(-1);
  const tickIdxRef = useRef(-1);
  tickIdxRef.current = tickIdx;

  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;

  const [showSettings, setShowSettings] = useState(false);
  const [sizeUnitMode, setSizeUnitMode] = useState<'qty' | 'usd'>('qty');
  const sizeUnitRef = useRef<'qty' | 'usd'>('qty');
  sizeUnitRef.current = sizeUnitMode;

  const [editingLotIdx, setEditingLotIdx] = useState<number | null>(null);
  const [editingLotDraft, setEditingLotDraft] = useState('');
  const [connState, setConnState] = useState<'connecting' | 'live' | 'error'>('connecting');
  const [streamError, setStreamError] = useState<string | null>(null);

  // Throttled header telemetry (updated ~4Hz instead of 60Hz so React barely works!)
  const [hud, setHud] = useState<{
    spread: number | null;
    spreadPct: number | null;
    decimals: number;
    activeTick: number;
    upnl: number | null;
    hoveredPct: number | null;
    tickCount: number;
    hasData: boolean;
  }>({
    spread: null,
    spreadPct: null,
    decimals: 2,
    activeTick: 1,
    upnl: null,
    hoveredPct: null,
    tickCount: 0,
    hasData: false,
  });

  // High-frequency mutable refs (ZERO React re-renders per WebSocket tick!)
  const bookRef = useRef<OrderBookSnapshot | null>(null);
  const tradesRef = useRef<MarketTradePrint[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const smoothMidRef = useRef<number>(0); // Smooth exponential price center (glides softly!)
  const scrollOffsetPxRef = useRef<number>(0); // User wheel scroll offset in px
  const barSmoothRef = useRef<Map<string, number>>(new Map()); // Smooth lerped bar sizes per tick key
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const orderCancelHitboxesRef = useRef<Array<{ x: number; y: number; w: number; h: number; id: number }>>([]);
  const activePosRef = useRef<LivePaperPosition | null>(activePosition);
  activePosRef.current = activePosition;
  const pendingOrdersRef = useRef<LivePaperOrder[]>(pendingOrders);
  pendingOrdersRef.current = pendingOrders;
  const isSplitHalfRef = useRef(isSplitHalf);
  isSplitHalfRef.current = isSplitHalf;
  const darkRef = useRef<boolean>(true);

  const panelRef = useRef<HTMLElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Track dark/light theme changes cleanly
  useEffect(() => {
    const syncTheme = () => {
      darkRef.current = document.documentElement.classList.contains('dark');
    };
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Reset buffers on symbol/exchange switch
  useEffect(() => {
    bookRef.current = null;
    tradesRef.current = [];
    seenIdsRef.current = new Set();
    smoothMidRef.current = 0;
    scrollOffsetPxRef.current = 0;
    barSmoothRef.current.clear();
    setTickIdx(-1);
    tickIdxRef.current = -1;
    setStreamError(null);
    setConnState(isCrypto ? 'connecting' : 'live');
    const w = getDefaultWalls(symbol);
    updatePrefs({ wallThresholdUsd: w.wall, hugeWallThresholdUsd: w.huge });
  }, [symbol, exchange, isCrypto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-Time SSE Streaming Connection (100ms native exchange WS with automatic CCXT fallback!)
  useEffect(() => {
    if (!isCrypto || isPaused) return;

    const params = new URLSearchParams({
      exchange,
      symbol: symbol.trim().toUpperCase(),
    });
    const es = new EventSource(`/api/ccxt/dom-stream?${params.toString()}`);
    setConnState('connecting');
    setStreamError(null);

    es.onopen = () => {
      setConnState('live');
      setStreamError(null);
    };

    es.addEventListener('book', (ev) => {
      try {
        const nextBook = JSON.parse((ev as MessageEvent).data) as OrderBookSnapshot;
        if (!nextBook || !Array.isArray(nextBook.bids)) return;
        bookRef.current = nextBook;
        if (smoothMidRef.current <= 0 && nextBook.midPrice && nextBook.midPrice > 0) {
          smoothMidRef.current = nextBook.midPrice;
        }
        setConnState('live');
      } catch {
        // ignore malformed packet
      }
    });

    es.addEventListener('trades', (ev) => {
      try {
        const list = JSON.parse((ev as MessageEvent).data) as MarketTradePrint[];
        if (!Array.isArray(list) || list.length === 0) return;
        const arr = tradesRef.current;
        const seen = seenIdsRef.current;
        let added = false;
        for (const tr of list) {
          if (!tr || !tr.id || seen.has(tr.id)) continue;
          seen.add(tr.id);
          arr.push(tr);
          added = true;
        }
        if (added) {
          if (arr.length > 600) {
            tradesRef.current = arr.slice(arr.length - 600);
          }
          if (seen.size > 1500) {
            seenIdsRef.current = new Set(tradesRef.current.map((t) => t.id));
          }
        }
      } catch {
        // ignore
      }
    });

    es.onerror = () => {
      setStreamError('Reconnecting live stream…');
      setConnState('error');
    };

    return () => {
      es.close();
    };
  }, [symbol, exchange, isCrypto, isPaused]);

  const centerLadder = useCallback(() => {
    scrollOffsetPxRef.current = 0;
    const mid = bookRef.current?.midPrice;
    if (mid && mid > 0) smoothMidRef.current = mid;
  }, []);

  // Press 'C' while hovering to smoothly re-center on spread
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (e.code === 'KeyC' && panelRef.current?.matches(':hover')) {
        centerLadder();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [centerLadder]);

  // 60FPS HiDPI CANVAS RENDER LOOP (CLUSTERS | TICKS w/ smooth glide | ORDER BOOK w/ lerped depth bars)
  useEffect(() => {
    if (!isCrypto) return;
    const canvas = canvasRef.current;
    const wrap = canvasWrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(100, Math.floor(rect.width));
      height = Math.max(120, Math.floor(rect.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let rafId = 0;
    let lastHudPush = 0;

    const drawFrame = (nowPerf: number) => {
      rafId = window.requestAnimationFrame(drawFrame);
      if (document.visibilityState === 'hidden' || width <= 0 || height <= 0) return;

      const isDark = darkRef.current;
      const p = prefsRef.current;
      const book = bookRef.current;
      const trades = tradesRef.current;
      const unitMode = sizeUnitRef.current;
      const liveNowMs = Date.now();

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Theme palette (authentic CScalp dark & crisp light parity)
      const C = isDark
        ? {
            bg: '#0d0f13',
            headerBg: '#14171d',
            clusterBg: '#101217',
            border: '#252933',
            grid: '#191d25',
            text: '#e5e7eb',
            muted: '#8b92a2',
            askBg: '#2b1518',
            askBgAlt: '#241215',
            askBar: 'rgba(176, 56, 65, 0.78)',
            askPrice: '#fca5a5',
            bidBg: '#122a1e',
            bidBgAlt: '#0f2319',
            bidBar: 'rgba(35, 132, 82, 0.80)',
            bidPrice: '#86efac',
            spreadBg: '#171d2c',
            yellowWall: 'rgba(245, 196, 56, 0.90)',
            purpleWall: 'rgba(192, 38, 211, 0.82)',
            line: 'rgba(148, 163, 184, 0.55)',
            buyDot: '#16a34a',
            sellDot: '#dc2626',
            accent: '#2962ff',
            hover: 'rgba(255,255,255,0.07)',
          }
        : {
            bg: '#ffffff',
            headerBg: '#eceef2',
            clusterBg: '#f9fafb',
            border: '#d4d4d8',
            grid: '#e4e4e7',
            text: '#111827',
            muted: '#6b7280',
            askBg: '#fce8ea',
            askBgAlt: '#f9dfe2',
            askBar: 'rgba(235, 148, 156, 0.85)',
            askPrice: '#991b1b',
            bidBg: '#e5f6ec',
            bidBgAlt: '#daf0e4',
            bidBar: 'rgba(116, 211, 159, 0.85)',
            bidPrice: '#065f46',
            spreadBg: '#eff6ff',
            yellowWall: 'rgba(245, 196, 56, 0.92)',
            purpleWall: 'rgba(192, 38, 211, 0.80)',
            line: 'rgba(100, 116, 139, 0.55)',
            buyDot: '#16a34a',
            sellDot: '#dc2626',
            accent: '#2962ff',
            hover: 'rgba(0,0,0,0.04)',
          };

      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, width, height);

      // Compute responsive column widths
      const clusterColW = p.showClusters ? (isSplitHalfRef.current ? 52 : 36) : 0;
      const clustersTotalW = p.showClusters ? clusterColW * CLUSTER_COLS : 0;
      const ticksW = isSplitHalfRef.current ? Math.min(180, Math.max(120, Math.floor(width * 0.30))) : 94;
      const obX = clustersTotalW + ticksW;
      const obW = Math.max(120, width - obX);
      const priceColW = isSplitHalfRef.current ? 78 : 64;
      const volColW = Math.max(50, obW - priceColW);

      const bodyTop = HEADER_H;
      const bodyBottom = height - (p.showClusters ? FOOTER_H : 0);
      const bodyH = Math.max(ROW_H * 4, bodyBottom - bodyTop);

      // Waiting state skeleton
      if (!book || !book.midPrice || book.midPrice <= 0) {
        ctx.fillStyle = C.headerBg;
        ctx.fillRect(0, 0, width, HEADER_H);
        ctx.fillStyle = C.muted;
        ctx.font = '500 11px var(--font-sans)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Connecting real-time exchange feed…', width / 2, height / 2);
        return;
      }

      const liveMid = book.midPrice;
      const steps = getTickSteps(liveMid);
      const effIdx =
        tickIdxRef.current >= 0
          ? Math.min(steps.length - 1, tickIdxRef.current)
          : getDefaultTickIdx(liveMid, steps);
      const tick = steps[effIdx] ?? 1;
      const decimals = getPriceDecimals(tick);

      // Smoothly ease visual center price toward liveMid (butter-smooth vertical glide, zero teleport!)
      if (smoothMidRef.current <= 0) {
        smoothMidRef.current = liveMid;
      } else {
        const diff = liveMid - smoothMidRef.current;
        if (Math.abs(diff) > tick * 18) {
          smoothMidRef.current = liveMid;
        } else {
          smoothMidRef.current += diff * 0.14;
        }
      }

      const centerY = bodyTop + bodyH * 0.5 + scrollOffsetPxRef.current;
      const centerPrice = smoothMidRef.current;
      const pxPerPrice = ROW_H / tick;

      const priceToY = (price: number) => centerY - (price - centerPrice) * pxPerPrice;
      const yToPrice = (y: number) => centerPrice + (centerY - y) / pxPerPrice;

      // Aggregate resting order book levels into tick buckets
      const askMap = new Map<number, number>();
      const bidMap = new Map<number, number>();
      let maxLevelSize = 0;
      let visBidSum = 0;
      let visAskSum = 0;

      for (const lvl of book.asks) {
        const idx = snapTickIdx(lvl.price, tick, 'ceil');
        const next = (askMap.get(idx) ?? 0) + lvl.size;
        askMap.set(idx, next);
      }
      for (const lvl of book.bids) {
        const idx = snapTickIdx(lvl.price, tick, 'floor');
        const next = (bidMap.get(idx) ?? 0) + lvl.size;
        bidMap.set(idx, next);
      }

      const minVisIdx = Math.floor(yToPrice(bodyBottom) / tick) - 1;
      const maxVisIdx = Math.ceil(yToPrice(bodyTop) / tick) + 1;
      const bestAskIdx = snapTickIdx(book.bestAsk ?? liveMid, tick, 'ceil');
      const bestBidIdx = snapTickIdx(book.bestBid ?? liveMid, tick, 'floor');

      for (let i = minVisIdx; i <= maxVisIdx; i++) {
        const aSz = askMap.get(i) ?? 0;
        const bSz = bidMap.get(i) ?? 0;
        if (aSz > maxLevelSize) maxLevelSize = aSz;
        if (bSz > maxLevelSize) maxLevelSize = bSz;
        visAskSum += aSz;
        visBidSum += bSz;
      }
      if (maxLevelSize <= 0) maxLevelSize = 1;

      const totalDepth = visBidSum + visAskSum;
      const bidRatio = totalDepth > 0 ? visBidSum / totalDepth : 0.5;

      // Build Cluster Buckets for visible window
      const currentBucketSec = Math.floor(liveNowMs / 1000 / p.clusterSec) * p.clusterSec;
      const bucketStarts: number[] = [];
      for (let i = CLUSTER_COLS - 1; i >= 0; i--) {
        bucketStarts.push(currentBucketSec - i * p.clusterSec);
      }
      const clusterCols: Array<Map<number, ClusterCell>> = bucketStarts.map(() => new Map());
      const clusterTotals = bucketStarts.map(() => ({ buy: 0, sell: 0 }));
      let maxClusterVol = 0;

      if (p.showClusters) {
        for (let t = 0; t < trades.length; t++) {
          const tr = trades[t];
          const bSec = Math.floor(tr.timestamp / 1000 / p.clusterSec) * p.clusterSec;
          const cIdx = bucketStarts.indexOf(bSec);
          if (cIdx < 0) continue;
          const pIdx = snapTickIdx(tr.price, tick, 'round');
          const m = clusterCols[cIdx];
          let cell = m.get(pIdx);
          if (!cell) {
            cell = { buyVol: 0, sellVol: 0 };
            m.set(pIdx, cell);
          }
          if (tr.side === 'buy') {
            cell.buyVol += tr.amount;
            clusterTotals[cIdx].buy += tr.amount;
          } else {
            cell.sellVol += tr.amount;
            clusterTotals[cIdx].sell += tr.amount;
          }
          if (pIdx >= minVisIdx && pIdx <= maxVisIdx) {
            const tv = cell.buyVol + cell.sellVol;
            if (tv > maxClusterVol) maxClusterVol = tv;
          }
        }
      }
      if (maxClusterVol <= 0) maxClusterVol = 1;

      // Clip body area so smooth scroll stays razor sharp
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, bodyTop, width, bodyH);
      ctx.clip();

      // Cluster column bg
      if (p.showClusters) {
        ctx.fillStyle = C.clusterBg;
        ctx.fillRect(0, bodyTop, clustersTotalW, bodyH);
      }

      // Active position & pending orders mapped to tick indices
      const pos = activePosRef.current;
      const entryIdx = pos && pos.symbol === symbol ? snapTickIdx(pos.entryPrice, tick, 'round') : null;
      const slIdx =
        pos && pos.symbol === symbol && pos.stopLoss ? snapTickIdx(pos.stopLoss, tick, 'round') : null;
      const tpIdx =
        pos && pos.symbol === symbol && pos.takeProfit ? snapTickIdx(pos.takeProfit, tick, 'round') : null;
      const pendingByIdx = new Map<number, LivePaperOrder[]>();
      for (const ord of pendingOrdersRef.current) {
        if (ord.symbol !== symbol || ord.exchange !== exchange) continue;
        const idx = snapTickIdx(ord.limitPrice, tick, 'round');
        const list = pendingByIdx.get(idx);
        if (list) list.push(ord);
        else pendingByIdx.set(idx, [ord]);
      }

      const hoverY = hoverPosRef.current?.y ?? -1;
      const hoverRowIdx =
        hoverY >= bodyTop && hoverY <= bodyBottom
          ? Math.round(yToPrice(hoverY) / tick)
          : null;

      orderCancelHitboxesRef.current = [];
      const barSmooth = barSmoothRef.current;

      // 1) DRAW CONTIGUOUS ORDER BOOK + CLUSTERS + ROW GRID
      ctx.textBaseline = 'middle';
      for (let i = maxVisIdx; i >= minVisIdx; i--) {
        const price = Number((i * tick).toFixed(decimals));
        const yCenter = priceToY(price);
        const yTop = yCenter - ROW_H * 0.5;
        if (yTop > bodyBottom || yTop + ROW_H < bodyTop) continue;

        const isAsk = i >= bestAskIdx;
        const isBid = i <= bestBidIdx;
        const targetSize = isAsk ? (askMap.get(i) ?? 0) : isBid ? (bidMap.get(i) ?? 0) : 0;

        // Smooth exponential lerp on bar width!
        const sKey = `${isAsk ? 'A' : 'B'}:${i}`;
        const prevSmooth = barSmooth.get(sKey) ?? targetSize;
        const nextSmooth =
          Math.abs(targetSize - prevSmooth) < maxLevelSize * 0.002
            ? targetSize
            : prevSmooth + (targetSize - prevSmooth) * 0.28;
        if (nextSmooth > 0) barSmooth.set(sKey, nextSmooth);
        else barSmooth.delete(sKey);

        const notional = targetSize * price;
        const isHugeWall = p.hugeWallThresholdUsd > 0 && notional >= p.hugeWallThresholdUsd;
        const isYellowWall =
          !isHugeWall && p.wallThresholdUsd > 0 && notional >= p.wallThresholdUsd;

        // Order book row background
        ctx.fillStyle = isAsk
          ? i % 2 === 0 ? C.askBg : C.askBgAlt
          : isBid
            ? i % 2 === 0 ? C.bidBg : C.bidBgAlt
            : C.spreadBg;
        ctx.fillRect(obX, yTop, obW, ROW_H);

        // Resting volume depth bar (smoothly interpolated!)
        if (nextSmooth > 0) {
          const barW = Math.min(volColW, (nextSmooth / maxLevelSize) * volColW);
          ctx.fillStyle = isHugeWall
            ? C.purpleWall
            : isYellowWall
              ? C.yellowWall
              : isAsk
                ? C.askBar
                : C.bidBar;
          ctx.fillRect(obX, yTop + 1, barW, ROW_H - 2);
        }

        // Hover row highlight
        if (hoverRowIdx === i) {
          ctx.fillStyle = C.hover;
          ctx.fillRect(0, yTop, width, ROW_H);
        }

        // Horizontal crisp gridlines
        ctx.fillStyle = C.grid;
        ctx.fillRect(0, yTop + ROW_H - 1, width, 1);

        // Spread emphasis lines
        if (i === bestAskIdx) {
          ctx.fillStyle = 'rgba(229,57,69,0.65)';
          ctx.fillRect(obX, yTop + ROW_H - 1, obW, 1.5);
        } else if (i === bestBidIdx) {
          ctx.fillStyle = 'rgba(15,169,129,0.65)';
          ctx.fillRect(obX, yTop, obW, 1.5);
        }

        // Cluster cell text & heat fill (synchronized 1:1 with price row!)
        if (p.showClusters) {
          ctx.font = '600 8.5px var(--font-mono)';
          ctx.textAlign = 'right';
          for (let c = 0; c < CLUSTER_COLS; c++) {
            const cell = clusterCols[c].get(i);
            if (!cell) continue;
            const tot = cell.buyVol + cell.sellVol;
            if (tot <= 0) continue;
            const delta = cell.buyVol - cell.sellVol;
            const cx = c * clusterColW;
            const fillW = Math.min(clusterColW - 1, (tot / maxClusterVol) * (clusterColW - 1));
            ctx.fillStyle =
              delta >= 0 ? 'rgba(34, 197, 94, 0.30)' : 'rgba(239, 68, 68, 0.30)';
            ctx.fillRect(cx, yTop + 1, fillW, ROW_H - 2);
            ctx.fillStyle =
              delta >= 0
                ? isDark ? '#86efac' : '#065f46'
                : isDark ? '#fca5a5' : '#991b1b';
            ctx.fillText(formatQty(tot), cx + clusterColW - 3, yCenter + 0.5);
          }
        }

        // Resting Order Book volume label
        if (targetSize > 0) {
          const txt = unitMode === 'qty' ? formatQty(targetSize) : formatUsdCompact(notional);
          ctx.font = isYellowWall || isHugeWall ? '700 10.5px var(--font-mono)' : '600 10.5px var(--font-mono)';
          ctx.textAlign = 'left';
          ctx.fillStyle = isYellowWall ? '#111113' : isHugeWall ? '#ffffff' : C.text;
          ctx.fillText(txt, obX + 5, yCenter + 0.5);
        }

        // Inline Position / SL / TP & Pending Order badges right inside the ladder
        let badgeX = obX + volColW - 3;
        const drawBadge = (label: string, bg: string, fg = '#ffffff', cancelId?: number) => {
          ctx.font = '700 8px var(--font-mono)';
          const textW = ctx.measureText(label).width;
          const bw = textW + (cancelId !== undefined ? 14 : 7);
          const bh = 12;
          const bx = badgeX - bw;
          const by = yCenter - bh * 0.5;
          if (bx < obX + 26) return;
          ctx.fillStyle = bg;
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = fg;
          ctx.textAlign = 'left';
          ctx.fillText(label, bx + 3.5, yCenter + 0.5);
          if (cancelId !== undefined) {
            ctx.fillText('×', bx + bw - 8, yCenter + 0.5);
            orderCancelHitboxesRef.current.push({ x: bx, y: by, w: bw, h: bh, id: cancelId });
          }
          badgeX = bx - 3;
        };

        if (entryIdx === i) drawBadge('POS', '#2962ff');
        if (tpIdx === i) drawBadge('TP', '#0fa981');
        if (slIdx === i) drawBadge('SL', '#e53945');
        const rowOrders = pendingByIdx.get(i);
        if (rowOrders) {
          for (const ord of rowOrders) {
            drawBadge(
              `${ord.side === 'long' ? 'L' : 'S'} ${formatUsdCompact(ord.sizeUsd)}`,
              ord.side === 'long' ? '#2563eb' : '#9333ea',
              '#ffffff',
              ord.id
            );
          }
        }

        // Discrete price label on right
        ctx.font =
          i === bestAskIdx || i === bestBidIdx
            ? '700 10.5px var(--font-mono)'
            : '500 10.5px var(--font-mono)';
        ctx.textAlign = 'right';
        ctx.fillStyle =
          i === bestAskIdx || i === bestBidIdx
            ? isDark ? '#ffffff' : '#111827'
            : isAsk
              ? C.askPrice
              : isBid
                ? C.bidPrice
                : C.text;
        ctx.fillText(formatPrice(price, decimals), width - 5, yCenter + 0.5);
      }

      // 2) DRAW SMOOTH GLIDING TICKS PANE (continuous real-time X axis gliding left at 60fps!)
      const midLineY = priceToY(liveMid);
      if (midLineY >= bodyTop && midLineY <= bodyBottom) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(41, 98, 255, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(clustersTotalW, midLineY);
        ctx.lineTo(obX, midLineY);
        ctx.stroke();
        ctx.restore();
      }

      const rightPad = 12;
      const ticksUsableW = Math.max(40, ticksW - rightPad - 8);
      const tStart = liveNowMs - TICKS_WINDOW_MS;
      const visibleTrades: Array<{ x: number; y: number; tr: MarketTradePrint }> = [];
      let maxNotional = 1;

      for (let i = 0; i < trades.length; i++) {
        const tr = trades[i];
        if (tr.timestamp < tStart - 5000) continue;
        const frac = (tr.timestamp - tStart) / TICKS_WINDOW_MS;
        const x = clustersTotalW + 8 + Math.max(0, Math.min(1, frac)) * ticksUsableW;
        const y = Math.max(bodyTop + 6, Math.min(bodyBottom - 6, priceToY(tr.price)));
        visibleTrades.push({ x, y, tr });
        if (tr.notional > maxNotional) maxNotional = tr.notional;
      }

      // Smooth trajectory polyline
      if (visibleTrades.length >= 2) {
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let i = 0; i < visibleTrades.length; i++) {
          const pt = visibleTrades[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Trade print bubbles (green buys / red sells, crisp labels inside large prints)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < visibleTrades.length; i++) {
        const { x, y, tr } = visibleTrades[i];
        if (tr.notional < p.minBubbleUsd) continue;
        const ratio = Math.sqrt(Math.max(0.04, tr.notional / maxNotional));
        const r = 4.2 + ratio * (isSplitHalfRef.current ? 9.5 : 6.8);
        const isBuy = tr.side === 'buy';
        const isBig = p.wallThresholdUsd > 0 && tr.notional >= p.wallThresholdUsd * 0.12;

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = isBuy ? C.buyDot : C.sellDot;
        ctx.globalAlpha = isBig ? 0.96 : 0.84;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = isBig ? 1.5 : 0.8;
        ctx.strokeStyle = isBig ? '#facc15' : isDark ? '#0d0f13' : '#ffffff';
        ctx.stroke();

        if (r >= 8.2) {
          const lbl = unitMode === 'qty' ? formatQty(tr.amount) : formatUsdCompact(tr.notional);
          if (lbl) {
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 7.5px var(--font-mono)';
            ctx.fillText(lbl.slice(0, 4), x, y + 0.5);
          }
        }
      }

      ctx.restore();

      // 3) DRAW VERTICAL DIVIDERS
      ctx.fillStyle = C.border;
      if (p.showClusters) {
        for (let c = 1; c < CLUSTER_COLS; c++) {
          ctx.fillRect(c * clusterColW, bodyTop, 1, bodyH);
        }
        ctx.fillRect(clustersTotalW - 1, 0, 1, height);
      }
      ctx.fillRect(obX - 1, 0, 1, height);
      ctx.fillRect(obX + volColW, 0, 1, bodyBottom);

      // 4) DRAW CRISP TOP COLUMN HEADERS
      ctx.fillStyle = C.headerBg;
      ctx.fillRect(0, 0, width, HEADER_H);
      ctx.fillStyle = C.border;
      ctx.fillRect(0, HEADER_H - 1, width, 1);

      ctx.font = '600 8.5px var(--font-mono)';
      ctx.textBaseline = 'middle';
      if (p.showClusters) {
        for (let c = 0; c < CLUSTER_COLS; c++) {
          ctx.fillStyle = c === CLUSTER_COLS - 1 ? C.accent : C.muted;
          ctx.textAlign = 'center';
          ctx.fillText(
            formatBucketClock(bucketStarts[c], p.clusterSec),
            c * clusterColW + clusterColW * 0.5,
            HEADER_H * 0.5
          );
        }
      }
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'left';
      ctx.fillText(`TICKS ≥${formatLotShort(p.minBubbleUsd)}`, clustersTotalW + 6, HEADER_H * 0.5);
      ctx.fillText(
        `VOL (${unitMode === 'qty' ? symbol.split('/')[0] : '$'})`,
        obX + 5,
        HEADER_H * 0.5
      );
      ctx.fillStyle = bidRatio >= 0.5 ? '#0fa981' : '#e53945';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${Math.round(bidRatio * 100)}/${Math.round((1 - bidRatio) * 100)}`,
        obX + volColW - 4,
        HEADER_H * 0.5
      );
      ctx.fillStyle = C.muted;
      ctx.fillText('PRICE', width - 5, HEADER_H * 0.5);

      // 5) DRAW CLUSTER FOOTER TOTALS
      if (p.showClusters) {
        ctx.fillStyle = C.headerBg;
        ctx.fillRect(0, bodyBottom, width, FOOTER_H);
        ctx.fillStyle = C.border;
        ctx.fillRect(0, bodyBottom, width, 1);
        ctx.font = '700 8.5px var(--font-mono)';
        ctx.textAlign = 'right';
        for (let c = 0; c < CLUSTER_COLS; c++) {
          const tot = clusterTotals[c];
          const delta = tot.buy - tot.sell;
          ctx.fillStyle =
            tot.buy + tot.sell === 0 ? C.muted : delta >= 0 ? '#0fa981' : '#e53945';
          ctx.fillText(
            tot.buy + tot.sell === 0 ? '—' : `${delta >= 0 ? '+' : ''}${formatQty(delta)}`,
            (c + 1) * clusterColW - 3,
            bodyBottom + FOOTER_H * 0.5
          );
        }
        ctx.fillStyle = C.muted;
        ctx.font = '500 9px var(--font-sans)';
        ctx.textAlign = 'left';
        ctx.fillText(
          p.oneClick ? 'LMB Buy · RMB Sell (1-Click Active)' : 'Click row to stage Limit order',
          clustersTotalW + 6,
          bodyBottom + FOOTER_H * 0.5
        );
        ctx.textAlign = 'right';
        ctx.font = '500 9px var(--font-mono)';
        ctx.fillText(`${visibleTrades.length} prints`, width - 6, bodyBottom + FOOTER_H * 0.5);
      }

      // 6) Throttled HUD sync (~5Hz max so React stays ultra-light!)
      if (nowPerf - lastHudPush > 180) {
        lastHudPush = nowPerf;
        const hoveredPct =
          hoverRowIdx !== null && liveMid > 0
            ? ((hoverRowIdx * tick - liveMid) / liveMid) * 100
            : null;
        const upnl =
          pos && pos.symbol === symbol ? calcUnrealizedPnl(pos, liveMid) : null;
        setHud({
          spread: book.spread,
          spreadPct: book.spreadPct,
          decimals,
          activeTick: tick,
          upnl,
          hoveredPct,
          tickCount: trades.length,
          hasData: true,
        });
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isCrypto, symbol, exchange]);

  // Canvas pointer handlers (exact pixel-to-tick hit testing)
  const getRowAtY = useCallback(
    (clientY: number): { price: number; zone: 'ask' | 'bid' } | null => {
      const canvas = canvasRef.current;
      const book = bookRef.current;
      if (!canvas || !book || !book.midPrice) return null;
      const rect = canvas.getBoundingClientRect();
      const y = clientY - rect.top;
      const bodyBottom = rect.height - (prefsRef.current.showClusters ? FOOTER_H : 0);
      if (y < HEADER_H || y > bodyBottom) return null;

      const bodyH = bodyBottom - HEADER_H;
      const liveMid = book.midPrice;
      const steps = getTickSteps(liveMid);
      const effIdx =
        tickIdxRef.current >= 0
          ? Math.min(steps.length - 1, tickIdxRef.current)
          : getDefaultTickIdx(liveMid, steps);
      const tick = steps[effIdx] ?? 1;
      const decimals = getPriceDecimals(tick);
      const centerY = HEADER_H + bodyH * 0.5 + scrollOffsetPxRef.current;
      const rowPrice = smoothMidRef.current + (centerY - y) / (ROW_H / tick);
      const snappedIdx = Math.round(rowPrice / tick);
      const price = Number((snappedIdx * tick).toFixed(decimals));
      return { price, zone: price >= (book.bestAsk ?? liveMid) ? 'ask' : 'bid' };
    },
    []
  );

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    hoverPosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handleCanvasMouseLeave = useCallback(() => {
    hoverPosRef.current = null;
  }, []);

  const handleCanvasWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    scrollOffsetPxRef.current = Math.max(
      -ROW_H * 60,
      Math.min(ROW_H * 60, scrollOffsetPxRef.current - Math.sign(e.deltaY) * ROW_H * 2)
    );
  }, []);

  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();

      // Check inline cancel badge hitboxes first
      if (e.button === 0 && onCancelOrder) {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        for (const box of orderCancelHitboxesRef.current) {
          if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
            onCancelOrder(box.id);
            return;
          }
        }
      }

      const hit = getRowAtY(e.clientY);
      if (!hit) return;

      const p = prefsRef.current;
      const lotUsd = p.lots[p.activeLotIdx] ?? 1000;
      if (p.oneClick && onPlaceQuickOrder) {
        if (e.button === 0) {
          onPlaceQuickOrder({
            side: 'long',
            orderType: hit.zone === 'bid' ? 'limit' : 'market',
            sizeUsd: lotUsd,
            leverage: p.leverage,
            limitPrice: hit.zone === 'bid' ? hit.price : undefined,
          });
        } else {
          onPlaceQuickOrder({
            side: 'short',
            orderType: hit.zone === 'ask' ? 'limit' : 'market',
            sizeUsd: lotUsd,
            leverage: p.leverage,
            limitPrice: hit.zone === 'ask' ? hit.price : undefined,
          });
        }
        return;
      }

      onSelectPrice(hit.price, e.button === 0 ? (hit.zone === 'bid' ? 'long' : 'short') : 'short');
    },
    [getRowAtY, onCancelOrder, onPlaceQuickOrder, onSelectPrice]
  );

  const handleResetClusters = () => {
    tradesRef.current = [];
    seenIdsRef.current.clear();
  };

  const commitLotEdit = (idx: number) => {
    const val = Number(editingLotDraft);
    if (Number.isFinite(val) && val >= 10) {
      updatePrefs({
        lots: prefs.lots.map((l, i) => (i === idx ? Math.round(val) : l)),
        activeLotIdx: idx,
      });
    }
    setEditingLotIdx(null);
  };

  const pairPendingOrders = useMemo(
    () => pendingOrders.filter((o) => o.symbol === symbol && o.exchange === exchange),
    [pendingOrders, symbol, exchange]
  );

  const tickSteps = useMemo(
    () => getTickSteps(bookRef.current?.midPrice ?? 100),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hud.activeTick, symbol]
  );
  const effectiveTickIdx =
    tickIdx >= 0
      ? Math.min(tickSteps.length - 1, tickIdx)
      : Math.max(0, tickSteps.findIndex((s) => Math.abs(s - hud.activeTick) < 1e-10));

  const activeLotUsd = prefs.lots[prefs.activeLotIdx] ?? 1000;
  const panelWidthClass = isSplitHalf
    ? 'flex-1 min-w-0'
    : prefs.wideMode
      ? 'w-[460px] shrink-0'
      : 'w-[380px] shrink-0';
  const [baseAsset] = symbol.split('/');

  return (
    <aside
      ref={panelRef}
      className={`${panelWidthClass} border-l border-[#d4d4d8] dark:border-[#24262d] bg-white dark:bg-[#0d0f13] flex flex-col min-h-0 overflow-hidden select-none`}
    >
      {/* Top Instrument Header */}
      <div className="h-[34px] px-2.5 border-b border-[#e4e4e7] dark:border-[#23262e] bg-[#f4f5f7] dark:bg-[#17191f] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              !isCrypto
                ? 'bg-[#71717a]'
                : isPaused
                  ? 'bg-amber-400'
                  : connState === 'live'
                    ? 'bg-[#16a34a]'
                    : connState === 'error'
                      ? 'bg-[#e53945]'
                      : 'bg-amber-400 animate-pulse'
            }`}
            title={connState === 'live' ? 'Real-time stream active' : connState}
          />
          <span className="text-[12px] font-bold font-mono tracking-tight text-[#111113] dark:text-white truncate">
            {getDisplaySymbol(symbol)}
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-wider text-[#71717a] dark:text-[#8b92a2] shrink-0">
            {isCrypto ? exchangeName : 'YAHOO'}
          </span>
          {isCrypto && hud.spread !== null && (
            <span className="hidden sm:inline text-[10px] font-mono tabular-nums text-[#71717a] dark:text-[#9ca3af] shrink-0">
              Spr {formatPrice(hud.spread, hud.decimals)} ({(hud.spreadPct ?? 0).toFixed(3)}%)
            </span>
          )}
          {hud.hoveredPct !== null && (
            <span
              className={`hidden md:inline text-[10px] font-mono font-semibold tabular-nums shrink-0 ${
                hud.hoveredPct >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
              }`}
            >
              {hud.hoveredPct >= 0 ? '+' : ''}
              {hud.hoveredPct.toFixed(2)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isCrypto && (
            <>
              {prefs.showClusters && (
                <>
                  <select
                    value={prefs.clusterSec}
                    onChange={(e) =>
                      updatePrefs({ clusterSec: Number(e.target.value) as ClusterIntervalSec })
                    }
                    aria-label="Cluster interval"
                    className="h-[22px] px-1 text-[9.5px] font-mono rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0f1116] text-[#111113] dark:text-[#e5e7eb] focus:outline-none cursor-pointer"
                  >
                    <option value={10}>10s</option>
                    <option value={30}>30s</option>
                    <option value={60}>1m</option>
                    <option value={300}>5m</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleResetClusters}
                    title="Clear cluster memory"
                    className="p-1 rounded-sm text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => updatePrefs({ showClusters: !prefs.showClusters })}
                title="Toggle Clusters panel"
                className={`h-[22px] px-1.5 text-[9.5px] font-mono font-bold rounded-sm border cursor-pointer ${
                  prefs.showClusters
                    ? 'border-[#2962ff]/60 bg-[#2962ff]/15 text-[#2962ff] dark:text-[#7da3ff]'
                    : 'border-[#d4d4d8] dark:border-[#2e323d] text-[#71717a]'
                }`}
              >
                CL
              </button>
              <button
                type="button"
                onClick={() => setSizeUnitMode((m) => (m === 'qty' ? 'usd' : 'qty'))}
                title="Toggle volume unit (Base Qty / USD)"
                className="h-[22px] px-1.5 text-[9.5px] font-mono font-bold rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                {sizeUnitMode === 'qty' ? baseAsset : '$'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onToggleSplitHalf
                    ? onToggleSplitHalf()
                    : updatePrefs({ wideMode: !prefs.wideMode })
                }
                title={isSplitHalf ? 'Compact side drawer' : '50/50 Split (half chart / half DOM)'}
                className="p-1 rounded-sm text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                {isSplitHalf ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                title="CScalp DOM settings"
                className={`p-1 rounded-sm cursor-pointer ${
                  showSettings
                    ? 'bg-[#2962ff]/18 text-[#2962ff]'
                    : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                title={isPaused ? 'Resume live stream' : 'Pause live stream'}
                className={`p-1 rounded-sm cursor-pointer ${
                  isPaused ? 'text-amber-500 bg-amber-500/12' : 'text-[#0fa981] hover:bg-[#0fa981]/12'
                }`}
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CScalp terminal"
            className="p-1 rounded-sm text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!isCrypto ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-3">
          <div className="text-[14px] font-semibold text-[#111113] dark:text-white">
            Level 2 Depth Unavailable
          </div>
          <p className="text-[12px] max-w-sm leading-relaxed text-[#71717a] dark:text-[#9ca3af]">
            Equities, FX, and futures from Yahoo Finance do not stream Level 2 order books or tick prints. Switch to a crypto pair to open the CScalp terminal.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSwitchToCrypto('BTC/USDT')}
              className="px-3.5 py-1.5 text-[11px] font-semibold rounded bg-[#2962ff] text-white hover:bg-[#1e50d8] cursor-pointer"
            >
              Open BTC/USDT
            </button>
            <button
              type="button"
              onClick={onOpenWatchlist}
              className="px-3.5 py-1.5 text-[11px] font-medium rounded border border-[#d4d4d8] dark:border-[#2e323d] hover:border-[#2962ff] cursor-pointer"
            >
              Watchlist
            </button>
          </div>
        </div>
      ) : (
        <>
          {showSettings && (
            <div className="px-2.5 py-2 border-b border-[#e4e4e7] dark:border-[#23262e] bg-[#f8f8fa] dark:bg-[#14171d] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] shrink-0">
              <label className="space-y-0.5">
                <span className="text-[#71717a] block">Yellow Wall ($)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={prefs.wallThresholdUsd}
                  onChange={(e) =>
                    updatePrefs({ wallThresholdUsd: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-1.5 py-0.5 font-mono bg-white dark:bg-[#0d0f13] border border-[#d4d4d8] dark:border-[#2e323d] rounded-sm focus:outline-none focus:border-[#2962ff]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#71717a] block">Purple Wall ($)</span>
                <input
                  type="number"
                  min={0}
                  step={25000}
                  value={prefs.hugeWallThresholdUsd}
                  onChange={(e) =>
                    updatePrefs({
                      hugeWallThresholdUsd: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-1.5 py-0.5 font-mono bg-white dark:bg-[#0d0f13] border border-[#d4d4d8] dark:border-[#2e323d] rounded-sm focus:outline-none focus:border-[#2962ff]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#71717a] block">Min Bubble ($)</span>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={prefs.minBubbleUsd}
                  onChange={(e) =>
                    updatePrefs({ minBubbleUsd: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-1.5 py-0.5 font-mono bg-white dark:bg-[#0d0f13] border border-[#d4d4d8] dark:border-[#2e323d] rounded-sm focus:outline-none focus:border-[#2962ff]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#71717a] block">Leverage</span>
                <select
                  value={prefs.leverage}
                  onChange={(e) => updatePrefs({ leverage: Number(e.target.value) })}
                  className="w-full px-1 py-0.5 font-mono bg-white dark:bg-[#0d0f13] border border-[#d4d4d8] dark:border-[#2e323d] rounded-sm focus:outline-none focus:border-[#2962ff]"
                >
                  {[1, 2, 5, 10, 20, 50].map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}x
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {activePosition && (
            <div
              className={`px-2.5 py-1 border-b flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums shrink-0 ${
                (hud.upnl ?? 0) >= 0
                  ? 'border-[#0fa981]/35 bg-[#0fa981]/15 text-[#0b7357] dark:text-[#5ef2c6]'
                  : 'border-[#e53945]/35 bg-[#e53945]/15 text-[#b91c28] dark:text-[#ff838c]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-extrabold uppercase">{activePosition.side}</span>
                <span>{formatQty(activePosition.qty)} {baseAsset}</span>
                <span className="opacity-80">@{formatPrice(activePosition.entryPrice, hud.decimals)}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-extrabold">
                  {hud.upnl !== null ? formatSignedCurrency(hud.upnl) : '—'}
                </span>
                {onClosePosition && (
                  <button
                    type="button"
                    onClick={() => onClosePosition(activePosition.id)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#e53945] text-white text-[9px] font-sans font-bold hover:bg-[#c92a36] cursor-pointer"
                  >
                    <Square className="w-2 h-2 fill-current" />
                    <span>CLOSE</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {streamError && (
            <div className="px-2.5 py-1 border-b border-amber-500/30 bg-amber-500/10 flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400 shrink-0">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{streamError}</span>
            </div>
          )}

          {/* 60FPS GPU-ACCELERATED CANVAS BODY */}
          <div ref={canvasWrapRef} className="flex-1 min-h-0 relative overflow-hidden">
            <canvas
              ref={canvasRef}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              onMouseDown={handleCanvasMouseDown}
              onWheel={handleCanvasWheel}
              onContextMenu={(e) => e.preventDefault()}
              className="block w-full h-full cursor-crosshair"
            />
          </div>

          {/* Bottom 5-Slot Working Lot & Controls Bar */}
          <div className="px-2 py-1.5 border-t border-[#d4d4d8] dark:border-[#23262e] bg-[#f4f5f7] dark:bg-[#17191f] space-y-1.5 shrink-0">
            <div className="grid grid-cols-5 gap-1">
              {prefs.lots.map((lotUsd, idx) => {
                const isActive = prefs.activeLotIdx === idx;
                if (editingLotIdx === idx) {
                  return (
                    <input
                      key={idx}
                      type="number"
                      min={10}
                      autoFocus
                      value={editingLotDraft}
                      onChange={(e) => setEditingLotDraft(e.target.value)}
                      onBlur={() => commitLotEdit(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitLotEdit(idx);
                        if (e.key === 'Escape') setEditingLotIdx(null);
                      }}
                      className="h-[24px] px-1 text-[10px] font-mono text-center bg-white dark:bg-[#0d0f13] border border-[#2962ff] rounded-sm focus:outline-none"
                    />
                  );
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updatePrefs({ activeLotIdx: idx })}
                    onDoubleClick={() => {
                      setEditingLotIdx(idx);
                      setEditingLotDraft(String(lotUsd));
                    }}
                    title="Click to select lot · Double-click to edit USD size"
                    className={`h-[24px] text-[10px] font-mono font-bold rounded-sm border transition-colors cursor-pointer ${
                      isActive
                        ? 'border-[#2962ff] bg-[#2962ff] text-white'
                        : 'border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[#111113] dark:text-[#d4d4d8] hover:border-[#2962ff]'
                    }`}
                  >
                    {formatLotShort(lotUsd)}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updatePrefs({ oneClick: !prefs.oneClick })}
                  className={`inline-flex items-center gap-0.5 h-[24px] px-1.5 text-[9.5px] font-bold rounded-sm border cursor-pointer ${
                    prefs.oneClick
                      ? 'border-amber-500 bg-amber-400 text-[#111113]'
                      : 'border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[#71717a]'
                  }`}
                >
                  <Zap className="w-2.5 h-2.5" />
                  <span>{prefs.oneClick ? '1-Click' : 'Stage'}</span>
                </button>

                {onPlaceQuickOrder && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onPlaceQuickOrder({
                          side: 'long',
                          orderType: 'market',
                          sizeUsd: activeLotUsd,
                          leverage: prefs.leverage,
                        })
                      }
                      className="h-[24px] px-2.5 text-[10px] font-bold rounded-sm bg-[#16a34a] text-white hover:bg-[#15803d] cursor-pointer"
                    >
                      Buy Mkt
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlaceQuickOrder({
                          side: 'short',
                          orderType: 'market',
                          sizeUsd: activeLotUsd,
                          leverage: prefs.leverage,
                        })
                      }
                      className="h-[24px] px-2.5 text-[10px] font-bold rounded-sm bg-[#dc2626] text-white hover:bg-[#b91c1c] cursor-pointer"
                    >
                      Sell Mkt
                    </button>
                  </>
                )}

                {pairPendingOrders.length > 0 && onCancelOrder && (
                  <button
                    type="button"
                    onClick={() => pairPendingOrders.forEach((o) => onCancelOrder(o.id))}
                    className="h-[24px] px-1.5 text-[9.5px] font-bold rounded-sm border border-[#e53945]/50 text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
                  >
                    Cxl ({pairPendingOrders.length})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTickIdx(Math.max(0, effectiveTickIdx - 1))}
                  disabled={effectiveTickIdx === 0}
                  title="Finer tick step"
                  className="w-[22px] h-[24px] rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[12px] font-bold disabled:opacity-35 hover:border-[#2962ff] cursor-pointer"
                >
                  −
                </button>
                <div
                  className="h-[24px] px-1.5 min-w-[40px] flex items-center justify-center rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[9.5px] font-mono text-[#111113] dark:text-[#e5e7eb]"
                  title="Tick step"
                >
                  {hud.activeTick}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTickIdx(Math.min(tickSteps.length - 1, effectiveTickIdx + 1))
                  }
                  disabled={effectiveTickIdx >= tickSteps.length - 1}
                  title="Coarser tick step"
                  className="w-[22px] h-[24px] rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[12px] font-bold disabled:opacity-35 hover:border-[#2962ff] cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={centerLadder}
                  title="Re-center ladder on spread (press C)"
                  className="w-[24px] h-[24px] ml-0.5 flex items-center justify-center rounded-sm border border-[#d4d4d8] dark:border-[#2e323d] bg-white dark:bg-[#0d0f13] text-[#71717a] hover:text-[#2962ff] hover:border-[#2962ff] cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </aside>
  );
};
