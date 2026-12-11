import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  DEFAULT_WATCHLIST_SYMBOLS,
  INSTRUMENT_MAP,
  INSTRUMENTS,
  resolveInstrument,
} from './src/data/instruments.ts';
import {
  getTwelveDataDiagnostics,
  getTwelveDataHistory,
  getTwelveDataPrice,
  getTwelveDataQuote,
  isTwelveDataConfigured,
  resolveTwelveDataInterval,
} from './server/twelveData.ts';
import { fetchSpotBboQuote, supportsSpotBbo } from './server/spotBbo.ts';
import { liveMarketHub } from './server/liveStream.ts';
import { evaluateFeedDiscrepancy } from './src/utils/feedDiscrepancy.ts';
import type {
  AlertCondition,
  AssetCategory,
  Candle,
  CandleResponse,
  EconomicEvent,
  FeedStatus,
  InstrumentDefinition,
  InstrumentFeedType,
  LiveTickEvent,
  MarketQuote,
  NewsArticle,
  PriceAlert,
  SpotReferenceQuote,
  Timeframe,
  UserPreferences,
} from './src/types/market.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Strict allowlist mapping all timeframes (1m to 1M) to upstream provider parameters
const TIMEFRAME_CONFIG: Record<
  Timeframe,
  {
    yahooInterval: string;
    yahooRange: string;
    binanceInterval: string;
    aggregateTo4h?: boolean;
  }
> = {
  '1m': { yahooInterval: '1m', yahooRange: '1d', binanceInterval: '1m' },
  '5m': { yahooInterval: '5m', yahooRange: '5d', binanceInterval: '5m' },
  '15m': { yahooInterval: '15m', yahooRange: '1mo', binanceInterval: '15m' },
  '30m': { yahooInterval: '30m', yahooRange: '1mo', binanceInterval: '30m' },
  '1h': { yahooInterval: '60m', yahooRange: '2mo', binanceInterval: '1h' },
  '4h': { yahooInterval: '60m', yahooRange: '6mo', binanceInterval: '4h', aggregateTo4h: true },
  '1d': { yahooInterval: '1d', yahooRange: '2y', binanceInterval: '1d' },
  '1w': { yahooInterval: '1wk', yahooRange: '5y', binanceInterval: '1w' },
  '1M': { yahooInterval: '1mo', yahooRange: '10y', binanceInterval: '1M' },
};

const VALID_TIMEFRAMES = new Set<Timeframe>([
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
]);

const VALID_CATEGORIES = new Set<AssetCategory>([
  'metals',
  'forex',
  'crypto',
  'indices',
  'commodities',
]);

// --- In-memory TTL Caches ---
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const quoteCache = new Map<string, CacheEntry<MarketQuote>>();
const candleCache = new Map<string, CacheEntry<CandleResponse>>();
let newsCache: CacheEntry<NewsArticle[]> | null = null;

// --- Server-side User State (Watchlist, Alerts, Preferences) ---
let watchlistSymbols: string[] = [...DEFAULT_WATCHLIST_SYMBOLS];
const priceAlerts = new Map<string, PriceAlert>();
let userPreferences: UserPreferences = {
  displayName: 'Market Analyst',
  email: 'analyst@romanfx.io',
  accountCurrency: 'USD',
  defaultTimeframe: '1h',
  defaultChartType: 'candles',
  defaultRiskPercent: 1.0,
  timezone: 'UTC',
  refreshIntervalSec: 15,
  alertSoundEnabled: true,
};

// --- Security Middleware: Sliding-Window Rate Limiter ---
const rateWindowMap = new Map<string, { count: number; resetAt: number }>();

function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const clientKey = req.ip || req.socket.remoteAddress || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 360;

  const record = rateWindowMap.get(clientKey);
  if (!record || now > record.resetAt) {
    rateWindowMap.set(clientKey, { count: 1, resetAt: now + windowMs });
    next();
    return;
  }

  record.count += 1;
  if (record.count > maxRequests) {
    res.status(429).json({ error: 'Rate limit exceeded. Please retry shortly.' });
    return;
  }
  next();
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ROMANFX-MarketData/1.0)',
        Accept: 'application/json, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function bucketSecondsForTimeframe(timeframe: Timeframe): number | null {
  switch (timeframe) {
    case '1m':
      return 60;
    case '5m':
      return 300;
    case '15m':
      return 900;
    case '30m':
      return 1800;
    case '1h':
      return 3600;
    case '4h':
      return 14400;
    default:
      return null;
  }
}

