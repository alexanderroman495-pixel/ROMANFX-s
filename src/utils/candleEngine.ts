import type { Candle, FeedStatus, Timeframe } from '../types/market';

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
  '1M': 2592000,
};

export function getTimeframeSeconds(timeframe: Timeframe): number {
  return TIMEFRAME_SECONDS[timeframe] ?? 3600;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Pure real-time candle aggregation engine.
 * - Updates only the active forming candle's O/H/L/C on every genuine market price tick.
 * - Rolls over to a new UTC timeframe bucket candle cleanly without duplicates.
 * - Never alters completed historical candles.
 */
export function applyLivePriceToCandles(
  candles: Candle[],
  rawPrice: number,
  timestampSec: number,
  timeframe: Timeframe,
  decimals: number,
): Candle[] {
  if (!Number.isFinite(rawPrice) || rawPrice <= 0 || !Number.isFinite(timestampSec)) {
    return candles;
  }
  if (candles.length === 0) return candles;

  const price = roundTo(rawPrice, decimals);
  const tfSec = getTimeframeSeconds(timeframe);
  const bucketTime = Math.floor(timestampSec / tfSec) * tfSec;
  const last = candles[candles.length - 1];

  // Never alter completed historical candles if an out-of-order older tick arrives
  if (bucketTime < last.time) {
    return candles;
  }

  // Update the active forming candle in-place (immutably)
  if (bucketTime === last.time) {
    const nextHigh = Math.max(last.high, price);
    const nextLow = Math.min(last.low, price);
    if (last.close === price && last.high === nextHigh && last.low === nextLow) {
      return candles;
    }
    const next = candles.slice();
    next[next.length - 1] = {
      ...last,
      high: nextHigh,
      low: nextLow,
      close: price,
    };
    return next;
  }

  // New timeframe bucket started -> append a new live forming candle without duplicating timestamps
  const openPrice = last.close;
  const nextCandle: Candle = {
    time: bucketTime,
    open: openPrice,
    high: Math.max(openPrice, price),
    low: Math.min(openPrice, price),
    close: price,
    volume: 0,
  };

  return [...candles, nextCandle];
}

/**
 * Determines honest feed freshness (LIVE / STALE / DISCONNECTED) from UTC timestamp.
 */
export function classifyFeedFreshness(
  baseStatus: FeedStatus,
  updatedAtIso: string | null | undefined,
  nowMs: number = Date.now(),
  staleAfterMs = 20_000,
): FeedStatus {
  if (
    baseStatus === 'disconnected' ||
    baseStatus === 'error' ||
    baseStatus === 'unavailable' ||
    baseStatus === 'sample'
  ) {
    return baseStatus;
  }
  if (!updatedAtIso) return 'stale';
  const parsed = Date.parse(updatedAtIso);
  if (!Number.isFinite(parsed)) return 'stale';
  if (nowMs - parsed > staleAfterMs) {
    return 'stale';
  }
  return baseStatus;
}
