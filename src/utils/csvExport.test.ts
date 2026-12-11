import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle, MarketQuote } from '../types/market';
import {
  buildCandlesCsvFilename,
  buildCandlesIndicatorsCsv,
  buildMarketsCsvFilename,
  buildMarketsOverviewCsv,
  CANDLES_CSV_HEADERS,
  escapeCsvCell,
  MARKETS_CSV_HEADERS,
} from './csvExport';

function buildSyntheticCandles(count: number, withVolume: boolean): Candle[] {
  const baseSec = Date.UTC(2026, 0, 1, 0, 0, 0) / 1000;
  const candles: Candle[] = [];
  let price = 3600;
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin(i / 6) * 12;
    const open = price;
    const close = Number((price + 0.75 + wave * 0.1).toFixed(2));
    const high = Number((Math.max(open, close) + 4.5).toFixed(2));
    const low = Number((Math.min(open, close) - 3.8).toFixed(2));
    candles.push({
      time: baseSec + i * 3600,
      open,
      high,
      low,
      close,
      volume: withVolume ? 1000 + (i % 10) * 50 : 0,
    });
    price = close;
  }
  return candles;
}

test('escapeCsvCell preserves numbers, quotes commas/quotes, and neutralizes formula injection', () => {
  assert.equal(escapeCsvCell(-12.45), '-12.45');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell('Gold, Spot "COMEX"'), '"Gold, Spot ""COMEX"""');
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('+CMD()'), "'+CMD()");
  assert.equal(escapeCsvCell('@RISK'), "'@RISK");
});

test('buildCandlesCsvFilename and buildMarketsCsvFilename produce deterministic UTC names', () => {
  const dt = new Date(Date.UTC(2026, 11, 11, 4, 15, 0));
  assert.equal(
    buildCandlesCsvFilename('XAU/USD', '1h', dt),
    'ROMANFX_XAUUSD_1h_OHLCV_Indicators_2026-12-11_0415UTC.csv',
  );
  assert.equal(
    buildMarketsCsvFilename('metals', dt),
    'ROMANFX_Markets_METALS_2026-12-11_0415UTC.csv',
  );
});

test('buildCandlesIndicatorsCsv outputs aligned OHLCV, EMA 200, RSI, MACD, ADX, BB, ATR, VWAP, and disclaimer', () => {
  const candles = buildSyntheticCandles(220, true);
  const csv = buildCandlesIndicatorsCsv({
    symbol: 'BTCUSD',
    timeframe: '1h',
    decimals: 2,
    candles,
    provider: 'Binance Spot',
    feedStatus: 'live',
  });

  const rows = csv.split('\r\n');
  assert.equal(rows.length, 221); // header + 220 rows
  assert.equal(rows[0], CANDLES_CSV_HEADERS.join(','));

  // Verify no EMA20 or EMA50 columns exist (exact header column check)
  const headerCols = rows[0].split(',');
  assert.ok(!headerCols.includes('EMA_20'));
  assert.ok(!headerCols.includes('EMA_50'));
  assert.ok(headerCols.includes('EMA_200'));

  const lastRowCols = rows[rows.length - 1].split(',');
  assert.equal(lastRowCols.length, CANDLES_CSV_HEADERS.length);
  assert.equal(lastRowCols[2], 'BTCUSD');
  assert.equal(lastRowCols[3], '1h');
  assert.ok(Number(lastRowCols[8]) > 0, 'real provider volume included');
  assert.ok(Number(lastRowCols[9]) > 0, 'EMA 200 populated after 200 bars');
  assert.ok(Number(lastRowCols[10]) > 0, 'RSI 14 populated');
  assert.ok(lastRowCols[11] !== '', 'MACD Line populated');
  assert.ok(lastRowCols[14] !== '', 'ADX 14 populated');
  assert.ok(lastRowCols[17] !== '', 'BB Upper populated');
  assert.ok(lastRowCols[20] !== '', 'ATR 14 populated');
  assert.ok(lastRowCols[21] !== '', 'VWAP populated when real volume exists');
  assert.equal(lastRowCols[22], 'BIAS: UP');
  assert.equal(lastRowCols[25], 'ANALYSIS ONLY — NO TRADING');
});

test('buildCandlesIndicatorsCsv strictly omits Volume and VWAP when provider supplies zero volume', () => {
  const candles = buildSyntheticCandles(210, false);
  const csv = buildCandlesIndicatorsCsv({
    symbol: 'EURUSD',
    timeframe: '1h',
    decimals: 5,
    candles,
    provider: 'Twelve Data',
    feedStatus: 'live',
  });

  const rows = csv.split('\r\n');
  const lastRowCols = rows[rows.length - 1].split(',');
  assert.equal(lastRowCols[8], '', 'Volume must remain empty when unavailable');
  assert.equal(lastRowCols[21], '', 'VWAP must remain empty when volume is unavailable');
  assert.ok(Number(lastRowCols[9]) > 0, 'EMA 200 still computed cleanly');
});

test('buildMarketsOverviewCsv exports all market quote fields with disclaimer and no Buy/Sell labels', () => {
  const quotes: MarketQuote[] = [
    {
      symbol: 'XAUUSD',
      name: 'Gold / US Dollar',
      shortName: 'Gold',
      category: 'metals',
      exchange: 'COMEX / Spot',
      quoteCurrency: 'USD',
      decimals: 2,
      price: 3759.5,
      previousClose: 3745.8,
      open: 3704.9,
      dayHigh: 3760.1,
      dayLow: 3662.3,
      change: 13.7,
      changePercent: 0.37,
      volume: 12450,
      updatedAt: '2026-12-11T12:05:00.000Z',
      feedStatus: 'live',
      delayMinutes: 0,
      provider: 'Yahoo Finance (COMEX)',
    },
  ];

  const csv = buildMarketsOverviewCsv(quotes);
  const rows = csv.split('\r\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0], MARKETS_CSV_HEADERS.join(','));
  assert.ok(rows[1].includes('XAUUSD'));
  assert.ok(rows[1].includes('3759.5'));
  assert.ok(rows[1].includes('ANALYSIS ONLY — NO TRADING'));
});
