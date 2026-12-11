import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMultiIndicatorAnalysis } from './analysisEngine';
import { generateAnalysisReply } from './analysisChat';
import type { Candle, MarketQuote } from '../types/market';

function makeCandles(count: number): Candle[] {
  const base = Date.UTC(2026, 0, 1, 0, 0, 0) / 1000;
  const out: Candle[] = [];
  let p = 3650;
  for (let i = 0; i < count; i += 1) {
    const open = p;
    const close = Number((p + 0.5 + Math.sin(i / 5) * 2).toFixed(2));
    out.push({
      time: base + i * 3600,
      open,
      high: Number((Math.max(open, close) + 3).toFixed(2)),
      low: Number((Math.min(open, close) - 3).toFixed(2)),
      close,
      volume: 1000,
    });
    p = close;
  }
  return out;
}

const SAMPLE_MARKETS: MarketQuote[] = [
  {
    symbol: 'XAUUSD',
    name: 'Gold / US Dollar',
    shortName: 'Gold',
    category: 'metals',
    exchange: 'COMEX / Spot',
    quoteCurrency: 'USD',
    decimals: 2,
    price: 3756.4,
    previousClose: 3745.8,
    open: 3704.9,
    dayHigh: 3763.1,
    dayLow: 3662.3,
    change: 10.6,
    changePercent: 0.28,
    volume: 55000,
    updatedAt: '2026-12-11T12:15:00.000Z',
    feedStatus: 'live',
    delayMinutes: 0,
    provider: 'Yahoo Finance (COMEX)',
  },
  {
    symbol: 'BTCUSD',
    name: 'Bitcoin / US Dollar',
    shortName: 'Bitcoin',
    category: 'crypto',
    exchange: 'Binance / Spot',
    quoteCurrency: 'USD',
    decimals: 2,
    price: 46860.85,
    previousClose: 48200.0,
    open: 48180.0,
    dayHigh: 48823.55,
    dayLow: 46211.53,
    change: -1339.15,
    changePercent: -2.78,
    volume: 22400,
    updatedAt: '2026-12-11T12:15:00.000Z',
    feedStatus: 'live',
    delayMinutes: 0,
    provider: 'Binance WebSocket',
  },
];

test('generateAnalysisReply reports verified EMA 200 and Market Bias with ANALYSIS ONLY disclaimer', () => {
  const candles = makeCandles(220);
  const analysis = evaluateMultiIndicatorAnalysis({
    candles,
    decimals: 2,
    feedStatus: 'live',
    provider: 'Yahoo Finance (COMEX)',
  });

  const reply = generateAnalysisReply('What is the EMA 200 trend?', {
    selectedSymbol: 'XAUUSD',
    timeframe: '1h',
    decimals: 2,
    markets: SAMPLE_MARKETS,
    candleData: null,
    analysis,
  });

  assert.ok(reply.text.includes('EMA 200'));
  assert.ok(reply.text.includes('ANALYSIS ONLY — NO TRADING'));
  assert.ok(!/\b(Buy|Sell|EMA 20|EMA 50)\b/i.test(reply.text));
});

test('generateAnalysisReply refuses trade execution requests cleanly without Buy/Sell directives', () => {
  const candles = makeCandles(220);
  const analysis = evaluateMultiIndicatorAnalysis({
    candles,
    decimals: 2,
    feedStatus: 'live',
    provider: 'Yahoo Finance (COMEX)',
  });

  const reply = generateAnalysisReply('Should I buy XAUUSD right now?', {
    selectedSymbol: 'XAUUSD',
    timeframe: '1h',
    decimals: 2,
    markets: SAMPLE_MARKETS,
    candleData: null,
    analysis,
  });

  assert.ok(reply.text.includes('strictly a market analysis platform'));
  assert.ok(reply.text.includes('ANALYSIS ONLY — NO TRADING'));
  assert.ok(!/\b(Buy|Sell)\b/i.test(reply.text));
});

test('generateAnalysisReply returns live snapshot for other mentioned instruments like BTCUSD', () => {
  const candles = makeCandles(220);
  const analysis = evaluateMultiIndicatorAnalysis({
    candles,
    decimals: 2,
    feedStatus: 'live',
    provider: 'Yahoo Finance (COMEX)',
  });

  const reply = generateAnalysisReply('Give me live BTCUSD snapshot', {
    selectedSymbol: 'XAUUSD',
    timeframe: '1h',
    decimals: 2,
    markets: SAMPLE_MARKETS,
    candleData: null,
    analysis,
  });

  assert.equal(reply.symbolTag, 'BTCUSD');
  assert.ok(reply.text.includes('46,860.85'));
  assert.ok(reply.text.includes('Binance WebSocket'));
});
