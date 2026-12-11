import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMarketSentiment } from './sentiment.ts';
import type { Candle, MarketQuote } from '../types/market.ts';

function buildSeries(count: number, start: number, step: number): Candle[] {
  const out: Candle[] = [];
  let price = start;
  for (let i = 0; i < count; i += 1) {
    const open = price;
    const close = price + step;
    const high = Math.max(open, close) + Math.abs(step) * 0.3;
    const low = Math.min(open, close) - Math.abs(step) * 0.3;
    out.push({
      time: 1700000000 + i * 3600,
      open,
      high,
      low,
      close,
      volume: 1000 + i * 15,
    });
    price = close;
  }
  return out;
}

const baseQuote: MarketQuote = {
  symbol: 'XAUUSD',
  name: 'Gold / US Dollar',
  shortName: 'Gold',
  category: 'metals',
  exchange: 'COMEX / Spot',
  quoteCurrency: 'USD',
  decimals: 2,
  price: 2750,
  previousClose: 2700,
  open: 2705,
  dayHigh: 2755,
  dayLow: 2698,
  change: 50,
  changePercent: 1.85,
  volume: 120000,
  updatedAt: '2026-12-11T10:00:00.000Z',
  feedStatus: 'live',
  delayMinutes: 0,
  provider: 'Yahoo Finance (COMEX)',
};

test('calculateMarketSentiment returns unavailable neutral state when no live data exists', () => {
  const res = calculateMarketSentiment([], null);
  assert.equal(res.isAvailable, false);
  assert.equal(res.bullishPercent, 50);
  assert.equal(res.bearishPercent, 50);
  assert.equal(res.biasLabel, 'Unavailable');
});

test('calculateMarketSentiment produces strong bullish reading on sustained uptrend and positive session', () => {
  const candles = buildSeries(220, 2000, 3.5);
  const res = calculateMarketSentiment(candles, baseQuote);
  assert.equal(res.isAvailable, true);
  assert.equal(res.bullishPercent + res.bearishPercent, 100);
  assert.ok(res.bullishPercent >= 70, `Expected strong bullish >= 70, got ${res.bullishPercent}`);
  assert.equal(res.biasLabel, 'Strong Bullish');
  assert.equal(res.signals.trend, 'Bullish');
  assert.equal(res.signals.momentum, 'Bullish');
  assert.equal(res.signals.session, 'Bullish');
});

test('calculateMarketSentiment produces strong bearish reading on sustained downtrend and negative session', () => {
  const candles = buildSeries(220, 3400, -3.5);
  const bearishQuote: MarketQuote = {
    ...baseQuote,
    price: 2630,
    previousClose: 2700,
    dayHigh: 2705,
    dayLow: 2628,
    change: -70,
    changePercent: -2.59,
  };
  const res = calculateMarketSentiment(candles, bearishQuote);
  assert.equal(res.isAvailable, true);
  assert.equal(res.bullishPercent + res.bearishPercent, 100);
  assert.ok(res.bearishPercent >= 70, `Expected strong bearish >= 70, got ${res.bearishPercent}`);
  assert.equal(res.biasLabel, 'Strong Bearish');
  assert.equal(res.signals.trend, 'Bearish');
  assert.equal(res.signals.momentum, 'Bearish');
  assert.equal(res.signals.session, 'Bearish');
});

test('calculateMarketSentiment stays bounded within [5, 95] and always sums to 100', () => {
  const quoteOnly: MarketQuote = {
    ...baseQuote,
    changePercent: 12,
    price: 2755,
    dayHigh: 2755,
    dayLow: 2600,
  };
  const res = calculateMarketSentiment([], quoteOnly);
  assert.equal(res.isAvailable, true);
  assert.ok(res.bullishPercent >= 5 && res.bullishPercent <= 95);
  assert.equal(res.bullishPercent + res.bearishPercent, 100);
});
