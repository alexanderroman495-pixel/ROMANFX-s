import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSnapshotChecklist,
  buildSnapshotFilename,
  computeExportDimensions,
  formatActiveIndicators,
  formatSnapshotFeedLabel,
  formatSnapshotUtcTimestamp,
} from './chartExport';
import type { TechnicalSummary } from '../types/market';

const SAMPLE_SUMMARY: TechnicalSummary = {
  currentPrice: 3756.0,
  ema200: 3748.5,
  priceDiffFromEma200: 7.5,
  priceDiffPercentFromEma200: 0.2,
  marketBias: 'BIAS: UP',
  rsi14: 58.2,
  rsiState: 'Neutral',
  macdLine: 4.12,
  macdSignal: 2.05,
  macdHistogram: 2.07,
  macdBias: 'Bullish',
  adx14: 28.4,
  plusDI: 29.1,
  minusDI: 16.2,
  bollingerUpper: 3782.1,
  bollingerMiddle: 3750.0,
  bollingerLower: 3717.9,
  bollingerBandwidthPct: 1.71,
  atr14: 18.4,
  atrPercent: 0.49,
  vwap: 3751.2,
  hasReliableVolume: true,
  currentVolume: 1200,
  averageVolume20: 980,
  volumeRatio: 1.22,
  pivots: null,
};

test('buildSnapshotFilename generates deterministic sanitized PNG filenames in UTC with optional UHD tag', () => {
  const dt = new Date(Date.UTC(2026, 3, 15, 9, 7, 0));
  assert.equal(
    buildSnapshotFilename('XAU/USD', '1h', dt),
    'ROMANFX_XAUUSD_1h_2026-04-15_0907UTC.png',
  );
  assert.equal(
    buildSnapshotFilename('BTCUSD', '15m', dt, 3),
    'ROMANFX_BTCUSD_15m_2026-04-15_0907UTC_3xUHD.png',
  );
});

test('formatSnapshotUtcTimestamp formats exact UTC clock string', () => {
  const dt = new Date(Date.UTC(2026, 11, 5, 18, 42, 0));
  assert.equal(formatSnapshotUtcTimestamp(dt), '2026-12-05 18:42 UTC');
});

test('computeExportDimensions guarantees high-resolution 2x HD and 3x Ultra-HD dimensions', () => {
  const hd = computeExportDimensions(960, 560, 2, 'full-report', true);
  assert.equal(hd.logicalWidth, 1200);
  assert.equal(hd.pixelWidth, 2400);
  assert.equal(hd.reportLogicalH, 290);
  assert.ok(hd.pixelHeight > 2000);

  const uhd = computeExportDimensions(1280, 720, 3, 'compact-chart', true);
  assert.equal(uhd.logicalWidth, 1280);
  assert.equal(uhd.pixelWidth, 3840);
  assert.equal(uhd.reportLogicalH, 82);
  assert.ok(uhd.pixelHeight > 2500);
});

test('buildSnapshotChecklist verifies active chart, EMA 200, indicators, market bias, and disclaimer', () => {
  const items = buildSnapshotChecklist({
    candleCount: 250,
    indicators: {
      ema200: true,
      bollinger: true,
      vwap: false,
      supportResistance: true,
      orderBlocks: true,
      marketStructure: true,
      liquidity: false,
      wickAnalysis: false,
      powerOfThree: false,
      rsi: true,
      macd: true,
      adx: true,
      volume: false,
    },
    summary: SAMPLE_SUMMARY,
    decimals: 2,
    marketBias: 'BIAS: UP',
  });

  assert.equal(items.length, 5);
  assert.equal(items.find((i) => i.id === 'ema200')?.included, true);
  assert.equal(items.find((i) => i.id === 'bias')?.detail, 'BIAS: UP');
  assert.equal(items.find((i) => i.id === 'disclaimer')?.detail, 'ANALYSIS ONLY — NO TRADING');
});

test('formatActiveIndicators lists EMA 200, multi-indicators, and SMC overlays cleanly', () => {
  assert.deepEqual(
    formatActiveIndicators({
      ema200: true,
      bollinger: true,
      vwap: false,
      supportResistance: true,
      orderBlocks: true,
      marketStructure: true,
      liquidity: true,
      wickAnalysis: true,
      powerOfThree: false,
      rsi: true,
      macd: true,
      adx: true,
      volume: false,
    }),
    [
      'EMA 200',
      'Bollinger (20,2)',
      'Support/Resistance',
      'Order Blocks',
      'BOS/CHoCH',
      'Liquidity',
      'Wick Analysis',
      'RSI (14)',
      'MACD (12,26,9)',
      'ADX (14)',
    ],
  );
});

test('formatSnapshotFeedLabel preserves honest LIVE, STALE, DELAYED, and DISCONNECTED semantics', () => {
  assert.deepEqual(formatSnapshotFeedLabel('live'), { label: 'LIVE', color: '#10B981' });
  assert.deepEqual(formatSnapshotFeedLabel('stale'), { label: 'STALE', color: '#F59E0B' });
  assert.deepEqual(formatSnapshotFeedLabel('delayed', 15), {
    label: 'DELAYED 15M',
    color: '#F59E0B',
  });
  assert.deepEqual(formatSnapshotFeedLabel('disconnected'), {
    label: 'DISCONNECTED',
    color: '#EF4444',
  });
});
