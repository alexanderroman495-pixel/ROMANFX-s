import type { Candle, MarketBiasState, PivotLevels, TechnicalSummary } from '../types/market';

export function calculateSMA(values: number[], period: number): Array<number | null> {
  if (period <= 0) return values.map(() => null);
  const result: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;

  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = sum / period;
    }
  }
  return result;
}

export function calculateEMA(values: number[], period: number): Array<number | null> {
  if (period <= 0 || values.length < period) {
    return values.map(() => null);
  }
  const result: Array<number | null> = new Array(values.length).fill(null);
  const multiplier = 2 / (period + 1);

  let initialSum = 0;
  for (let i = 0; i < period; i += 1) {
    initialSum += values[i];
  }
  let ema = initialSum / period;
  result[period - 1] = ema;

  for (let i = period; i < values.length; i += 1) {
    ema = (values[i] - ema) * multiplier + ema;
    result[i] = ema;
  }
  return result;
}

export function calculateRSI(values: number[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period || period <= 0) return result;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gains += change;
    else losses += Math.abs(change);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return result;
}

export interface MacdPoint {
  macd: number | null;
  signal: number | null;
  histogram: number | null;
}

export function calculateMACD(
  values: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): MacdPoint[] {
  const fastEma = calculateEMA(values, fastPeriod);
  const slowEma = calculateEMA(values, slowPeriod);

  const macdRaw: Array<number | null> = values.map((_, i) => {
    const f = fastEma[i];
    const s = slowEma[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validMacdValues: number[] = [];
  const validIndices: number[] = [];
  for (let i = 0; i < macdRaw.length; i += 1) {
    const m = macdRaw[i];
    if (m !== null) {
      validMacdValues.push(m);
      validIndices.push(i);
    }
  }

  const signalCompressed = calculateEMA(validMacdValues, signalPeriod);
  const signalAligned: Array<number | null> = new Array(values.length).fill(null);
  for (let k = 0; k < validIndices.length; k += 1) {
    signalAligned[validIndices[k]] = signalCompressed[k];
  }

  return values.map((_, i) => {
    const m = macdRaw[i];
    const s = signalAligned[i];
    return {
      macd: m,
      signal: s,
      histogram: m !== null && s !== null ? m - s : null,
    };
  });
}

export function calculateATR(candles: Candle[], period = 14): Array<number | null> {
  const result: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period || period <= 0) return result;

  const trueRanges: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i += 1) {
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose),
    );
    trueRanges.push(tr);
  }

  let atr = 0;
  for (let i = 1; i <= period; i += 1) {
    atr += trueRanges[i];
  }
  atr /= period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i += 1) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
    result[i] = atr;
  }

  return result;
}

export interface BollingerPoint {
  upper: number | null;
  middle: number | null;
  lower: number | null;
  bandwidthPct: number | null;
}

export function calculateBollingerBands(
  values: number[],
  period = 20,
  stdDevMultiplier = 2,
): BollingerPoint[] {
  const sma = calculateSMA(values, period);
  return values.map((_, i) => {
    const mid = sma[i];
    if (mid === null || i < period - 1) {
      return { upper: null, middle: null, lower: null, bandwidthPct: null };
    }
    let varianceSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const diff = values[j] - mid;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / period);
    const upper = mid + stdDev * stdDevMultiplier;
    const lower = mid - stdDev * stdDevMultiplier;
    const bandwidthPct = mid !== 0 ? ((upper - lower) / mid) * 100 : null;
    return { upper, middle: mid, lower, bandwidthPct };
  });
}

export interface AdxPoint {
  adx: number | null;
  plusDI: number | null;
  minusDI: number | null;
}

/**
 * Wilder's Average Directional Index (ADX 14) with +DI and -DI.
 * Measures trend strength (0-100), not trend direction.
 */
