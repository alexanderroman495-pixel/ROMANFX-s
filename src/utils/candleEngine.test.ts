import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyLivePriceToCandles,
  classifyFeedFreshness,
  getTimeframeSeconds,
} from './candleEngine.ts';
import type { Candle } from '../types/market.ts';

const baseCandles: Candle[] = [
  { time: 1700000000, open: 2700, high: 2705, low: 2698, close: 2702, volume: 100 },
  { time: 1700003600, open: 2702, high: 2706, low: 2700, close: 2704, volume: 120 },
];

test('getTimeframeSeconds maps all supported chart timeframes accurately', () => {
  assert.equal(getTimeframeSeconds('1m'), 60);
  assert.equal(getTimeframeSeconds('5m'), 300);
  assert.equal(getTimeframeSeconds('15m'), 900);
  assert.equal(getTimeframeSeconds('30m'), 1800);
  assert.equal(getTimeframeSeconds('1h'), 3600);
  assert.equal(getTimeframeSeconds('4h'), 14400);
  assert.equal(getTimeframeSeconds('1d'), 86400);
});

test('applyLivePriceToCandles updates only the active forming candle within the same timeframe bucket', () => {
  const bucketTime = Math.floor(1700003600 / 3600) * 3600;
  const aligned: Candle[] = [
    { time: bucketTime - 3600, open: 2700, high: 2705, low: 2698, close: 2702, volume: 100 },
    { time: bucketTime, open: 2702, high: 2706, low: 2700, close: 2704, volume: 120 },
  ];

  const updated = applyLivePriceToCandles(aligned, 2711.45, bucketTime + 120, '1h', 2);
  assert.equal(updated.length, 2);
  // Historical candle untouched
  assert.deepEqual(updated[0], aligned[0]);
  // Active candle updated
  assert.equal(updated[1].open, 2702);
  assert.equal(updated[1].high, 2711.45);
  assert.equal(updated[1].low, 2700);
  assert.equal(updated[1].close, 2711.45);
});

test('applyLivePriceToCandles rolls over to a new candle when a new UTC bucket begins without duplicates', () => {
  const bucketTime = Math.floor(1700003600 / 3600) * 3600;
  const aligned: Candle[] = [
    { time: bucketTime, open: 2702, high: 2706, low: 2700, close: 2704, volume: 120 },
  ];

  const rolled = applyLivePriceToCandles(aligned, 2708.5, bucketTime + 3605, '1h', 2);
  assert.equal(rolled.length, 2);
  assert.equal(rolled[1].time, bucketTime + 3600);
  assert.equal(rolled[1].open, 2704);
  assert.equal(rolled[1].high, 2708.5);
  assert.equal(rolled[1].low, 2704);
  assert.equal(rolled[1].close, 2708.5);

  // Subsequent tick in same new bucket updates without creating duplicate
  const next = applyLivePriceToCandles(rolled, 2701.25, bucketTime + 3660, '1h', 2);
  assert.equal(next.length, 2);
  assert.equal(next[1].low, 2701.25);
  assert.equal(next[1].high, 2708.5);
  assert.equal(next[1].close, 2701.25);
});

test('applyLivePriceToCandles ignores out-of-order historical timestamps and invalid prices', () => {
  const resOld = applyLivePriceToCandles(baseCandles, 2800, 1700000000 - 10, '1h', 2);
  assert.deepEqual(resOld, baseCandles);

  const resInvalid = applyLivePriceToCandles(baseCandles, Number.NaN, 1700003700, '1h', 2);
  assert.deepEqual(resInvalid, baseCandles);
});

test('classifyFeedFreshness marks overdue live feeds as stale and preserves disconnected status', () => {
  const now = Date.parse('2026-12-11T12:00:30.000Z');
  assert.equal(classifyFeedFreshness('live', '2026-12-11T12:00:25.000Z', now, 20_000), 'live');
  assert.equal(classifyFeedFreshness('live', '2026-12-11T11:59:50.000Z', now, 20_000), 'stale');
  assert.equal(classifyFeedFreshness('disconnected', '2026-12-11T12:00:29.000Z', now, 20_000), 'disconnected');
});
