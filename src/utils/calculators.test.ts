import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLotSize,
  calculatePipValue,
  calculatePositionSize,
  calculateRiskReward,
} from './calculators';
import { INSTRUMENT_MAP } from '../data/instruments';

const xau = INSTRUMENT_MAP.get('XAUUSD')!;
const eurusd = INSTRUMENT_MAP.get('EURUSD')!;
const usdjpy = INSTRUMENT_MAP.get('USDJPY')!;

test('calculatePipValue computes exact pip value for XAUUSD, EURUSD, and USDJPY', () => {
  const goldPip = calculatePipValue({
    instrument: xau,
    lots: 1,
    pips: 25,
    currentPrice: 2700,
  });
  assert.ok(goldPip !== null);
  assert.equal(Number(goldPip.pipValuePerLot.toFixed(2)), 10);
  assert.equal(Number(goldPip.totalMoveValue.toFixed(2)), 250);

  const fxPip = calculatePipValue({
    instrument: eurusd,
    lots: 0.5,
    pips: 40,
    currentPrice: 1.08,
  });
  assert.ok(fxPip !== null);
  assert.equal(Number(fxPip.pipValuePerLot.toFixed(2)), 10);
  assert.equal(Number(fxPip.pipValueForLots.toFixed(2)), 5);
  assert.equal(Number(fxPip.totalMoveValue.toFixed(2)), 200);

  const jpyPip = calculatePipValue({
    instrument: usdjpy,
    lots: 1,
    pips: 10,
    currentPrice: 150,
  });
  assert.ok(jpyPip !== null);
  assert.equal(Number(jpyPip.pipValuePerLot.toFixed(2)), 6.67);
});

test('calculateLotSize computes standard, mini, and micro lots accurately', () => {
  const result = calculateLotSize({
    instrument: eurusd,
    accountBalance: 10000,
    riskPercent: 1,
    stopLossPips: 20,
    currentPrice: 1.08,
  });
  assert.ok(result !== null);
  assert.equal(result.riskAmount, 100);
  assert.equal(Number(result.standardLots.toFixed(2)), 0.5);
  assert.equal(Number(result.miniLots.toFixed(2)), 5);
  assert.equal(Number(result.microLots.toFixed(2)), 50);
});

test('calculatePositionSize determines units, direction, and leverage', () => {
  const res = calculatePositionSize({
    accountBalance: 25000,
    riskPercent: 2,
    entryPrice: 2700,
    stopLossPrice: 2680,
  });
  assert.ok(res !== null);
  assert.equal(res.riskAmount, 500);
  assert.equal(res.stopDistance, 20);
  assert.equal(res.units, 25);
  assert.equal(res.direction, 'Long');
  assert.equal(res.notionalValue, 67500);
});

test('calculateRiskReward computes R:R ratio and break-even win rate, and flags invalid stops', () => {
  const longSetup = calculateRiskReward({
    direction: 'long',
    entryPrice: 2700,
    stopLossPrice: 2680,
    takeProfitPrice: 2760,
    units: 10,
  });
  assert.ok(longSetup !== null);
  assert.equal(longSetup.isValidSetup, true);
  assert.equal(longSetup.ratio, 3);
  assert.equal(longSetup.potentialLoss, 200);
  assert.equal(longSetup.potentialProfit, 600);
  assert.equal(longSetup.breakEvenWinRate, 25);

  const invalidSetup = calculateRiskReward({
    direction: 'long',
    entryPrice: 2700,
    stopLossPrice: 2710,
    takeProfitPrice: 2750,
    units: 10,
  });
  assert.ok(invalidSetup !== null);
  assert.equal(invalidSetup.isValidSetup, false);
});