export function calculateADX(candles: Candle[], period = 14): AdxPoint[] {
  const empty = (): AdxPoint[] =>
    candles.map(() => ({ adx: null, plusDI: null, minusDI: null }));
  if (candles.length < period * 2 || period <= 0) {
    return empty();
  }

  const result = empty();
  const trList: number[] = [0];
  const plusDmList: number[] = [0];
  const minusDmList: number[] = [0];

  for (let i = 1; i < candles.length; i += 1) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;

    const plusDm = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDm = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close),
    );

    trList.push(tr);
    plusDmList.push(plusDm);
    minusDmList.push(minusDm);
  }

  let smoothedTr = 0;
  let smoothedPlusDm = 0;
  let smoothedMinusDm = 0;
  for (let i = 1; i <= period; i += 1) {
    smoothedTr += trList[i];
    smoothedPlusDm += plusDmList[i];
    smoothedMinusDm += minusDmList[i];
  }

  const dxValues: Array<number | null> = new Array(candles.length).fill(null);

  const computeDIAndDX = (idx: number) => {
    const plusDI = smoothedTr > 0 ? (smoothedPlusDm / smoothedTr) * 100 : 0;
    const minusDI = smoothedTr > 0 ? (smoothedMinusDm / smoothedTr) * 100 : 0;
    const diSum = plusDI + minusDI;
    const dx = diSum > 0 ? (Math.abs(plusDI - minusDI) / diSum) * 100 : 0;
    result[idx].plusDI = plusDI;
    result[idx].minusDI = minusDI;
    dxValues[idx] = dx;
  };

  computeDIAndDX(period);

  for (let i = period + 1; i < candles.length; i += 1) {
    smoothedTr = smoothedTr - smoothedTr / period + trList[i];
    smoothedPlusDm = smoothedPlusDm - smoothedPlusDm / period + plusDmList[i];
    smoothedMinusDm = smoothedMinusDm - smoothedMinusDm / period + minusDmList[i];
    computeDIAndDX(i);
  }

  // First ADX value is average of first `period` DX values (indices period .. 2*period - 1)
  const firstAdxIdx = period * 2 - 1;
  if (firstAdxIdx < candles.length) {
    let dxSum = 0;
    let dxCount = 0;
    for (let i = period; i <= firstAdxIdx; i += 1) {
      const dx = dxValues[i];
      if (dx !== null) {
        dxSum += dx;
        dxCount += 1;
      }
    }
    if (dxCount === period) {
      let adx = dxSum / period;
      result[firstAdxIdx].adx = adx;
      for (let i = firstAdxIdx + 1; i < candles.length; i += 1) {
        const dx = dxValues[i];
        if (dx !== null) {
          adx = (adx * (period - 1) + dx) / period;
          result[i].adx = adx;
        }
      }
    }
  }

  return result;
}

export interface VwapSeriesResult {
  values: Array<number | null>;
  hasReliableVolume: boolean;
  nonZeroVolumeRatio: number;
}

/**
 * Computes session-anchored intraday VWAP (resets each UTC calendar day).
 * Returns null values and `hasReliableVolume: false` when provider supplies
 * missing/zero volume (never fabricates volume).
 */
