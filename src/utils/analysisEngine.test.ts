import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/market';
import {
  calculateADX,
  calculateBollingerBands,
  calculateVWAP,
  analyzeVolume,
} from './indicators';
import {
  detectLiquidityLevels,
  detectMarketStructure,
  detectSupportResistance,
} from './smartMoney';
import { evaluateMultiIndicatorAnalysis } from './analysisEngine';

function buildSeries(count: number, start: number, step: number, withVolume = true): Candle[] {
  const baseTime = 1770000000;
  return Array.from({ length: count }, (_, i) => {
    const wave = Math.sin(i / 4) * Math.abs(step || 1) * 1.6;
    const close = start + i * step + wave;
    const open = close - step * 0.6;
    const high = Math.max(open, close) + 1.2;
    const low = Math.min(open, close) - 1.2;
    return {
      time: baseTime + i * 3600,
      open,
      high,
      low,
      close,
      volume: withVolume ? 1000 + (i % 7) * 250 : 0,
    };
  });
}

test('calculateADX computes valid non-directional Wilder ADX and +DI/-DI on trending series', () => {
  const uptrend = buildSeries(80, 2000, 3.5, true);
  const adxSeries = calculateADX(uptrend, 14);
  const last = adxSeries[adxSeries.length - 1];
  assert.ok(last.adx !== null && last.adx > 20, `expected ADX > 20, got ${last.adx}`);
  assert.ok(last.plusDI !== null && last.minusDI !== null);
  assert.ok(last.plusDI > last.minusDI);
});

test('calculateBollingerBands returns upper > middle > lower and positive bandwidth', () => {
  const closes = buildSeries(40, 2500, 2, true).map((c) => c.close);
  const bb = calculateBollingerBands(closes, 20, 2);
  const last = bb[bb.length - 1];
  assert.ok(last.upper !== null && last.middle !== null && last.lower !== null);
  assert.ok(last.upper > last.middle && last.middle > last.lower);
  assert.ok(last.bandwidthPct !== null && last.bandwidthPct > 0);
});

test('calculateVWAP and analyzeVolume strictly disable when provider supplies zero volume', () => {
  const noVolCandles = buildSeries(50, 2900, 1.5, false);
  const vwapRes = calculateVWAP(noVolCandles);
  const volRes = analyzeVolume(noVolCandles);
  assert.equal(vwapRes.hasReliableVolume, false);
  assert.equal(vwapRes.values.every((v) => v === null), true);
  assert.equal(volRes.hasReliableVolume, false);
  assert.equal(volRes.currentVolume, null);

  const withVolCandles = buildSeries(50, 2900, 1.5, true);
  const vwapLive = calculateVWAP(withVolCandles);
  const volLive = analyzeVolume(withVolCandles);
  assert.equal(vwapLive.hasReliableVolume, true);
  assert.ok(vwapLive.values[vwapLive.values.length - 1] !== null);
  assert.equal(volLive.hasReliableVolume, true);
  assert.ok(volLive.averageVolume20 !== null && volLive.averageVolume20 > 0);
});

test('detectSupportResistance, detectMarketStructure, and detectLiquidityLevels return structured levels', () => {
  const baseTime = 1770000000;
  const candles: Candle[] = Array.from({ length: 90 }, (_, i) => {
    const swing = Math.sin(i / 2.2) * 28;
    const close = 2600 + i * 0.9 + swing;
    const open = close - 1.5;
    return {
      time: baseTime + i * 3600,
      open,
      high: Math.max(open, close) + 4,
      low: Math.min(open, close) - 4,
      close,
      volume: 1400,
    };
  });
  const sr = detectSupportResistance(candles, 2);
  const ms = detectMarketStructure(candles, 4);
  const liq = detectLiquidityLevels(candles);

  assert.ok(sr.length >= 1);
  assert.ok(ms.events.length >= 1);
  assert.ok(liq.length >= 1);
});

test('evaluateMultiIndicatorAnalysis produces ALIGNED UP on clean 240-bar uptrend with volume', () => {
  const baseTime = 1770000000;
  const candles: Candle[] = Array.from({ length: 240 }, (_, i) => {
    const accel = i > 180 ? (i - 180) * 0.8 : 0;
    const close = 2400 + i * 2.5 + accel;
    const open = close - 1.4;
    return {
      time: baseTime + i * 3600,
      open,
      high: close + 1.2,
      low: open - 1.0,
      close,
      volume: 1200 + (i % 5) * 200,
    };
  });
  const report = evaluateMultiIndicatorAnalysis({
    candles,
    decimals: 2,
    feedStatus: 'live',
    provider: 'Binance Spot',
  });

  assert.equal(report.marketBias, 'BIAS: UP');
  assert.equal(report.indicatorAgreement, 'ALIGNED UP');
  assert.equal(report.dataQuality.status, 'Verified Live');
  assert.equal(report.indicators.length, 8);
  for (const ind of report.indicators) {
    assert.ok(ind.education.includes('No indicator guarantees future price movements.'));
  }
});

test('evaluateMultiIndicatorAnalysis explicitly flags MIXED SIGNALS when indicators disagree', () => {
  // Long uptrend above EMA 200 followed by sharp short-term pullback causing MACD/RSI/Structure to turn down
  const base = buildSeries(210, 2000, 4.0, true);
  const lastBase = base[base.length - 1];
  const pullback: Candle[] = Array.from({ length: 24 }, (_, idx) => {
    const close = lastBase.close - (idx + 1) * 9.5;
    const open = close + 6;
    return {
      time: lastBase.time + (idx + 1) * 3600,
      open,
      high: open + 2,
      low: close - 2,
      close,
      volume: 1500,
    };
  });

  const report = evaluateMultiIndicatorAnalysis({
    candles: [...base, ...pullback],
    decimals: 2,
    feedStatus: 'live',
    provider: 'Binance Spot',
  });

  assert.equal(report.marketBias, 'BIAS: UP');
  assert.ok(
    report.indicatorAgreement === 'MIXED SIGNALS' || report.indicatorAgreement === 'NOT CONFIRMED',
    `expected MIXED SIGNALS or NOT CONFIRMED, got ${report.indicatorAgreement}`,
  );
  assert.ok(report.conflictingIndicators.length > 0);
});

test('evaluateMultiIndicatorAnalysis warns when candle history < 200 or volume is unavailable', () => {
  const shortNoVol = buildSeries(60, 3000, 1.0, false);
  const report = evaluateMultiIndicatorAnalysis({
    candles: shortNoVol,
    decimals: 2,
    feedStatus: 'live',
    provider: 'Twelve Data',
  });

  const emaCard = report.indicators.find((i) => i.id === 'ema200');
  const vwapCard = report.indicators.find((i) => i.id === 'vwap');
  const volCard = report.indicators.find((i) => i.id === 'volume');
  assert.ok(emaCard?.warning && emaCard.warning.includes('200'));
  assert.ok(vwapCard?.warning && vwapCard.warning.toLowerCase().includes('volume'));
  assert.ok(volCard?.warning);
  assert.equal(report.dataQuality.status, 'Incomplete History');
});
