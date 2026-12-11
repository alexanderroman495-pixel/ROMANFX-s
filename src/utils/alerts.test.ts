import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateClientAlerts,
  toggleWatchlistSymbol,
  validateAlertInput,
} from './alerts';
import type { MarketQuote, PriceAlert } from '../types/market';

const sampleQuote: MarketQuote = {
  symbol: 'XAUUSD',
  name: 'Gold / US Dollar',
  shortName: 'Gold',
  category: 'metals',
  exchange: 'COMEX',
  quoteCurrency: 'USD',
  decimals: 2,
  price: 2705.5,
  previousClose: 2680,
  open: 2682,
  dayHigh: 2710,
  dayLow: 2675,
  change: 25.5,
  changePercent: 0.95,
  volume: 145000,
  updatedAt: '2026-12-11T09:00:00.000Z',
  feedStatus: 'live',
  delayMinutes: 0,
  provider: 'Yahoo Finance',
};

const disconnectedQuote: MarketQuote = {
  ...sampleQuote,
  symbol: 'EURUSD',
  price: null,
  change: null,
  changePercent: null,
  feedStatus: 'disconnected',
  provider: 'Disconnected',
};

test('validateAlertInput rejects empty, non-numeric, and non-positive prices', () => {
  assert.equal(validateAlertInput('XAUUSD', 'above', '', 2).valid, false);
  assert.equal(validateAlertInput('XAUUSD', 'above', '-10', 2).valid, false);
  assert.equal(validateAlertInput('XAUUSD', 'below', 'abc', 2).valid, false);

  const ok = validateAlertInput('XAUUSD', 'above', '2720.456', 2);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedPrice, 2720.46);
});

test('evaluateClientAlerts triggers crossing alerts and ignores paused or disconnected quotes', () => {
  const alerts: PriceAlert[] = [
    {
      id: 'a1',
      symbol: 'XAUUSD',
      condition: 'above',
      targetPrice: 2700,
      note: 'Breakout',
      status: 'active',
      createdAt: '2026-12-11T08:00:00.000Z',
    },
    {
      id: 'a2',
      symbol: 'XAUUSD',
      condition: 'below',
      targetPrice: 2650,
      note: 'Support',
      status: 'active',
      createdAt: '2026-12-11T08:00:00.000Z',
    },
    {
      id: 'a3',
      symbol: 'XAUUSD',
      condition: 'above',
      targetPrice: 2600,
      note: 'Paused test',
      status: 'paused',
      createdAt: '2026-12-11T08:00:00.000Z',
    },
    {
      id: 'a4',
      symbol: 'EURUSD',
      condition: 'below',
      targetPrice: 1.1,
      note: 'Disconnected symbol',
      status: 'active',
      createdAt: '2026-12-11T08:00:00.000Z',
    },
  ];

  const { updated, newlyTriggered } = evaluateClientAlerts(
    alerts,
    [sampleQuote, disconnectedQuote],
    '2026-12-11T09:01:00.000Z',
  );

  assert.equal(newlyTriggered.length, 1);
  assert.equal(newlyTriggered[0].id, 'a1');
  assert.equal(updated[0].status, 'triggered');
  assert.equal(updated[0].triggeredPrice, 2705.5);
  assert.equal(updated[1].status, 'active');
  assert.equal(updated[2].status, 'paused');
  assert.equal(updated[3].status, 'active');
});

test('toggleWatchlistSymbol adds and removes symbols cleanly', () => {
  const added = toggleWatchlistSymbol(['XAUUSD'], 'eurusd');
  assert.deepEqual(added, ['EURUSD', 'XAUUSD']);

  const removed = toggleWatchlistSymbol(added, 'XAUUSD');
  assert.deepEqual(removed, ['EURUSD']);
});