export function calculateVWAP(candles: Candle[]): VwapSeriesResult {
  if (candles.length === 0) {
    return { values: [], hasReliableVolume: false, nonZeroVolumeRatio: 0 };
  }

  const recentSlice = candles.slice(-Math.min(candles.length, 40));
  const nonZeroCount = recentSlice.filter((c) => Number.isFinite(c.volume) && c.volume > 0).length;
  const nonZeroVolumeRatio = nonZeroCount / Math.max(1, recentSlice.length);
  const hasReliableVolume = nonZeroCount >= 3 && nonZeroVolumeRatio >= 0.35;

  if (!hasReliableVolume) {
    return {
      values: candles.map(() => null),
      hasReliableVolume: false,
      nonZeroVolumeRatio,
    };
  }

  const values: Array<number | null> = [];
  let currentDayKey = '';
  let cumulativePv = 0;
  let cumulativeVol = 0;

  for (const c of candles) {
    const dayKey = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (dayKey !== currentDayKey) {
      currentDayKey = dayKey;
      cumulativePv = 0;
      cumulativeVol = 0;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    const vol = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 0;
    cumulativePv += typicalPrice * vol;
    cumulativeVol += vol;
    values.push(cumulativeVol > 0 ? cumulativePv / cumulativeVol : null);
  }

  return { values, hasReliableVolume: true, nonZeroVolumeRatio };
}

export interface VolumeSummary {
  hasReliableVolume: boolean;
  currentVolume: number | null;
  averageVolume20: number | null;
  volumeRatio: number | null;
}

export function analyzeVolume(candles: Candle[]): VolumeSummary {
  if (candles.length === 0) {
    return {
      hasReliableVolume: false,
      currentVolume: null,
      averageVolume20: null,
      volumeRatio: null,
    };
  }

  const lookback = candles.slice(-Math.min(candles.length, 20));
  const validVols = lookback.map((c) => c.volume).filter((v) => Number.isFinite(v) && v > 0);
  if (validVols.length < 3 || validVols.length / lookback.length < 0.35) {
    return {
      hasReliableVolume: false,
      currentVolume: null,
      averageVolume20: null,
      volumeRatio: null,
    };
  }

  const latest = candles[candles.length - 1];
  const currentVolume = Number.isFinite(latest.volume) && latest.volume > 0 ? latest.volume : validVols[validVols.length - 1];
  const averageVolume20 = validVols.reduce((acc, v) => acc + v, 0) / validVols.length;
  const volumeRatio = averageVolume20 > 0 ? currentVolume / averageVolume20 : null;

  return {
    hasReliableVolume: true,
    currentVolume,
    averageVolume20,
    volumeRatio,
  };
}

export function calculateClassicPivots(candles: Candle[]): PivotLevels | null {
  if (candles.length < 2) return null;
  const lookback = candles.slice(-Math.min(candles.length, 24));
  const high = Math.max(...lookback.map((c) => c.high));
  const low = Math.min(...lookback.map((c) => c.low));
  const close = lookback[lookback.length - 1].close;

  const pivot = (high + low + close) / 3;
  const r1 = 2 * pivot - low;
  const s1 = 2 * pivot - high;
  const r2 = pivot + (high - low);
  const s2 = pivot - (high - low);

  return { r2, r1, pivot, s1, s2 };
}

function getLastNonNull<T>(arr: Array<T | null>): T | null {
  for (let i = arr.length - 1; i >= 0; i -= 1) {
    if (arr[i] !== null) return arr[i];
  }
  return null;
}

/**
 * Classifies MARKET BIAS strictly from actual current price relative to EMA 200.
 * - Price above EMA 200 by > 0.08% => BIAS: UP
 * - Price below EMA 200 by > 0.08% => BIAS: DOWN
 * - Within ±0.08% of EMA 200 or EMA 200 unavailable => NEUTRAL
 */
export function determineMarketBias(
  currentPrice: number | null,
  ema200: number | null,
  neutralThresholdPct = 0.08,
): {
  marketBias: MarketBiasState;
  priceDiffFromEma200: number | null;
  priceDiffPercentFromEma200: number | null;
} {
  if (
    currentPrice === null ||
    ema200 === null ||
    !Number.isFinite(currentPrice) ||
    !Number.isFinite(ema200) ||
    ema200 === 0
  ) {
    return {
      marketBias: 'NEUTRAL',
      priceDiffFromEma200: null,
      priceDiffPercentFromEma200: null,
    };
  }

  const diff = currentPrice - ema200;
  const pct = (diff / ema200) * 100;

  let marketBias: MarketBiasState = 'NEUTRAL';
  if (pct > neutralThresholdPct) {
    marketBias = 'BIAS: UP';
  } else if (pct < -neutralThresholdPct) {
    marketBias = 'BIAS: DOWN';
  }

  return {
    marketBias,
    priceDiffFromEma200: diff,
    priceDiffPercentFromEma200: pct,
  };
}

export function computeTechnicalSummary(candles: Candle[]): TechnicalSummary {
  if (candles.length === 0) {
    return {
      currentPrice: null,
      ema200: null,
      priceDiffFromEma200: null,
      priceDiffPercentFromEma200: null,
      marketBias: 'NEUTRAL',
      rsi14: null,
      rsiState: 'Neutral',
      macdLine: null,
      macdSignal: null,
      macdHistogram: null,
      macdBias: 'Neutral',
      adx14: null,
      plusDI: null,
      minusDI: null,
      bollingerUpper: null,
      bollingerMiddle: null,
      bollingerLower: null,
      bollingerBandwidthPct: null,
      atr14: null,
      atrPercent: null,
      vwap: null,
      hasReliableVolume: false,
      currentVolume: null,
      averageVolume20: null,
      volumeRatio: null,
      pivots: null,
    };
  }

  const closes = candles.map((c) => c.close);
  const currentPrice = closes[closes.length - 1];

  const ema200Arr = calculateEMA(closes, 200);
  const rsiArr = calculateRSI(closes, 14);
  const macdArr = calculateMACD(closes, 12, 26, 9);
  const adxArr = calculateADX(candles, 14);
  const bbArr = calculateBollingerBands(closes, 20, 2);
  const atrArr = calculateATR(candles, 14);
  const vwapRes = calculateVWAP(candles);
  const volRes = analyzeVolume(candles);

  const ema200 = getLastNonNull(ema200Arr);
  const rsi14 = getLastNonNull(rsiArr);
  const latestMacd = macdArr[macdArr.length - 1];
  const latestAdx = adxArr[adxArr.length - 1];
  const latestBb = bbArr[bbArr.length - 1];
  const atr14 = getLastNonNull(atrArr);
  const atrPercent = atr14 !== null && currentPrice > 0 ? (atr14 / currentPrice) * 100 : null;
  const vwap = vwapRes.hasReliableVolume ? getLastNonNull(vwapRes.values) : null;
  const pivots = calculateClassicPivots(candles);

  const { marketBias, priceDiffFromEma200, priceDiffPercentFromEma200 } =
    determineMarketBias(currentPrice, ema200);

  const rsiState: TechnicalSummary['rsiState'] =
    rsi14 === null ? 'Neutral' : rsi14 >= 70 ? 'Overbought' : rsi14 <= 30 ? 'Oversold' : 'Neutral';

  const macdBias: TechnicalSummary['macdBias'] =
    latestMacd.histogram === null
      ? 'Neutral'
      : latestMacd.histogram > 0
        ? 'Bullish'
        : latestMacd.histogram < 0
          ? 'Bearish'
          : 'Neutral';

  return {
    currentPrice,
    ema200,
    priceDiffFromEma200,
    priceDiffPercentFromEma200,
    marketBias,
    rsi14,
    rsiState,
    macdLine: latestMacd.macd,
    macdSignal: latestMacd.signal,
    macdHistogram: latestMacd.histogram,
    macdBias,
    adx14: latestAdx?.adx ?? null,
    plusDI: latestAdx?.plusDI ?? null,
    minusDI: latestAdx?.minusDI ?? null,
    bollingerUpper: latestBb?.upper ?? null,
    bollingerMiddle: latestBb?.middle ?? null,
    bollingerLower: latestBb?.lower ?? null,
    bollingerBandwidthPct: latestBb?.bandwidthPct ?? null,
    atr14,
    atrPercent,
    vwap,
    hasReliableVolume: volRes.hasReliableVolume,
    currentVolume: volRes.currentVolume,
    averageVolume20: volRes.averageVolume20,
    volumeRatio: volRes.volumeRatio,
    pivots,
  };
}