function normalizeAndMergeCandles(candles: Candle[], timeframe: Timeframe): Candle[] {
  const bucketSize = bucketSecondsForTimeframe(timeframe);
  if (!bucketSize) {
    return [...candles].sort((a, b) => a.time - b.time);
  }
  const buckets = new Map<number, Candle>();
  for (const c of candles) {
    const alignedTime = Math.floor(c.time / bucketSize) * bucketSize;
    const existing = buckets.get(alignedTime);
    if (!existing) {
      buckets.set(alignedTime, { ...c, time: alignedTime });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

function aggregateCandles4h(hourly: Candle[]): Candle[] {
  return normalizeAndMergeCandles(hourly, '4h');
}

// --- Real Provider Integrations (NEVER fabricate prices when disconnected) ---
interface BinanceTicker24h {
  lastPrice?: string;
  prevClosePrice?: string;
  openPrice?: string;
  highPrice?: string;
  lowPrice?: string;
  priceChange?: string;
  priceChangePercent?: string;
  volume?: string;
}

async function fetchBinanceQuote(inst: InstrumentDefinition): Promise<MarketQuote | null> {
  if (!inst.binanceSymbol) return null;
  const url = `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(inst.binanceSymbol)}`;
  try {
    const res = await fetchWithTimeout(url, 4000);
    if (!res.ok) return null;
    const data = (await res.json()) as BinanceTicker24h;
    const price = Number(data.lastPrice);
    if (!Number.isFinite(price) || price <= 0) return null;
    const prevClose = Number(data.prevClosePrice);
    const open = Number(data.openPrice);
    const high = Number(data.highPrice);
    const low = Number(data.lowPrice);
    const change = Number(data.priceChange);
    const changePercent = Number(data.priceChangePercent);
    const volume = Number(data.volume);

    return {
      symbol: inst.symbol,
      name: inst.name,
      shortName: inst.shortName,
      category: inst.category,
      exchange: 'Binance Spot',
      quoteCurrency: inst.quoteCurrency,
      decimals: inst.decimals,
      price: roundTo(price, inst.decimals),
      previousClose: Number.isFinite(prevClose) ? roundTo(prevClose, inst.decimals) : null,
      open: Number.isFinite(open) ? roundTo(open, inst.decimals) : null,
      dayHigh: Number.isFinite(high) ? roundTo(high, inst.decimals) : null,
      dayLow: Number.isFinite(low) ? roundTo(low, inst.decimals) : null,
      change: Number.isFinite(change) ? roundTo(change, inst.decimals) : null,
      changePercent: Number.isFinite(changePercent) ? Number(changePercent.toFixed(2)) : null,
      volume: Number.isFinite(volume) ? Math.round(volume) : null,
      updatedAt: new Date().toISOString(),
      feedStatus: 'live',
      delayMinutes: 0,
      provider: 'Binance Spot',
    };
  } catch {
    return null;
  }
}

async function fetchBinanceCandles(
  inst: InstrumentDefinition,
  timeframe: Timeframe,
): Promise<Candle[] | null> {
  if (!inst.binanceSymbol) return null;
  const interval = TIMEFRAME_CONFIG[timeframe].binanceInterval;
  const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(inst.binanceSymbol)}&interval=${interval}&limit=300`;
  try {
    const res = await fetchWithTimeout(url, 5000);
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const candles: Candle[] = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const openTimeMs = Number(row[0]);
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const volume = Number(row[5]);
      if (
        Number.isFinite(openTimeMs) &&
        Number.isFinite(open) &&
        Number.isFinite(high) &&
        Number.isFinite(low) &&
        Number.isFinite(close) &&
        open > 0
      ) {
        candles.push({
          time: Math.floor(openTimeMs / 1000),
          open: roundTo(open, inst.decimals),
          high: roundTo(high, inst.decimals),
          low: roundTo(low, inst.decimals),
          close: roundTo(close, inst.decimals),
          volume: Number.isFinite(volume) ? Math.round(volume) : 0,
        });
      }
    }
    return candles.length > 0 ? candles : null;
  } catch {
    return null;
  }
}

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        instrumentType?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        regularMarketTime?: number;
        exchangeDataDelayedBy?: number;
        fullExchangeName?: string;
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
}

function resolveYahooInstrumentMeta(
  inst: InstrumentDefinition,
  meta: NonNullable<NonNullable<YahooChartPayload['chart']>['result']>[number]['meta'],
): {
  instrumentType: InstrumentFeedType;
  upstreamSymbol: string;
  providerName: string;
  exchangeUtcIso: string;
  delayMinutes: number;
  feedStatus: FeedStatus;
} {
  const upstreamSymbol = meta?.symbol || inst.yahooSymbol;
  const rawType = (meta?.instrumentType || '').toUpperCase();
  const instrumentType: InstrumentFeedType =
    rawType === 'FUTURE' || upstreamSymbol.endsWith('=F')
      ? 'futures'
      : rawType === 'INDEX' || upstreamSymbol.startsWith('^')
        ? 'index'
        : rawType === 'CURRENCY' || upstreamSymbol.endsWith('=X') || rawType === 'CRYPTOCURRENCY'
          ? 'spot'
          : 'unknown';

  const exchangeLabel = meta?.fullExchangeName || (instrumentType === 'futures' ? 'COMEX' : 'Yahoo');
  const providerName =
    instrumentType === 'futures'
      ? `Yahoo Finance (${exchangeLabel} Futures ${upstreamSymbol})`
      : meta?.fullExchangeName
        ? `Yahoo Finance (${meta.fullExchangeName})`
        : 'Yahoo Finance';

  const marketSec =
    typeof meta?.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime) && meta.regularMarketTime > 0
      ? meta.regularMarketTime
      : null;
  const exchangeMs = marketSec !== null ? marketSec * 1000 : Date.now();
  const exchangeUtcIso = new Date(exchangeMs).toISOString();

  const reportedDelay =
    typeof meta?.exchangeDataDelayedBy === 'number' && meta.exchangeDataDelayedBy > 0
      ? Math.round(meta.exchangeDataDelayedBy)
      : 0;
  const observedDelay = Math.max(0, Math.floor((Date.now() - exchangeMs) / 60_000));
  const delayMinutes = Math.max(reportedDelay, observedDelay >= 2 ? observedDelay : 0);
  const feedStatus: FeedStatus = delayMinutes >= 2 ? 'delayed' : 'live';

  return {
    instrumentType,
    upstreamSymbol,
    providerName,
    exchangeUtcIso,
    delayMinutes,
    feedStatus,
  };
}

function makeDisconnectedQuote(inst: InstrumentDefinition, reason: string): MarketQuote {
  return {
    symbol: inst.symbol,
    name: inst.name,
    shortName: inst.shortName,
    category: inst.category,
    exchange: inst.exchange,
    quoteCurrency: inst.quoteCurrency,
    decimals: inst.decimals,
    price: null,
    previousClose: null,
    open: null,
    dayHigh: null,
    dayLow: null,
    change: null,
    changePercent: null,
    volume: null,
    updatedAt: new Date().toISOString(),
    feedStatus: 'disconnected',
    delayMinutes: 0,
    provider: 'Disconnected',
    errorMessage: reason,
  };
}

async function fetchRealCandles(
  inst: InstrumentDefinition,
  timeframe: Timeframe,
): Promise<CandleResponse> {
  // Prefer real-time Binance Spot for crypto assets when available
  if (inst.binanceSymbol) {
    const [binanceCandles, binanceQuote] = await Promise.all([
      fetchBinanceCandles(inst, timeframe),
      fetchBinanceQuote(inst),
    ]);
    if (binanceCandles && binanceCandles.length > 0) {
      const updatedAt = binanceQuote?.updatedAt ?? new Date().toISOString();
      return {
        symbol: inst.symbol,
        timeframe,
        decimals: inst.decimals,
        candles: binanceCandles,
        quote: binanceQuote
          ? {
              ...binanceQuote,
              instrumentType: 'spot',
              upstreamSymbol: inst.binanceSymbol,
            }
          : null,
        updatedAt,
        feedStatus: 'live',
        delayMinutes: 0,
        provider: 'Binance Spot',
        instrumentType: 'spot',
        upstreamSymbol: inst.binanceSymbol,
      };
    }
  }

  const cfg = TIMEFRAME_CONFIG[timeframe];
  const encodedSymbol = encodeURIComponent(inst.yahooSymbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?interval=${cfg.yahooInterval}&range=${cfg.yahooRange}&includePrePost=false`;

  try {
    const [response, spotReference] = await Promise.all([
      fetchWithTimeout(url, 6500),
      supportsSpotBbo(inst.symbol) ? fetchSpotBboQuote(inst.symbol, inst.decimals) : Promise.resolve(null),
    ]);
    if (!response.ok) {
      throw new Error(`Provider returned HTTP ${response.status}`);
    }
    const data = (await response.json()) as YahooChartPayload;
    const result = data.chart?.result?.[0];
    if (!result || !result.meta) {
      throw new Error('Market provider returned an empty chart payload');
    }

    const timestamps = result.timestamp ?? [];
    const q = result.indicators?.quote?.[0];
    const opens = q?.open ?? [];
    const highs = q?.high ?? [];
    const lows = q?.low ?? [];
    const closes = q?.close ?? [];
    const volumes = q?.volume ?? [];

    let candles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i += 1) {
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closes[i];
      if (
        typeof o === 'number' &&
        typeof h === 'number' &&
        typeof l === 'number' &&
        typeof c === 'number' &&
        Number.isFinite(o) &&
        Number.isFinite(h) &&
        Number.isFinite(l) &&
        Number.isFinite(c) &&
        h >= l &&
        o > 0
      ) {
        candles.push({
          time: timestamps[i],
          open: roundTo(o, inst.decimals),
          high: roundTo(h, inst.decimals),
          low: roundTo(l, inst.decimals),
          close: roundTo(c, inst.decimals),
          volume:
            typeof volumes[i] === 'number' && Number.isFinite(volumes[i])
              ? Math.max(0, Math.round(volumes[i] as number))
              : 0,
        });
      }
    }

    // Align intraday candle open timestamps to exact UTC interval boundaries (e.g., :00 for 1m)
    if (candles.length > 0) {
      candles = cfg.aggregateTo4h
        ? aggregateCandles4h(candles)
        : normalizeAndMergeCandles(candles, timeframe);
    }

    const meta = result.meta;
    const yahooInfo = resolveYahooInstrumentMeta(inst, meta);

    const lastCandle = candles[candles.length - 1];
    const firstCandle = candles[0];

    const livePrice =
      typeof meta.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)
        ? roundTo(meta.regularMarketPrice, inst.decimals)
        : lastCandle?.close ?? null;

    const prevClose =
      typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
        ? roundTo(meta.chartPreviousClose, inst.decimals)
        : typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
          ? roundTo(meta.previousClose, inst.decimals)
          : firstCandle?.open ?? null;

    const change =
      livePrice !== null && prevClose !== null
        ? roundTo(livePrice - prevClose, inst.decimals)
        : null;
    const changePercent =
      change !== null && prevClose !== null && prevClose > 0
        ? Number(((change / prevClose) * 100).toFixed(2))
        : null;

    const dayHigh =
      typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
        ? roundTo(meta.regularMarketDayHigh, inst.decimals)
        : lastCandle
          ? Math.max(...candles.slice(-24).map((x) => x.high))
          : null;

    const dayLow =
      typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
        ? roundTo(meta.regularMarketDayLow, inst.decimals)
        : lastCandle
          ? Math.min(...candles.slice(-24).map((x) => x.low))
          : null;

    const quote: MarketQuote = {
      symbol: inst.symbol,
      name: inst.name,
      shortName: inst.shortName,
      category: inst.category,
      exchange: yahooInfo.instrumentType === 'futures' ? `${meta.fullExchangeName || 'COMEX'} Futures` : inst.exchange,
      quoteCurrency: inst.quoteCurrency,
      decimals: inst.decimals,
      price: livePrice,
      bid: yahooInfo.instrumentType === 'spot' ? spotReference?.bid ?? null : null,
      ask: yahooInfo.instrumentType === 'spot' ? spotReference?.ask ?? null : null,
      spread: yahooInfo.instrumentType === 'spot' ? spotReference?.spread ?? null : null,
      previousClose: prevClose,
      open: lastCandle?.open ?? prevClose,
      dayHigh,
      dayLow,
      change,
      changePercent,
      volume:
        typeof meta.regularMarketVolume === 'number' && Number.isFinite(meta.regularMarketVolume)
          ? Math.round(meta.regularMarketVolume)
          : lastCandle?.volume ?? null,
      updatedAt: yahooInfo.exchangeUtcIso,
      feedStatus: yahooInfo.feedStatus,
      delayMinutes: yahooInfo.delayMinutes,
      provider: yahooInfo.providerName,
      instrumentType: yahooInfo.instrumentType,
      upstreamSymbol: yahooInfo.upstreamSymbol,
      spotReference,
    };

    return {
      symbol: inst.symbol,
      timeframe,
      decimals: inst.decimals,
      candles,
      quote,
      updatedAt: yahooInfo.exchangeUtcIso,
      feedStatus: yahooInfo.feedStatus,
      delayMinutes: yahooInfo.delayMinutes,
      provider: yahooInfo.providerName,
      instrumentType: yahooInfo.instrumentType,
      upstreamSymbol: yahooInfo.upstreamSymbol,
      spotReference,
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unable to connect to upstream market data provider.';
    return {
      symbol: inst.symbol,
      timeframe,
      decimals: inst.decimals,
      candles: [],
      quote: makeDisconnectedQuote(inst, message),
      updatedAt: new Date().toISOString(),
      feedStatus: 'disconnected',
      delayMinutes: 0,
      provider: 'Disconnected',
      errorMessage: `Market feed disconnected (${message}). No synthetic prices were fabricated.`,
    };
  }
}

async function getQuoteForInstrument(inst: InstrumentDefinition): Promise<MarketQuote> {
  const cached = quoteCache.get(inst.symbol);
  if (cached && cached.expiresAt > Date.now()) {
    const wsTick = liveMarketHub.getLatestTick(inst.symbol);
    if (
      wsTick &&
      cached.value.price !== null &&
      (!cached.value.instrumentType ||
        !wsTick.instrumentType ||
        cached.value.instrumentType === wsTick.instrumentType)
    ) {
      const price = roundTo(wsTick.price, inst.decimals);
      const prevClose = cached.value.previousClose;
      const change = prevClose !== null ? roundTo(price - prevClose, inst.decimals) : cached.value.change;
      const changePercent =
        prevClose !== null && prevClose > 0 && change !== null
          ? Number(((change / prevClose) * 100).toFixed(2))
          : cached.value.changePercent;
      return {
        ...cached.value,
        price,
        bid: wsTick.bid ?? cached.value.bid,
        ask: wsTick.ask ?? cached.value.ask,
        spread: wsTick.spread ?? cached.value.spread,
        change,
        changePercent,
        dayHigh: cached.value.dayHigh !== null ? Math.max(cached.value.dayHigh, price) : null,
        dayLow: cached.value.dayLow !== null ? Math.min(cached.value.dayLow, price) : null,
        updatedAt: wsTick.updatedAt,
        provider: wsTick.provider,
        feedStatus: 'live',
      };
    }
    return cached.value;
  }

  if (inst.binanceSymbol) {
    const binanceQuote = await fetchBinanceQuote(inst);
    if (binanceQuote) {
      const tagged: MarketQuote = {
        ...binanceQuote,
        instrumentType: 'spot',
        upstreamSymbol: inst.binanceSymbol,
      };
      quoteCache.set(inst.symbol, { value: tagged, expiresAt: Date.now() + 10_000 });
      return tagged;
    }
  }

  // Try genuine Spot BBO reference in parallel for Spot FX & Metals
  const spotPromise: Promise<SpotReferenceQuote | null> = supportsSpotBbo(inst.symbol)
    ? fetchSpotBboQuote(inst.symbol, inst.decimals)
    : Promise.resolve(null);

  // Try Twelve Data primary Spot quote if configured
  if (isTwelveDataConfigured()) {
    const [tdQuote, spotRef] = await Promise.all([getTwelveDataQuote(inst), spotPromise]);
    if ((tdQuote.status === 'LIVE' || tdQuote.status === 'DELAYED') && tdQuote.price !== null) {
      const quote: MarketQuote = {
        symbol: inst.symbol,
        name: inst.name,
        shortName: inst.shortName,
        category: inst.category,
        exchange: tdQuote.exchange || inst.exchange,
        quoteCurrency: inst.quoteCurrency,
        decimals: inst.decimals,
        price: roundTo(tdQuote.price, inst.decimals),
        bid: spotRef?.bid ?? null,
        ask: spotRef?.ask ?? null,
        spread: spotRef?.spread ?? null,
        previousClose: tdQuote.previousClose !== null ? roundTo(tdQuote.previousClose, inst.decimals) : null,
        open: tdQuote.open !== null ? roundTo(tdQuote.open, inst.decimals) : null,
        dayHigh: tdQuote.high !== null ? roundTo(tdQuote.high, inst.decimals) : null,
        dayLow: tdQuote.low !== null ? roundTo(tdQuote.low, inst.decimals) : null,
        change: tdQuote.change !== null ? roundTo(tdQuote.change, inst.decimals) : null,
        changePercent: tdQuote.percentChange !== null ? Number(tdQuote.percentChange.toFixed(2)) : null,
        volume: tdQuote.volume !== null ? Math.round(tdQuote.volume) : null,
        updatedAt: tdQuote.updatedAt,
        feedStatus: tdQuote.status === 'DELAYED' ? 'delayed' : 'live',
        delayMinutes: 0,
        provider: 'Twelve Data',
        instrumentType: 'spot',
        upstreamSymbol: inst.twelveDataSymbol,
        spotReference: spotRef,
      };
      quoteCache.set(inst.symbol, { value: quote, expiresAt: Date.now() + 15_000 });
      return quote;
    }
  }

  const encodedSymbol = encodeURIComponent(inst.yahooSymbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?interval=1d&range=5d&includePrePost=false`;

  try {
    const [response, spotRef] = await Promise.all([fetchWithTimeout(url, 5500), spotPromise]);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as YahooChartPayload;
    const result = data.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') {
      throw new Error('Market price unavailable');
    }

    const yahooInfo = resolveYahooInstrumentMeta(inst, meta);
    const q = result?.indicators?.quote?.[0];
    const closes = (q?.close ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const opens = (q?.open ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const highs = (q?.high ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const lows = (q?.low ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );

    const yahooPrice = roundTo(meta.regularMarketPrice, inst.decimals);
    const yahooPrevClose =
      closes.length >= 2
        ? roundTo(closes[closes.length - 2], inst.decimals)
        : typeof meta.chartPreviousClose === 'number'
          ? roundTo(meta.chartPreviousClose, inst.decimals)
          : yahooPrice;

    const yahooChange = roundTo(yahooPrice - yahooPrevClose, inst.decimals);
    const yahooChangePct =
      yahooPrevClose > 0 ? Number(((yahooChange / yahooPrevClose) * 100).toFixed(2)) : 0;

    // For Spot instruments (XAUUSD, XAGUSD, FX majors), serve genuine Live Spot BBO price & Bid/Ask
    // without mixing Futures open/prevClose into Spot dollar change calculations.
    if (spotRef) {
      const isSameSpot = yahooInfo.instrumentType === 'spot';
      const spotChange = isSameSpot ? roundTo(spotRef.mid - yahooPrevClose, inst.decimals) : null;
      const spotChangePct =
        isSameSpot && yahooPrevClose > 0 && spotChange !== null
          ? Number(((spotChange / yahooPrevClose) * 100).toFixed(2))
          : null;

      const spotQuote: MarketQuote = {
        symbol: inst.symbol,
        name: inst.name,
        shortName: inst.shortName,
        category: inst.category,
        exchange: inst.exchange,
        quoteCurrency: inst.quoteCurrency,
        decimals: inst.decimals,
        price: spotRef.mid,
        bid: spotRef.bid,
        ask: spotRef.ask,
        spread: spotRef.spread,
        previousClose: isSameSpot ? yahooPrevClose : null,
        open: isSameSpot && opens.length > 0 ? roundTo(opens[opens.length - 1], inst.decimals) : null,
        dayHigh: isSameSpot
          ? typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
            ? roundTo(meta.regularMarketDayHigh, inst.decimals)
            : highs.length > 0
              ? roundTo(highs[highs.length - 1], inst.decimals)
              : spotRef.ask
          : null,
        dayLow: isSameSpot
          ? typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
            ? roundTo(meta.regularMarketDayLow, inst.decimals)
            : lows.length > 0
              ? roundTo(lows[lows.length - 1], inst.decimals)
              : spotRef.bid
          : null,
        change: spotChange,
        changePercent: spotChangePct,
        volume: null,
        updatedAt: spotRef.updatedAt,
        feedStatus: 'live',
        delayMinutes: 0,
        provider: spotRef.provider,
        instrumentType: 'spot',
        upstreamSymbol: inst.twelveDataSymbol,
        spotReference: spotRef,
      };
      quoteCache.set(inst.symbol, { value: spotQuote, expiresAt: Date.now() + 5_000 });
      return spotQuote;
    }

    const quote: MarketQuote = {
      symbol: inst.symbol,
      name: inst.name,
      shortName: inst.shortName,
      category: inst.category,
      exchange: yahooInfo.instrumentType === 'futures' ? `${meta.fullExchangeName || 'COMEX'} Futures` : inst.exchange,
      quoteCurrency: inst.quoteCurrency,
      decimals: inst.decimals,
      price: yahooPrice,
      previousClose: yahooPrevClose,
      open: opens.length > 0 ? roundTo(opens[opens.length - 1], inst.decimals) : yahooPrevClose,
      dayHigh:
        typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
          ? roundTo(meta.regularMarketDayHigh, inst.decimals)
          : highs.length > 0
            ? roundTo(highs[highs.length - 1], inst.decimals)
            : yahooPrice,
      dayLow:
        typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
          ? roundTo(meta.regularMarketDayLow, inst.decimals)
          : lows.length > 0
            ? roundTo(lows[lows.length - 1], inst.decimals)
            : yahooPrice,
      change: yahooChange,
      changePercent: yahooChangePct,
      volume:
        typeof meta.regularMarketVolume === 'number' && Number.isFinite(meta.regularMarketVolume)
          ? Math.round(meta.regularMarketVolume)
          : null,
      updatedAt: yahooInfo.exchangeUtcIso,
      feedStatus: yahooInfo.feedStatus,
      delayMinutes: yahooInfo.delayMinutes,
      provider: yahooInfo.providerName,
      instrumentType: yahooInfo.instrumentType,
      upstreamSymbol: yahooInfo.upstreamSymbol,
      spotReference: null,
    };

    quoteCache.set(inst.symbol, { value: quote, expiresAt: Date.now() + 12_000 });
    return quote;
  } catch (err: unknown) {
    const spotRef = await spotPromise.catch(() => null);
    if (spotRef) {
      const spotOnly: MarketQuote = {
        symbol: inst.symbol,
        name: inst.name,
        shortName: inst.shortName,
        category: inst.category,
        exchange: inst.exchange,
        quoteCurrency: inst.quoteCurrency,
        decimals: inst.decimals,
        price: spotRef.mid,
        bid: spotRef.bid,
        ask: spotRef.ask,
        spread: spotRef.spread,
        previousClose: null,
        open: null,
        dayHigh: null,
        dayLow: null,
        change: null,
        changePercent: null,
        volume: null,
        updatedAt: spotRef.updatedAt,
        feedStatus: 'live',
        delayMinutes: 0,
        provider: spotRef.provider,
        instrumentType: 'spot',
        upstreamSymbol: inst.twelveDataSymbol,
        spotReference: spotRef,
      };
      quoteCache.set(inst.symbol, { value: spotOnly, expiresAt: Date.now() + 5_000 });
      return spotOnly;
    }
    if (cached && cached.value.price !== null) {
      return { ...cached.value, feedStatus: 'delayed' };
    }
    const reason = err instanceof Error ? err.message : 'Provider unreachable';
    const disconnected = makeDisconnectedQuote(inst, reason);
    quoteCache.set(inst.symbol, { value: disconnected, expiresAt: Date.now() + 6_000 });
    return disconnected;
  }
}

function evaluateAlertsAgainstQuotes(quotes: MarketQuote[]): void {
  const quoteBySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  const nowIso = new Date().toISOString();

  for (const alert of priceAlerts.values()) {
    if (alert.status !== 'active') continue;
    const q = quoteBySymbol.get(alert.symbol);
    if (!q || q.price === null) continue;
    const hit =
      (alert.condition === 'above' && q.price >= alert.targetPrice) ||
      (alert.condition === 'below' && q.price <= alert.targetPrice);
    if (hit) {
      alert.status = 'triggered';
      alert.triggeredAt = nowIso;
      alert.triggeredPrice = q.price;
    }
  }
}

// --- Safe XML / RSS News Parser ---
function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function classifyNews(title: string, summary: string): {
  category: AssetCategory | 'macro';
  symbols: string[];
} {
  const haystack = `${title} ${summary}`.toLowerCase();
  const symbols: string[] = [];

  if (/\b(gold|bullion|xau|silver|platinum|comex|precious metal)\b/.test(haystack)) {
    symbols.push('XAUUSD');
    if (haystack.includes('silver')) symbols.push('XAGUSD');
    return { category: 'metals', symbols };
  }
  if (/\b(oil|crude|brent|wti|opec|natural gas|copper|energy)\b/.test(haystack)) {
    symbols.push('USOIL', 'UKOIL');
    return { category: 'commodities', symbols };
  }
  if (/\b(bitcoin|btc|ethereum|eth|crypto|solana|xrp|blockchain)\b/.test(haystack)) {
    if (haystack.includes('bitcoin') || haystack.includes('btc')) symbols.push('BTCUSD');
    if (haystack.includes('ethereum') || haystack.includes('eth')) symbols.push('ETHUSD');
    if (symbols.length === 0) symbols.push('BTCUSD');
    return { category: 'crypto', symbols };
  }
  if (/\b(dollar|eur|euro|pound|sterling|yen|boj|ecb|fed|forex|fx|currency|treasury)\b/.test(haystack)) {
    symbols.push('EURUSD', 'USDJPY', 'XAUUSD');
    return { category: 'forex', symbols };
  }
  if (/\b(s&p|nasdaq|dow|stocks|equities|wall street|dax|ftse|index|indices)\b/.test(haystack)) {
    symbols.push('US500', 'NAS100');
    return { category: 'indices', symbols };
  }
  return { category: 'macro', symbols: ['XAUUSD', 'US500'] };
}

function parseRssFeed(xml: string, defaultCategory: AssetCategory | 'macro'): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const descRaw = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '';
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '';
    const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? 'Yahoo Finance';

    const title = decodeXmlEntities(titleRaw);
    const url = decodeXmlEntities(linkRaw);
    const summary = decodeXmlEntities(descRaw) || title;
    const source = decodeXmlEntities(sourceRaw) || 'Yahoo Finance';

    if (!title || !isSafeHttpUrl(url)) continue;

    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const classified = classifyNews(title, summary);
    const id = crypto
      .createHash('sha1')
      .update(`${title}|${url}`)
      .digest('hex')
      .slice(0, 12);

    items.push({
      id,
      title,
      summary: summary.length > 240 ? `${summary.slice(0, 237)}...` : summary,
      source,
      url,
      publishedAt,
      category: classified.category === 'macro' ? defaultCategory : classified.category,
      relatedSymbols: classified.symbols,
      feedStatus: 'live',
    });
  }
  return items;
}

async function fetchLiveNews(): Promise<{ articles: NewsArticle[]; feedStatus: FeedStatus }> {
  if (newsCache && newsCache.expiresAt > Date.now()) {
    return { articles: newsCache.value, feedStatus: 'live' };
  }

  const feeds: Array<{ url: string; defaultCat: AssetCategory | 'macro' }> = [
    {
      url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC=F,SI=F,PL=F&region=US&lang=en-US',
      defaultCat: 'metals',
    },
    {
      url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=CL=F,BZ=F,NG=F,HG=F&region=US&lang=en-US',
      defaultCat: 'commodities',
    },
    {
      url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=EURUSD=X,GBPUSD=X,USDJPY=X&region=US&lang=en-US',
      defaultCat: 'forex',
    },
    {
      url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=BTC-USD,ETH-USD,SOL-USD&region=US&lang=en-US',
      defaultCat: 'crypto',
    },
    {
      url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,%5ENDX,%5EDJI&region=US&lang=en-US',
      defaultCat: 'indices',
    },
  ];

  const settled = await Promise.allSettled(
    feeds.map(async (f) => {
      const res = await fetchWithTimeout(f.url, 5500);
      if (!res.ok) return [];
      const xml = await res.text();
      return parseRssFeed(xml, f.defaultCat);
    }),
  );

  const deduped = new Map<string, NewsArticle>();
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      for (const article of outcome.value) {
        if (!deduped.has(article.id)) {
          deduped.set(article.id, article);
        }
      }
    }
  }

  const articles = Array.from(deduped.values())
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 40);

  if (articles.length > 0) {
    newsCache = { value: articles, expiresAt: Date.now() + 180_000 };
    return { articles, feedStatus: 'live' };
  }

  return { articles: [], feedStatus: 'disconnected' };
}

// --- Structured Global Economic Calendar (Explicitly labeled Scheduled Calendar Reference) ---
function buildEconomicCalendar(): EconomicEvent[] {
  const now = new Date();
  const baseUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const at = (dayOffset: number, hourUtc: number, minuteUtc = 0): string =>
    new Date(baseUtcDay + dayOffset * 86_400_000 + hourUtc * 3_600_000 + minuteUtc * 60_000).toISOString();

  const events: EconomicEvent[] = [
    {
      id: 'cal-us-cpi',
      timestamp: at(0, 13, 30),
      currency: 'USD',
      country: 'United States',
      title: 'Consumer Price Index (CPI) YoY',
      impact: 'high',
      actual: null,
      forecast: '2.7%',
      previous: '2.6%',
      category: 'Inflation',
      relevance: 'Primary catalyst for XAUUSD, US Treasury yields, and USD majors.',
      affectedInstruments: ['XAUUSD', 'EURUSD', 'USDJPY', 'US500'],
      details:
        'Measures the year-over-year change in the price of goods and services purchased by US urban consumers. Higher-than-expected prints generally lift US yields and weigh on Gold (XAUUSD) in the near term, whereas softer inflation accelerates rate-cut expectations.',
    },
    {
      id: 'cal-us-core-cpi',
      timestamp: at(0, 13, 30),
      currency: 'USD',
      country: 'United States',
      title: 'Core CPI MoM (Ex Food & Energy)',
      impact: 'high',
      actual: null,
      forecast: '0.3%',
      previous: '0.3%',
      category: 'Inflation',
      relevance: 'Closely watched by the Federal Reserve for persistent services inflation.',
      affectedInstruments: ['XAUUSD', 'GBPUSD', 'NAS100'],
      details:
        'Strips out volatile food and energy components to isolate underlying price pressures. Institutional desks monitor the 0.1% surprise band for immediate repricing in Fed Funds futures.',
    },
    {
      id: 'cal-eia-crude',
      timestamp: at(0, 15, 30),
      currency: 'USD',
      country: 'United States',
      title: 'EIA Weekly Crude Oil Inventories',
      impact: 'medium',
      actual: null,
      forecast: '-1.10M',
      previous: '-5.07M',
      category: 'Energy & Metals',
      relevance: 'Direct intraday volatility driver for WTI Crude, Brent Crude, and USDCAD.',
      affectedInstruments: ['USOIL', 'UKOIL', 'USDCAD'],
      details:
        'Weekly change in commercial crude oil stockpiles held by US firms published by the Energy Information Administration. Larger draws signal tighter physical supply and tend to support WTI and Brent.',
    },
    {
      id: 'cal-ecb-rate',
      timestamp: at(1, 13, 15),
      currency: 'EUR',
      country: 'Eurozone',
      title: 'ECB Main Refinancing Rate Decision',
      impact: 'high',
      actual: null,
      forecast: '3.15%',
      previous: '3.40%',
      category: 'Monetary Policy',
      relevance: 'Major driver for EURUSD, GER40 (DAX), and European sovereign yields.',
      affectedInstruments: ['EURUSD', 'GER40', 'XAUUSD'],
      details:
        'Interest rate decision by the European Central Bank Governing Council accompanied by updated staff inflation and GDP projections plus President press conference.',
    },
    {
      id: 'cal-us-ppi',
      timestamp: at(1, 13, 30),
      currency: 'USD',
      country: 'United States',
      title: 'Producer Price Index (PPI) MoM',
      impact: 'high',
      actual: null,
      forecast: '0.2%',
      previous: '0.2%',
      category: 'Inflation',
      relevance: 'Leading wholesale inflation gauge feeding directly into Core PCE.',
      affectedInstruments: ['XAUUSD', 'EURUSD', 'US500'],
      details:
        'Tracks average selling price changes received by domestic producers. Key components (healthcare, portfolio management, airfares) feed directly into the Federal Reserve’s preferred PCE index.',
    },
    {
      id: 'cal-us-claims',
      timestamp: at(1, 13, 30),
      currency: 'USD',
      country: 'United States',
      title: 'Initial Jobless Claims',
      impact: 'medium',
      actual: null,
      forecast: '220K',
      previous: '224K',
      category: 'Employment',
      relevance: 'High-frequency gauge of US labor market cooling and yield direction.',
      affectedInstruments: ['XAUUSD', 'USDJPY', 'US30'],
      details:
        'Weekly count of individuals filing for unemployment insurance for the first time. Sustained readings above 240K typically pressure the Dollar and bolster safe-haven Gold bids.',
    },
    {
      id: 'cal-uk-gdp',
      timestamp: at(2, 7, 0),
      currency: 'GBP',
      country: 'United Kingdom',
      title: 'UK Monthly GDP MoM',
      impact: 'medium',
      actual: null,
      forecast: '0.1%',
      previous: '-0.1%',
      category: 'Growth',
      relevance: 'Influences Bank of England rate path, GBPUSD, and UK100.',
      affectedInstruments: ['GBPUSD', 'UK100'],
      details:
        'Office for National Statistics monthly estimate of UK economic output across services, manufacturing, and construction.',
    },
    {
      id: 'cal-jp-tankan',
      timestamp: at(2, 23, 50),
      currency: 'JPY',
      country: 'Japan',
      title: 'BoJ Tankan Large Manufacturers Index',
      impact: 'medium',
      actual: null,
      forecast: '13',
      previous: '13',
      category: 'Growth',
      relevance: 'Key corporate sentiment gauge ahead of Bank of Japan policy meetings.',
      affectedInstruments: ['USDJPY', 'XAUUSD'],
      details:
        'Quarterly Bank of Japan survey measuring business conditions among major Japanese manufacturers. Stronger capital expenditure plans support tighter BoJ policy expectations.',
    },
    {
      id: 'cal-cn-ind',
      timestamp: at(3, 2, 0),
      currency: 'CNY',
      country: 'China',
      title: 'China Industrial Production YoY',
      impact: 'medium',
      actual: null,
      forecast: '5.4%',
      previous: '5.3%',
      category: 'Growth',
      relevance: 'Impacts industrial commodities demand including Copper, Silver, Oil, and AUDUSD.',
      affectedInstruments: ['COPPER', 'XAGUSD', 'USOIL', 'AUDUSD'],
      details:
        'Measures output change across Chinese mines, factories, and utilities. Accelerating industrial activity boosts demand outlook for base metals and energy benchmarks.',
    },
    {
      id: 'cal-fomc-rate',
      timestamp: at(4, 19, 0),
      currency: 'USD',
      country: 'United States',
      title: 'FOMC Federal Funds Rate Decision & Statement',
      impact: 'high',
      actual: null,
      forecast: '4.50%',
      previous: '4.75%',
      category: 'Monetary Policy',
      relevance: 'Highest-impact macro event for Gold (XAUUSD), FX majors, US500, and BTCUSD.',
      affectedInstruments: ['XAUUSD', 'EURUSD', 'USDJPY', 'US500', 'BTCUSD'],
      details:
        'Federal Open Market Committee benchmark policy rate announcement alongside the Summary of Economic Projections (dot plot) and Chair press conference at 19:30 UTC.',
    },
    {
      id: 'cal-boe-rate',
      timestamp: at(5, 12, 0),
      currency: 'GBP',
      country: 'United Kingdom',
      title: 'Bank of England Official Bank Rate',
      impact: 'high',
      actual: null,
      forecast: '4.75%',
      previous: '4.75%',
      category: 'Monetary Policy',
      relevance: 'Sets UK monetary policy stance; primary catalyst for GBPUSD and UK100.',
      affectedInstruments: ['GBPUSD', 'UK100', 'EURUSD'],
      details:
        'Monetary Policy Committee rate vote split and accompanying minutes detailing UK inflation persistence and wage growth outlook.',
    },
    {
      id: 'cal-us-pce',
      timestamp: at(6, 13, 30),
      currency: 'USD',
      country: 'United States',
      title: 'Core PCE Price Index YoY',
      impact: 'high',
      actual: null,
      forecast: '2.8%',
      previous: '2.8%',
      category: 'Inflation',
      relevance: 'The Federal Reserve’s preferred inflation gauge driving Gold and USD trends.',
      affectedInstruments: ['XAUUSD', 'EURUSD', 'NAS100', 'BTCUSD'],
      details:
        'Personal Consumption Expenditures price index excluding food and energy. Widely treated as the definitive benchmark for Federal Reserve inflation targeting.',
    },
    {
      id: 'cal-eu-pmi',
      timestamp: at(6, 9, 0),
      currency: 'EUR',
      country: 'Eurozone',
      title: 'HCOB Flash Manufacturing PMI',
      impact: 'low',
      actual: null,
      forecast: '45.3',
      previous: '45.2',
      category: 'Growth',
      relevance: 'Early cyclical snapshot for Eurozone industrial expansion/contraction.',
      affectedInstruments: ['EURUSD', 'GER40'],
      details:
        'Purchasing Managers’ Index survey where readings above 50.0 indicate expansion and below 50.0 signal manufacturing contraction.',
    },
    {
      id: 'cal-us-mich',
      timestamp: at(6, 15, 0),
      currency: 'USD',
      country: 'United States',
      title: 'University of Michigan Consumer Sentiment',
      impact: 'low',
      actual: null,
      forecast: '74.0',
      previous: '71.8',
      category: 'Growth',
      relevance: 'Tracks household confidence and 1-year / 5-year inflation expectations.',
      affectedInstruments: ['US500', 'XAUUSD'],
      details:
        'Monthly survey of US consumer attitudes toward personal finances, business conditions, and forward inflation expectations.',
    },
  ];

  return events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

// --- Express App Bootstrap ---
async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '16kb' }));
  app.use('/api', apiRateLimiter);

  // Start real upstream WebSocket connections (Binance Spot WS + Twelve Data WS if key configured)
  liveMarketHub.start();

  // 0. Provider Health & WebSocket / Twelve Data Configuration Status (never leaks secret values)
  app.get('/api/provider/status', (_req: Request, res: Response) => {
    const wsStatus = liveMarketHub.getStatus();
    res.json({
      twelveDataConfigured: isTwelveDataConfigured(),
      twelveDataDiagnostics: getTwelveDataDiagnostics(),
      binanceWsConnected: wsStatus.binanceWsConnected,
      twelveDataWsConnected: wsStatus.twelveDataWsConnected,
      spotBboPollerActive: wsStatus.spotBboPollerActive,
      streamingSymbols: wsStatus.activeSymbols,
      supportedPrimarySymbols: ['XAU/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY', 'BTC/USD'],
      endpoints: [
        '/api/market/price?symbol=XAU/USD',
        '/api/market/quote?symbol=XAU/USD',
        '/api/market/history?symbol=XAU/USD&interval=1min',
        '/api/market/verify?symbol=XAUUSD&timeframe=1m',
        '/api/stream/live?symbol=XAUUSD',
        '/api/live/tick/XAUUSD',
      ],
      checkedAt: new Date().toISOString(),
    });
  });

  // Helper: fetch a genuine latest live tick for any symbol without fabricating prices
  async function resolveLiveTick(inst: InstrumentDefinition): Promise<LiveTickEvent | null> {
    const wsTick = liveMarketHub.getLatestTick(inst.symbol);
    if (wsTick && Date.now() - Date.parse(wsTick.updatedAt) < 15_000) {
      return {
        ...wsTick,
        price: roundTo(wsTick.price, inst.decimals),
      };
    }

    if (inst.binanceSymbol) {
      try {
        const res = await fetchWithTimeout(
          `https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(inst.binanceSymbol)}`,
          3000,
        );
        if (res.ok) {
          const body = (await res.json()) as { price?: string };
          const price = Number(body.price);
          if (Number.isFinite(price) && price > 0) {
            const tick: LiveTickEvent = {
              symbol: inst.symbol,
              price: roundTo(price, inst.decimals),
              updatedAt: new Date().toISOString(),
              provider: 'Binance Spot',
              feedStatus: 'live',
              instrumentType: 'spot',
              source: 'rest',
            };
            liveMarketHub.publishTick(tick);
            return tick;
          }
        }
      } catch {
        // fall through
      }
    }

    if (isTwelveDataConfigured()) {
      const tdPrice = await getTwelveDataPrice(inst);
      if (tdPrice.status === 'LIVE' && tdPrice.price !== null) {
        const tick: LiveTickEvent = {
          symbol: inst.symbol,
          price: roundTo(tdPrice.price, inst.decimals),
          updatedAt: tdPrice.updatedAt,
          provider: 'Twelve Data',
          feedStatus: 'live',
          instrumentType: 'spot',
          source: 'rest',
        };
        liveMarketHub.publishTick(tick);
        return tick;
      }
    }

    // Genuine live institutional Spot BBO (Bid / Ask / Mid + exact UTC timestamp) for Spot FX & Metals
    if (supportsSpotBbo(inst.symbol)) {
      const spot = await fetchSpotBboQuote(inst.symbol, inst.decimals);
      if (spot) {
        const tick: LiveTickEvent = {
          symbol: inst.symbol,
          price: spot.mid,
          bid: spot.bid,
          ask: spot.ask,
          spread: spot.spread,
          updatedAt: spot.updatedAt,
          provider: spot.provider,
          feedStatus: 'live',
          instrumentType: 'spot',
          source: 'rest',
        };
        liveMarketHub.publishTick(tick);
        return tick;
      }
    }

    // Fallback to genuine Yahoo Finance market price
    const quote = await getQuoteForInstrument(inst);
    if (quote.price !== null && quote.feedStatus !== 'disconnected') {
      return {
        symbol: inst.symbol,
        price: quote.price,
        bid: quote.bid ?? null,
        ask: quote.ask ?? null,
        spread: quote.spread ?? null,
        updatedAt: quote.updatedAt,
        provider: quote.provider,
        feedStatus: quote.feedStatus,
        instrumentType: quote.instrumentType,
        source: 'rest',
      };
    }

    return null;
  }

  // 0d. Live Single Tick Endpoint: GET /api/live/tick/:symbol
  app.get('/api/live/tick/:symbol', async (req: Request, res: Response) => {
    const inst = resolveInstrument(String(req.params.symbol || ''));
    if (!inst) {
      res.status(400).json({ error: 'Unsupported symbol.' });
      return;
    }
    const tick = await resolveLiveTick(inst);
    if (!tick) {
      res.status(503).json({
        symbol: inst.symbol,
        price: null,
        updatedAt: new Date().toISOString(),
        provider: 'Disconnected',
        feedStatus: 'disconnected',
        error: 'Live market feed currently unavailable.',
      });
      return;
    }
    res.json(tick);
  });

  // 0e. Real-Time SSE Stream backed by Binance WS, Twelve Data WS, and Institutional Spot BBO
  app.get('/api/stream/live', (req: Request, res: Response) => {
    const rawSym = typeof req.query.symbol === 'string' ? req.query.symbol : 'XAUUSD';
    const inst = resolveInstrument(rawSym);
    if (!inst) {
      res.status(400).json({ error: 'Unsupported symbol.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let closed = false;
    const sendEvent = (eventName: string, data: unknown) => {
      if (closed) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Push immediate cached WebSocket/Spot tick or fetch genuine initial tick
    resolveLiveTick(inst)
      .then((tick) => {
        if (tick) {
          sendEvent('tick', tick);
        } else {
          sendEvent('status', { status: 'disconnected', updatedAt: new Date().toISOString() });
        }
      })
      .catch(() => {
        sendEvent('status', { status: 'disconnected', updatedAt: new Date().toISOString() });
      });

    // Subscribe to real-time WebSocket / Spot BBO ticks
    const unsubscribe = liveMarketHub.subscribe(inst.symbol, (tick) => {
      sendEvent('tick', {
        ...tick,
        price: roundTo(tick.price, inst.decimals),
      });
    });

    // For non-WebSocket symbols (or when WS is reconnecting), poll genuine upstream cleanly
    const pollIntervalMs = inst.binanceSymbol
      ? 5000
      : supportsSpotBbo(inst.symbol)
        ? 4000
        : isTwelveDataConfigured()
          ? 15000
          : 5000;
    const pollTimer = setInterval(() => {
      const wsLatest = liveMarketHub.getLatestTick(inst.symbol);
      if (wsLatest && Date.now() - Date.parse(wsLatest.updatedAt) < 3500) {
        return; // Live hub already delivering ticks
      }
      resolveLiveTick(inst)
        .then((tick) => {
          if (tick) sendEvent('tick', tick);
          else sendEvent('status', { status: 'stale', updatedAt: new Date().toISOString() });
        })
        .catch(() => {
          sendEvent('status', { status: 'stale', updatedAt: new Date().toISOString() });
        });
    }, pollIntervalMs);

    const heartbeat = setInterval(() => {
      if (!closed) res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      closed = true;
      unsubscribe();
      clearInterval(pollTimer);
      clearInterval(heartbeat);
    });
  });

  // 0a. Twelve Data Direct Price Endpoint: GET /api/market/price?symbol=XAU/USD
  app.get('/api/market/price', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'XAU/USD';
    const inst = resolveInstrument(rawSymbol);
    if (!inst) {
      res.status(400).json({
        status: 'ERROR',
        error: 'Unsupported symbol. Allowed examples: XAU/USD, EUR/USD, GBP/USD, USD/JPY, BTC/USD.',
      });
      return;
    }
    const result = await getTwelveDataPrice(inst);
    res.status(result.status === 'ERROR' ? 502 : 200).json(result);
  });

  // 0b. Twelve Data Direct Quote Endpoint: GET /api/market/quote?symbol=XAU/USD
  app.get('/api/market/quote', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'XAU/USD';
    const inst = resolveInstrument(rawSymbol);
    if (!inst) {
      res.status(400).json({
        status: 'ERROR',
        error: 'Unsupported symbol. Allowed examples: XAU/USD, EUR/USD, GBP/USD, USD/JPY, BTC/USD.',
      });
      return;
    }
    const result = await getTwelveDataQuote(inst);
    res.status(result.status === 'ERROR' ? 502 : 200).json(result);
  });

  // 0c. Twelve Data Direct Historical Candles Endpoint: GET /api/market/history?symbol=XAU/USD&interval=5min
  app.get('/api/market/history', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'XAU/USD';
    const inst = resolveInstrument(rawSymbol);
    if (!inst) {
      res.status(400).json({
        status: 'ERROR',
        error: 'Unsupported symbol. Allowed examples: XAU/USD, EUR/USD, GBP/USD, USD/JPY, BTC/USD.',
      });
      return;
    }

    const rawInterval = typeof req.query.interval === 'string' ? req.query.interval : '5min';
    const interval = resolveTwelveDataInterval(rawInterval);
    if (!interval) {
      res.status(400).json({
        status: 'ERROR',
        error: 'Unsupported interval. Allowed: 1min, 5min, 15min, 30min, 1h, 4h, 1day, 1week, 1month.',
      });
      return;
    }

    const rawSize = typeof req.query.outputsize === 'string' ? Number(req.query.outputsize) : 120;
    const outputsize = Number.isFinite(rawSize) ? rawSize : 120;
    const result = await getTwelveDataHistory(inst, interval, outputsize);
    res.status(result.status === 'ERROR' ? 502 : 200).json(result);
  });

  // 0f. Multi-Feed Live Data Verification Audit Endpoint: GET /api/market/verify?symbol=XAUUSD&timeframe=1m
  app.get('/api/market/verify', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'XAUUSD';
    const inst = resolveInstrument(rawSymbol);
    if (!inst) {
      res.status(400).json({ error: 'Unsupported symbol.' });
      return;
    }
    const rawTf = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : '1m';
    const timeframe: Timeframe = VALID_TIMEFRAMES.has(rawTf as Timeframe)
      ? (rawTf as Timeframe)
      : '1m';
    const tdInterval = resolveTwelveDataInterval(timeframe) ?? '1min';

    const [tdPrice, tdQuote, tdHistory, spotBbo, fallbackCandles] = await Promise.all([
      getTwelveDataPrice(inst),
      getTwelveDataQuote(inst),
      getTwelveDataHistory(inst, tdInterval, 5),
      supportsSpotBbo(inst.symbol) ? fetchSpotBboQuote(inst.symbol, inst.decimals) : Promise.resolve(null),
      fetchRealCandles(inst, timeframe),
    ]);

    const activeUsesTwelveData = tdHistory.status === 'LIVE' && tdHistory.candles.length > 0;
    const chartCandles = activeUsesTwelveData ? tdHistory.candles : fallbackCandles.candles;
    const lastChartBar = chartCandles[chartCandles.length - 1] ?? null;
    const chartPrice = activeUsesTwelveData
      ? tdQuote.price ?? lastChartBar?.close ?? null
      : fallbackCandles.quote?.price ?? lastChartBar?.close ?? null;
    const chartProvider = activeUsesTwelveData ? 'Twelve Data' : fallbackCandles.provider;
    const chartInstrumentType: InstrumentFeedType = activeUsesTwelveData
      ? 'spot'
      : fallbackCandles.instrumentType ?? 'unknown';
    const chartUpstreamSymbol = activeUsesTwelveData
      ? inst.twelveDataSymbol
      : fallbackCandles.upstreamSymbol ?? inst.yahooSymbol;
    const chartTimestamp = activeUsesTwelveData ? tdHistory.updatedAt : fallbackCandles.updatedAt;

    const discrepancy = evaluateFeedDiscrepancy({
      symbol: inst.symbol,
      decimals: inst.decimals,
      chartPrice,
      chartProvider,
      chartInstrumentType,
      chartUpstreamSymbol,
      chartTimestamp,
      spotReference: spotBbo,
      twelveDataStatus: tdHistory.status,
      twelveDataMessage: tdHistory.message,
    });

    res.json({
      analysisOnly: true,
      disclaimer: 'ANALYSIS ONLY — NO TRADING. Raw upstream feeds reported without artificial adjustment.',
      serverUtcNow: new Date().toISOString(),
      symbol: inst.symbol,
      timeframe,
      instrumentMapping: {
        romanfxSymbol: inst.symbol,
        twelveDataSymbol: inst.twelveDataSymbol,
        yahooFallbackSymbol: inst.yahooSymbol,
        binanceSymbol: inst.binanceSymbol ?? null,
      },
      twelveData: {
        configured: isTwelveDataConfigured(),
        priceStatus: tdPrice.status,
        price: tdPrice.price,
        quoteStatus: tdQuote.status,
        quoteClose: tdQuote.price,
        historyStatus: tdHistory.status,
        candleCount: tdHistory.candles.length,
        updatedAt: tdQuote.updatedAt,
        message: tdHistory.message ?? tdPrice.message ?? null,
      },
      spotBbo: spotBbo ?? null,
      historicalFeed: {
        activeSource: activeUsesTwelveData ? 'Twelve Data' : 'Fallback',
        provider: chartProvider,
        upstreamSymbol: chartUpstreamSymbol,
        instrumentType: chartInstrumentType,
        feedStatus: activeUsesTwelveData ? 'live' : fallbackCandles.feedStatus,
        delayMinutes: activeUsesTwelveData ? 0 : fallbackCandles.delayMinutes,
        lastPrice: chartPrice,
        updatedAt: chartTimestamp,
        totalCandles: chartCandles.length,
        recentCandlesUtc: chartCandles.slice(-5).map((c) => ({
          timeUtc: new Date(c.time * 1000).toISOString(),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
        })),
      },
      discrepancy,
    });
  });

  // 1. Live Markets Quotes Endpoint
  app.get('/api/markets', async (req: Request, res: Response) => {
    try {
      const categoryParam =
        typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'all';
      const targetInstruments =
        categoryParam !== 'all' && VALID_CATEGORIES.has(categoryParam as AssetCategory)
          ? INSTRUMENTS.filter((i) => i.category === categoryParam)
          : INSTRUMENTS;

      const quotes = await Promise.all(targetInstruments.map((inst) => getQuoteForInstrument(inst)));
      evaluateAlertsAgainstQuotes(quotes);

      const liveCount = quotes.filter((q) => q.feedStatus === 'live').length;
      const delayedCount = quotes.filter((q) => q.feedStatus === 'delayed').length;
      const overallStatus: FeedStatus =
        liveCount > 0 ? 'live' : delayedCount > 0 ? 'delayed' : 'unavailable';

      res.json({
        markets: quotes,
        feedStatus: overallStatus,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      res.status(502).json({
        markets: [],
        feedStatus: 'error',
        error: 'Unable to retrieve market quotes from upstream providers.',
      });
    }
  });

  // 2. Live Candlestick OHLCV Endpoint (1m to 1M — prefers Twelve Data when configured)
  app.get('/api/candles/:symbol', async (req: Request, res: Response) => {
    const rawSymbol = String(req.params.symbol || '').toUpperCase().trim();
    const inst = resolveInstrument(rawSymbol);
    if (!inst) {
      res.status(400).json({ error: 'Unsupported instrument symbol.' });
      return;
    }

    const rawTf = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : '1h';
    const timeframe: Timeframe = VALID_TIMEFRAMES.has(rawTf as Timeframe)
      ? (rawTf as Timeframe)
      : '1h';

    const cacheKey = `${inst.symbol}:${timeframe}`;
    const cached = candleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.value);
      return;
    }

    let twelveDataStatus: 'LIVE' | 'DELAYED' | 'UNAVAILABLE' | 'ERROR' | undefined;
    let twelveDataMessage: string | undefined;

    // Use Twelve Data first for non-crypto instruments when server API key is configured
    if (!inst.binanceSymbol && isTwelveDataConfigured()) {
      const tdInterval = resolveTwelveDataInterval(timeframe);
      if (tdInterval) {
        const [tdHist, tdQuote, spotRef] = await Promise.all([
          getTwelveDataHistory(inst, tdInterval, 280),
          getTwelveDataQuote(inst),
          supportsSpotBbo(inst.symbol)
            ? fetchSpotBboQuote(inst.symbol, inst.decimals)
            : Promise.resolve(null),
        ]);
        twelveDataStatus = tdHist.status;
        twelveDataMessage = tdHist.message ?? tdQuote.message;

        if (tdHist.status === 'LIVE' && tdHist.candles.length > 0) {
          const last = tdHist.candles[tdHist.candles.length - 1];
          const liveQuote: MarketQuote = {
            symbol: inst.symbol,
            name: inst.name,
            shortName: inst.shortName,
            category: inst.category,
            exchange: tdQuote.exchange || inst.exchange,
            quoteCurrency: inst.quoteCurrency,
            decimals: inst.decimals,
            price: tdQuote.price ?? last.close,
            bid: spotRef?.bid ?? null,
            ask: spotRef?.ask ?? null,
            spread: spotRef?.spread ?? null,
            previousClose: tdQuote.previousClose ?? last.open,
            open: tdQuote.open ?? last.open,
            dayHigh: tdQuote.high ?? last.high,
            dayLow: tdQuote.low ?? last.low,
            change: tdQuote.change,
            changePercent: tdQuote.percentChange,
            volume: tdQuote.volume ?? last.volume,
            updatedAt: tdQuote.updatedAt || tdHist.updatedAt,
            feedStatus: tdQuote.status === 'DELAYED' ? 'delayed' : 'live',
            delayMinutes: 0,
            provider: 'Twelve Data',
            instrumentType: 'spot',
            upstreamSymbol: inst.twelveDataSymbol,
            spotReference: spotRef,
          };
          const tdPayload: CandleResponse = {
            symbol: inst.symbol,
            timeframe,
            decimals: inst.decimals,
            candles: tdHist.candles,
            quote: liveQuote,
            updatedAt: liveQuote.updatedAt,
            feedStatus: liveQuote.feedStatus,
            delayMinutes: 0,
            provider: 'Twelve Data',
            instrumentType: 'spot',
            upstreamSymbol: inst.twelveDataSymbol,
            spotReference: spotRef,
            twelveDataStatus: 'LIVE',
          };
          quoteCache.set(inst.symbol, { value: liveQuote, expiresAt: Date.now() + 15_000 });
          evaluateAlertsAgainstQuotes([liveQuote]);
          candleCache.set(cacheKey, { value: tdPayload, expiresAt: Date.now() + 30_000 });
          res.json(tdPayload);
          return;
        }
      }
    }

    const payload = await fetchRealCandles(inst, timeframe);
    const enrichedPayload: CandleResponse = {
      ...payload,
      twelveDataStatus,
      twelveDataMessage,
    };

    // Only populate quoteCache from candles when candle feed matches Spot (never overwrite Spot BBO quote with Futures)
    if (
      enrichedPayload.quote &&
      enrichedPayload.quote.price !== null &&
      !(enrichedPayload.instrumentType === 'futures' && enrichedPayload.spotReference)
    ) {
      quoteCache.set(inst.symbol, { value: enrichedPayload.quote, expiresAt: Date.now() + 12_000 });
      evaluateAlertsAgainstQuotes([enrichedPayload.quote]);
    }

    const ttlMs =
      enrichedPayload.feedStatus === 'disconnected' ? 5_000 : timeframe === '1m' ? 10_000 : 25_000;
    candleCache.set(cacheKey, { value: enrichedPayload, expiresAt: Date.now() + ttlMs });
    res.json(enrichedPayload);
  });

  // 3. Live Financial News Endpoint
  app.get('/api/news', async (req: Request, res: Response) => {
    try {
      const category =
        typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'all';
      const { articles, feedStatus } = await fetchLiveNews();
      const filtered =
        category === 'all' ? articles : articles.filter((a) => a.category === category);
      res.json({
        articles: filtered,
        feedStatus,
        provider: feedStatus === 'live' ? 'Yahoo Finance RSS' : 'Disconnected',
        updatedAt: new Date().toISOString(),
      });
    } catch {
      res.status(502).json({
        articles: [],
        feedStatus: 'disconnected',
        provider: 'Disconnected',
        error: 'Unable to fetch financial news headlines right now.',
      });
    }
  });

  // 4. Economic Calendar Endpoint
  app.get('/api/calendar', (req: Request, res: Response) => {
    const impact = typeof req.query.impact === 'string' ? req.query.impact.toLowerCase() : 'all';
    const currency =
      typeof req.query.currency === 'string' ? req.query.currency.toUpperCase() : 'ALL';

    let events = buildEconomicCalendar();
    if (impact === 'high' || impact === 'medium' || impact === 'low') {
      events = events.filter((e) => e.impact === impact);
    }
    if (currency !== 'ALL' && /^[A-Z]{3}$/.test(currency)) {
      events = events.filter((e) => e.currency === currency);
    }

    res.json({
      events,
      feedStatus: 'sample' as FeedStatus,
      sourceLabel: 'Scheduled Macro Calendar (Sample Reference)',
      updatedAt: new Date().toISOString(),
    });
  });

  // 5. Watchlist Endpoints
  app.get('/api/watchlist', (_req: Request, res: Response) => {
    res.json({ symbols: watchlistSymbols });
  });

  app.put('/api/watchlist', (req: Request, res: Response) => {
    const body = req.body as { symbols?: unknown };
    if (!Array.isArray(body?.symbols)) {
      res.status(400).json({ error: 'Invalid watchlist payload.' });
      return;
    }
    const sanitized = Array.from(
      new Set(
        body.symbols
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.toUpperCase().trim())
          .filter((s) => INSTRUMENT_MAP.has(s)),
      ),
    ).slice(0, 25);

    watchlistSymbols = sanitized;
    res.json({ symbols: watchlistSymbols });
  });

  // 6. Price Alerts Endpoints (Create, Edit, Toggle Status, Delete)
  app.get('/api/alerts', (_req: Request, res: Response) => {
    const list = Array.from(priceAlerts.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    res.json({ alerts: list });
  });

  app.post('/api/alerts', (req: Request, res: Response) => {
    const body = req.body as {
      symbol?: unknown;
      condition?: unknown;
      targetPrice?: unknown;
      note?: unknown;
    };

    const symbol = typeof body?.symbol === 'string' ? body.symbol.toUpperCase().trim() : '';
    const inst = INSTRUMENT_MAP.get(symbol);
    if (!inst) {
      res.status(400).json({ error: 'Please select a valid market instrument.' });
      return;
    }

    const condition = body?.condition;
    if (condition !== 'above' && condition !== 'below') {
      res.status(400).json({ error: 'Condition must be "above" or "below".' });
      return;
    }

    const targetPrice = Number(body?.targetPrice);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 10_000_000) {
      res.status(400).json({ error: 'Target price must be a valid positive number.' });
      return;
    }

    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 140) : '';

    if (priceAlerts.size >= 50) {
      res.status(400).json({ error: 'Maximum of 50 alerts reached. Remove an alert first.' });
      return;
    }

    const alert: PriceAlert = {
      id: `alrt-${crypto.randomBytes(6).toString('hex')}`,
      symbol,
      condition: condition as AlertCondition,
      targetPrice: roundTo(targetPrice, inst.decimals),
      note,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const latestQuote = quoteCache.get(symbol)?.value;
    if (latestQuote && latestQuote.price !== null) {
      const hit =
        (alert.condition === 'above' && latestQuote.price >= alert.targetPrice) ||
        (alert.condition === 'below' && latestQuote.price <= alert.targetPrice);
      if (hit) {
        alert.status = 'triggered';
        alert.triggeredAt = new Date().toISOString();
        alert.triggeredPrice = latestQuote.price;
      }
    }

    priceAlerts.set(alert.id, alert);
    res.status(201).json({ alert });
  });

  app.put('/api/alerts/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = priceAlerts.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    const body = req.body as {
      symbol?: unknown;
      condition?: unknown;
      targetPrice?: unknown;
      note?: unknown;
    };

    const symbol =
      typeof body?.symbol === 'string' ? body.symbol.toUpperCase().trim() : existing.symbol;
    const inst = INSTRUMENT_MAP.get(symbol);
    if (!inst) {
      res.status(400).json({ error: 'Please select a valid market instrument.' });
      return;
    }
    const condition = body?.condition ?? existing.condition;
    if (condition !== 'above' && condition !== 'below') {
      res.status(400).json({ error: 'Condition must be "above" or "below".' });
      return;
    }
    const targetPrice = Number(body?.targetPrice);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 10_000_000) {
      res.status(400).json({ error: 'Target price must be a valid positive number.' });
      return;
    }
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 140) : existing.note;

    const updated: PriceAlert = {
      ...existing,
      symbol,
      condition: condition as AlertCondition,
      targetPrice: roundTo(targetPrice, inst.decimals),
      note,
      status: 'active',
    };
    delete updated.triggeredAt;
    delete updated.triggeredPrice;

    priceAlerts.set(id, updated);
    res.json({ alert: updated });
  });

  app.patch('/api/alerts/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = priceAlerts.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    const status = (req.body as { status?: unknown })?.status;
    if (status !== 'active' && status !== 'paused') {
      res.status(400).json({ error: 'Status must be "active" or "paused".' });
      return;
    }
    existing.status = status;
    if (status === 'active') {
      delete existing.triggeredAt;
      delete existing.triggeredPrice;
    }
    priceAlerts.set(id, existing);
    res.json({ alert: existing });
  });

  app.delete('/api/alerts/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!priceAlerts.has(id)) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    priceAlerts.delete(id);
    res.json({ deleted: id });
  });

  // 7. User Preferences Endpoint
  app.get('/api/preferences', (_req: Request, res: Response) => {
    res.json({ preferences: userPreferences });
  });

  app.put('/api/preferences', (req: Request, res: Response) => {
    const body = req.body as Partial<UserPreferences>;
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim().length > 0
        ? body.displayName.trim().slice(0, 60)
        : userPreferences.displayName;
    const email =
      typeof body.email === 'string' && body.email.trim().length > 0
        ? body.email.trim().slice(0, 100)
        : userPreferences.email;
    const accountCurrency =
      body.accountCurrency === 'USD' ||
      body.accountCurrency === 'EUR' ||
      body.accountCurrency === 'GBP'
        ? body.accountCurrency
        : userPreferences.accountCurrency;
    const defaultTimeframe =
      typeof body.defaultTimeframe === 'string' &&
      VALID_TIMEFRAMES.has(body.defaultTimeframe as Timeframe)
        ? (body.defaultTimeframe as Timeframe)
        : userPreferences.defaultTimeframe;
    const defaultChartType =
      body.defaultChartType === 'candles' ||
      body.defaultChartType === 'hollow' ||
      body.defaultChartType === 'bars' ||
      body.defaultChartType === 'line' ||
      body.defaultChartType === 'area'
        ? body.defaultChartType
        : userPreferences.defaultChartType;
    const defaultRiskPercent =
      typeof body.defaultRiskPercent === 'number' &&
      Number.isFinite(body.defaultRiskPercent) &&
      body.defaultRiskPercent >= 0.1 &&
      body.defaultRiskPercent <= 10
        ? Number(body.defaultRiskPercent.toFixed(2))
        : userPreferences.defaultRiskPercent;
    const timezone =
      body.timezone === 'UTC' || body.timezone === 'Local'
        ? body.timezone
        : userPreferences.timezone;
    const refreshIntervalSec =
      body.refreshIntervalSec === 15 ||
      body.refreshIntervalSec === 30 ||
      body.refreshIntervalSec === 60
        ? body.refreshIntervalSec
        : userPreferences.refreshIntervalSec;
    const alertSoundEnabled =
      typeof body.alertSoundEnabled === 'boolean'
        ? body.alertSoundEnabled
        : userPreferences.alertSoundEnabled;

    userPreferences = {
      displayName,
      email,
      accountCurrency,
      defaultTimeframe,
      defaultChartType,
      defaultRiskPercent,
      timezone,
      refreshIntervalSec,
      alertSoundEnabled,
    };
    res.json({ preferences: userPreferences });
  });

  // 404 for unknown API routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ROMANFX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err: unknown) => {
  console.error('Failed to start ROMANFX server:', err);
  process.exit(1);
});
