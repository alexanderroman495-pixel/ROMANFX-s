import type { Candle, MarketQuote, TechnicalSummary } from '../types/market';
import { computeTechnicalSummary } from './indicators';

export type SentimentBiasLabel =
  | 'Strong Bullish'
  | 'Bullish'
  | 'Neutral'
  | 'Bearish'
  | 'Strong Bearish'
  | 'Unavailable';

export interface MarketSentimentResult {
  bullishPercent: number;
  bearishPercent: number;
  biasLabel: SentimentBiasLabel;
  isAvailable: boolean;
  signals: {
    trend: 'Bullish' | 'Bearish' | 'Neutral';
    momentum: 'Bullish' | 'Bearish' | 'Neutral';
    session: 'Bullish' | 'Bearish' | 'Neutral';
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function scoreToBiasLabel(bullishPercent: number): SentimentBiasLabel {
  if (bullishPercent >= 68) return 'Strong Bullish';
  if (bullishPercent >= 55) return 'Bullish';
  if (bullishPercent <= 32) return 'Strong Bearish';
  if (bullishPercent <= 45) return 'Bearish';
  return 'Neutral';
}

/**
 * Computes a deterministic real-time Bullish vs Bearish technical sentiment score (0–100)
 * strictly from real market candles, live quote session data, and computed indicators.
 * Never fabricates random sentiment when live data is absent.
 */
export function calculateMarketSentiment(
  candles: Candle[],
  quote: MarketQuote | null,
  providedSummary?: TechnicalSummary,
): MarketSentimentResult {
  const hasCandles = candles.length > 0;
  const hasLivePrice = quote !== null && quote.price !== null && Number.isFinite(quote.price);

  if (!hasCandles && !hasLivePrice) {
    return {
      bullishPercent: 50,
      bearishPercent: 50,
      biasLabel: 'Unavailable',
      isAvailable: false,
      signals: {
        trend: 'Neutral',
        momentum: 'Neutral',
        session: 'Neutral',
      },
    };
  }

  const summary = providedSummary ?? computeTechnicalSummary(candles);
  let weightedSum = 0;
  let totalWeight = 0;

  // 1. Recent Candle Directional Pressure (last up to 20 live candles, recency weighted)
  let candlePressureScore: number | null = null;
  if (hasCandles) {
    const windowSize = Math.min(20, candles.length);
    const recent = candles.slice(-windowSize);
    let bullScore = 0;
    let totalScore = 0;

    for (let i = 0; i < recent.length; i += 1) {
      const c = recent[i];
      const recencyWeight = 1 + (i / Math.max(1, recent.length - 1)) * 0.75;
      const body = Math.abs(c.close - c.open);
      const range = Math.max(c.high - c.low, body, 1e-9);
      const conviction = 0.35 + 0.65 * clamp(body / range, 0, 1);
      const contribution = recencyWeight * conviction;

      if (c.close > c.open) {
        bullScore += contribution;
      } else if (c.close === c.open) {
        bullScore += contribution * 0.5;
      }
      totalScore += contribution;
    }

    if (totalScore > 0) {
      candlePressureScore = (bullScore / totalScore) * 100;
      weightedSum += candlePressureScore * 0.25;
      totalWeight += 0.25;
    }
  }

  // 2. Trend Structure (Price relative to EMA 200 exclusively)
  let trendSignal: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  const refPrice = hasLivePrice ? (quote!.price as number) : hasCandles ? candles[candles.length - 1].close : null;

  if (refPrice !== null && summary.ema200 !== null && summary.ema200 > 0) {
    const pctFromEma200 = ((refPrice - summary.ema200) / summary.ema200) * 100;
    const trendScore = clamp(50 + pctFromEma200 * 14, 10, 90);
    trendSignal = pctFromEma200 > 0.08 ? 'Bullish' : pctFromEma200 < -0.08 ? 'Bearish' : 'Neutral';
    weightedSum += trendScore * 0.3;
    totalWeight += 0.3;
  }

  // 3. Oscillator Momentum (RSI 14 + MACD Histogram)
  let momentumSignal: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  let momentumAccum = 0;
  let momentumParts = 0;

  if (summary.rsi14 !== null) {
    // Map RSI 20..80 smoothly onto 0..100
    const rsiScore = clamp(((summary.rsi14 - 20) / 60) * 100, 0, 100);
    momentumAccum += rsiScore;
    momentumParts += 1;
  }

  if (summary.macdHistogram !== null) {
    const macdScore = summary.macdHistogram > 0 ? 75 : summary.macdHistogram < 0 ? 25 : 50;
    momentumAccum += macdScore;
    momentumParts += 1;
  }

  if (momentumParts > 0) {
    const momentumScore = momentumAccum / momentumParts;
    momentumSignal = momentumScore >= 56 ? 'Bullish' : momentumScore <= 44 ? 'Bearish' : 'Neutral';
    weightedSum += momentumScore * 0.25;
    totalWeight += 0.25;
  }

  // 4. Live Intraday Session Position & Change %
  let sessionSignal: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  let sessionAccum = 0;
  let sessionParts = 0;

  if (quote && quote.changePercent !== null && Number.isFinite(quote.changePercent)) {
    // +2% maps near 85%, -2% maps near 15%
    const changeScore = clamp(50 + quote.changePercent * 18, 10, 90);
    sessionAccum += changeScore;
    sessionParts += 1;
  }

  if (
    quote &&
    quote.price !== null &&
    quote.dayHigh !== null &&
    quote.dayLow !== null &&
    quote.dayHigh > quote.dayLow
  ) {
    const rangeRatio = clamp((quote.price - quote.dayLow) / (quote.dayHigh - quote.dayLow), 0, 1);
    sessionAccum += rangeRatio * 100;
    sessionParts += 1;
  }

  if (sessionParts > 0) {
    const sessionScore = sessionAccum / sessionParts;
    sessionSignal = sessionScore >= 56 ? 'Bullish' : sessionScore <= 44 ? 'Bearish' : 'Neutral';
    weightedSum += sessionScore * 0.2;
    totalWeight += 0.2;
  }

  const rawBullish = totalWeight > 0 ? weightedSum / totalWeight : 50;
  const bullishPercent = Math.round(clamp(rawBullish, 5, 95));
  const bearishPercent = 100 - bullishPercent;

  return {
    bullishPercent,
    bearishPercent,
    biasLabel: scoreToBiasLabel(bullishPercent),
    isAvailable: true,
    signals: {
      trend: trendSignal,
      momentum: momentumSignal,
      session: sessionSignal,
    },
  };
}
