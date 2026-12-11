import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateFeedDiscrepancy,
  shouldApplyLiveTickToCandles,
} from './feedDiscrepancy';

test('flags material futures-vs-spot discrepancy for XAUUSD GC=F vs Spot BBO', () => {
  const report = evaluateFeedDiscrepancy({
    symbol: 'XAUUSD',
    decimals: 2,
    chartPrice: 3755.6,
    chartProvider: 'Yahoo Finance (COMEX Futures GC=F)',
    chartInstrumentType: 'futures',
    chartUpstreamSymbol: 'GC=F',
    chartTimestamp: '2026-12-11T12:15:00.000Z',
    spotReference: {
      symbol: 'XAUUSD',
      provider: 'Swissquote Spot BBO',
      instrumentType: 'spot',
      bid: 3730.26,
      ask: 3730.76,
      mid: 3730.51,
      spread: 0.5,
      updatedAt: '2026-12-11T12:25:00.000Z',
    },
    twelveDataStatus: 'ERROR',
    twelveDataMessage: 'Twelve Data authentication failed on server.',
  });

  assert.equal(report.isMaterial, true);
  assert.equal(report.severity, 'warning');
  assert.equal(report.instrumentMismatch, true);
  assert.equal(report.delta, 25.09);
  assert.equal(report.deltaPercent, 0.67);
  assert.equal(report.timestampSkewSeconds, 600);
  assert.match(report.headline, /Futures vs Spot Basis/);
  assert.match(report.explanation, /never artificially adjusted/i);
});

test('reports aligned feeds when Spot candles match Spot BBO within normal spread', () => {
  const report = evaluateFeedDiscrepancy({
    symbol: 'XAUUSD',
    decimals: 2,
    chartPrice: 3730.8,
    chartProvider: 'Twelve Data',
    chartInstrumentType: 'spot',
    chartUpstreamSymbol: 'XAU/USD',
    chartTimestamp: '2026-12-11T12:25:00.000Z',
    spotReference: {
      symbol: 'XAUUSD',
      provider: 'Swissquote Spot BBO',
      instrumentType: 'spot',
      bid: 3730.26,
      ask: 3730.76,
      mid: 3730.51,
      spread: 0.5,
      updatedAt: '2026-12-11T12:25:05.000Z',
    },
    twelveDataStatus: 'LIVE',
  });

  assert.equal(report.isMaterial, false);
  assert.equal(report.severity, 'none');
  assert.equal(report.delta, 0.29);
  assert.equal(report.instrumentMismatch, false);
});

test('prevents Spot live ticks from mutating Futures historical candle series', () => {
  assert.equal(shouldApplyLiveTickToCandles('futures', 'spot'), false);
  assert.equal(shouldApplyLiveTickToCandles('spot', 'futures'), false);
  assert.equal(shouldApplyLiveTickToCandles('spot', 'spot'), true);
  assert.equal(shouldApplyLiveTickToCandles('futures', 'futures'), true);
});
