import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateATR,
  calculateClassicPivots,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  computeTechnicalSummary,
  determineMarketBias,
} from './indicators.ts';
import type { Candle } from '../types/market.ts';

function buildCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: 1700000000 + idx * 3600,
    open: idx === 0 ? close - 0.5 : closes[idx - 1],
    high: close + 1.5,
    low: close - 1.5,
    close,
    volume: 1000 + idx * 10,
  }));
}

test('calculateSMA computes exact moving averages with leading nulls', () => {
  const sma = calculateSMA([10, 20, 30, 40, 50], 3);
  assert.deepEqual(sma, [null, null, 20, 30, 40]);
});

test('calculateEMA seeds from SMA and computes EMA 200 accurately on 220 candles', () => {
  const closes = Array.from({ length: 220 }, (_, i) => 2500 + i * 1.5);
  const ema200 = calculateEMA(closes, 200);
  assert.equal(ema200[198], null);
  assert.ok(ema200[199] !== null);
  assert.ok((ema200[219] as number) > (ema200[199] as number));
  assert.ok((ema200[219] as number) < closes[219]);
});

test('calculateRSI returns 100 on monotonic upward series and 0 on monotonic downward series', () => {
  const up = Array.from({ length: 25 }, (_, i) => 100 + i * 2);
  const down = Array.from({ length: 25 }, (_, i) => 200 - i * 2);
  const rsiUp = calculateRSI(up, 14);
  const rsiDown = calculateRSI(down, 14);

  assert.equal(rsiUp[13], null);
  assert.equal(rsiUp[24], 100);
  assert.equal(rsiDown[24], 0);
});

test('calculateMACD produces positive MACD and signal in sustained uptrend', () => {
  const closes = Array.from({ length: 60 }, (_, i) => 2000 + i * 4);
  const macd = calculateMACD(closes, 12, 26, 9);
  const last = macd[macd.length - 1];
  assert.ok(last.macd !== null && last.macd > 0);
  assert.ok(last.signal !== null && last.signal > 0);
  assert.ok(last.histogram !== null);
});

test('calculateATR and Classic Pivots compute valid volatility and support/resistance order', () => {
  const candles = buildCandles(Array.from({ length: 30 }, (_, i) => 2600 + (i % 4) * 3));
  const atr = calculateATR(candles, 14);
  const lastAtr = atr[atr.length - 1];
  assert.ok(lastAtr !== null && lastAtr > 0);

  const pivots = calculateClassicPivots(candles);
  assert.ok(pivots !== null);
  assert.ok(pivots.r2 > pivots.r1);
  assert.ok(pivots.r1 > pivots.pivot);
  assert.ok(pivots.pivot > pivots.s1);
  assert.ok(pivots.s1 > pivots.s2);
});

test('determineMarketBias returns BIAS: UP, BIAS: DOWN, and NEUTRAL strictly from price vs EMA 200', () => {
  assert.equal(determineMarketBias(3750, 3700).marketBias, 'BIAS: UP');
  assert.equal(determineMarketBias(3650, 3700).marketBias, 'BIAS: DOWN');
  assert.equal(determineMarketBias(3701, 3700).marketBias, 'NEUTRAL');
  assert.equal(determineMarketBias(3700, null).marketBias, 'NEUTRAL');
});

test('computeTechnicalSummary detects BIAS: UP on uptrend above EMA 200 and handles empty array safely', () => {
  const emptySummary = computeTechnicalSummary([]);
  assert.equal(emptySummary.marketBias, 'NEUTRAL');
  assert.equal(emptySummary.ema200, null);
  assert.equal(emptySummary.rsi14, null);

  const uptrend = buildCandles(Array.from({ length: 220 }, (_, i) => 2500 + i * 2));
  const summary = computeTechnicalSummary(uptrend);
  assert.equal(summary.marketBias, 'BIAS: UP');
  assert.ok(summary.ema200 !== null);
  assert.ok(summary.priceDiffFromEma200 !== null && summary.priceDiffFromEma200 > 0);
  assert.ok(summary.rsi14 !== null && summary.rsi14 > 70);
});
