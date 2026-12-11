import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectOrderBlocks,
  detectPowerOfThree,
  detectWickRejections,
} from './smartMoney.ts';
import type { Candle } from '../types/market.ts';

test('detectOrderBlocks detects a bullish order block preceding strong bullish displacement', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 12; i += 1) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 2700,
      high: 2703,
      low: 2698,
      close: 2701,
      volume: 100,
    });
  }
  // Bearish OB candle
  candles.push({
    time: 1700000000 + 12 * 3600,
    open: 2701,
    high: 2702,
    low: 2696,
    close: 2697,
    volume: 150,
  });
  // Strong bullish displacement candle
  candles.push({
    time: 1700000000 + 13 * 3600,
    open: 2697,
    high: 2716,
    low: 2696.5,
    close: 2715,
    volume: 400,
  });
  // Follow-through candle
  candles.push({
    time: 1700000000 + 14 * 3600,
    open: 2715,
    high: 2722,
    low: 2712,
    close: 2720,
    volume: 250,
  });

  const blocks = detectOrderBlocks(candles);
  assert.ok(blocks.length >= 1, 'Expected at least one detected order block');
  assert.equal(blocks[blocks.length - 1].type, 'bullish');
  assert.equal(blocks[blocks.length - 1].bottom, 2696);
});

test('detectWickRejections identifies upper and lower liquidity sweep wicks', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 8; i += 1) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 2700,
      high: 2704,
      low: 2698,
      close: 2702,
      volume: 100,
    });
  }
  // Strong lower wick rejection
  candles.push({
    time: 1700000000 + 8 * 3600,
    open: 2701,
    high: 2702.5,
    low: 2688,
    close: 2702,
    volume: 220,
  });
  // Strong upper wick rejection
  candles.push({
    time: 1700000000 + 9 * 3600,
    open: 2702,
    high: 2718,
    low: 2700.5,
    close: 2701,
    volume: 240,
  });

  const wicks = detectWickRejections(candles);
  assert.ok(wicks.some((w) => w.type === 'lower_rejection'));
  assert.ok(wicks.some((w) => w.type === 'upper_rejection'));
});

test('detectPowerOfThree classifies Accumulation, Manipulation, and Distribution phases', () => {
  const candles: Candle[] = [];
  // Accumulation range: 2700-2705
  for (let i = 0; i < 12; i += 1) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 2701,
      high: 2705,
      low: 2700,
      close: 2703,
      volume: 100,
    });
  }
  // Manipulation sweep below 2700
  for (let i = 12; i < 20; i += 1) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 2700,
      high: 2702,
      low: 2690,
      close: 2701,
      volume: 200,
    });
  }
  // Distribution rally above accumulation
  for (let i = 20; i < 32; i += 1) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 2705 + (i - 20) * 2,
      high: 2708 + (i - 20) * 2,
      low: 2704 + (i - 20) * 2,
      close: 2707 + (i - 20) * 2,
      volume: 250,
    });
  }

  const po3 = detectPowerOfThree(candles);
  assert.equal(po3.phases.length, 3);
  assert.equal(po3.phases[0].phase, 'Accumulation');
  assert.equal(po3.phases[1].phase, 'Manipulation');
  assert.equal(po3.phases[2].phase, 'Distribution');
  assert.equal(po3.sessionBias, 'UP');
});
