import type { InstrumentDefinition } from '../types/market';

export interface PipCalculationInput {
  instrument: InstrumentDefinition;
  lots: number;
  pips: number;
  currentPrice: number;
}

export interface PipCalculationResult {
  pipValuePerLot: number;
  pipValueForLots: number;
  totalMoveValue: number;
  units: number;
}

export function calculatePipValue(input: PipCalculationInput): PipCalculationResult | null {
  const { instrument, lots, pips, currentPrice } = input;
  if (
    !Number.isFinite(lots) ||
    lots <= 0 ||
    !Number.isFinite(pips) ||
    pips < 0 ||
    !Number.isFinite(currentPrice) ||
    currentPrice <= 0
  ) {
    return null;
  }

  const units = lots * instrument.contractSize;
  let pipValuePerUnit = instrument.pipSize;

  // Convert quote-currency pip value back to USD when quote currency is not USD
  if (instrument.quoteCurrency !== 'USD') {
    pipValuePerUnit = instrument.pipSize / currentPrice;
  }

  const pipValuePerLot = pipValuePerUnit * instrument.contractSize;
  const pipValueForLots = pipValuePerLot * lots;
  const totalMoveValue = pipValueForLots * pips;

  return {
    pipValuePerLot,
    pipValueForLots,
    totalMoveValue,
    units,
  };
}

export interface LotSizeInput {
  instrument: InstrumentDefinition;
  accountBalance: number;
  riskPercent: number;
  stopLossPips: number;
  currentPrice: number;
}

export interface LotSizeResult {
  riskAmount: number;
  pipValuePerStandardLot: number;
  standardLots: number;
  miniLots: number;
  microLots: number;
  units: number;
}

export function calculateLotSize(input: LotSizeInput): LotSizeResult | null {
  const { instrument, accountBalance, riskPercent, stopLossPips, currentPrice } = input;
  if (
    !Number.isFinite(accountBalance) ||
    accountBalance <= 0 ||
    !Number.isFinite(riskPercent) ||
    riskPercent <= 0 ||
    riskPercent > 100 ||
    !Number.isFinite(stopLossPips) ||
    stopLossPips <= 0 ||
    !Number.isFinite(currentPrice) ||
    currentPrice <= 0
  ) {
    return null;
  }

  const riskAmount = accountBalance * (riskPercent / 100);
  const pipInfo = calculatePipValue({ instrument, lots: 1, pips: 1, currentPrice });
  if (!pipInfo || pipInfo.pipValuePerLot <= 0) return null;

  const standardLots = riskAmount / (stopLossPips * pipInfo.pipValuePerLot);
  return {
    riskAmount,
    pipValuePerStandardLot: pipInfo.pipValuePerLot,
    standardLots,
    miniLots: standardLots * 10,
    microLots: standardLots * 100,
    units: standardLots * instrument.contractSize,
  };
}

export interface PositionSizeInput {
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLossPrice: number;
}

export interface PositionSizeResult {
  riskAmount: number;
  stopDistance: number;
  stopDistancePercent: number;
  units: number;
  notionalValue: number;
  effectiveLeverage: number;
  direction: 'Long' | 'Short';
}

export function calculatePositionSize(input: PositionSizeInput): PositionSizeResult | null {
  const { accountBalance, riskPercent, entryPrice, stopLossPrice } = input;
  if (
    !Number.isFinite(accountBalance) ||
    accountBalance <= 0 ||
    !Number.isFinite(riskPercent) ||
    riskPercent <= 0 ||
    riskPercent > 100 ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0 ||
    entryPrice === stopLossPrice
  ) {
    return null;
  }

  const riskAmount = accountBalance * (riskPercent / 100);
  const stopDistance = Math.abs(entryPrice - stopLossPrice);
  const stopDistancePercent = (stopDistance / entryPrice) * 100;
  const units = riskAmount / stopDistance;
  const notionalValue = units * entryPrice;
  const effectiveLeverage = notionalValue / accountBalance;
  const direction = entryPrice > stopLossPrice ? 'Long' : 'Short';

  return {
    riskAmount,
    stopDistance,
    stopDistancePercent,
    units,
    notionalValue,
    effectiveLeverage,
    direction,
  };
}

export interface RiskRewardInput {
  direction: 'long' | 'short';
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  units: number;
}

export interface RiskRewardResult {
  riskDistance: number;
  rewardDistance: number;
  ratio: number;
  potentialLoss: number;
  potentialProfit: number;
  breakEvenWinRate: number;
  isValidSetup: boolean;
}

export function calculateRiskReward(input: RiskRewardInput): RiskRewardResult | null {
  const { direction, entryPrice, stopLossPrice, takeProfitPrice, units } = input;
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0 ||
    !Number.isFinite(takeProfitPrice) ||
    takeProfitPrice <= 0 ||
    !Number.isFinite(units) ||
    units <= 0
  ) {
    return null;
  }

  const riskDistance =
    direction === 'long' ? entryPrice - stopLossPrice : stopLossPrice - entryPrice;
  const rewardDistance =
    direction === 'long' ? takeProfitPrice - entryPrice : entryPrice - takeProfitPrice;

  if (riskDistance <= 0 || rewardDistance <= 0) {
    return {
      riskDistance,
      rewardDistance,
      ratio: 0,
      potentialLoss: 0,
      potentialProfit: 0,
      breakEvenWinRate: 100,
      isValidSetup: false,
    };
  }

  const ratio = rewardDistance / riskDistance;
  const potentialLoss = riskDistance * units;
  const potentialProfit = rewardDistance * units;
  const breakEvenWinRate = (1 / (1 + ratio)) * 100;

  return {
    riskDistance,
    rewardDistance,
    ratio,
    potentialLoss,
    potentialProfit,
    breakEvenWinRate,
    isValidSetup: true,
  };
}
