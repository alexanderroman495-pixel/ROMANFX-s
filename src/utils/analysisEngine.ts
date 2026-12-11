import type { Candle, FeedStatus, MarketBiasState, TechnicalSummary } from '../types/market';
import { computeTechnicalSummary } from './indicators';
import {
  detectLiquidityLevels,
  detectMarketStructure,
  detectOrderBlocks,
  detectPowerOfThree,
  detectSupportResistance,
  detectWickRejections,
  type LiquidityLevel,
  type MarketStructureAnalysis,
  type OrderBlockZone,
  type PowerOfThreeAnalysis,
  type SupportResistanceLevel,
  type WickRejectionSignal,
} from './smartMoney';
import { formatCompactVolume, formatPrice, formatSignedChange, formatSignedPercent } from './formatters';

export type IndicatorCondition =
  | 'Bullish'
  | 'Bearish'
  | 'Neutral'
  | 'Non-Directional'
  | 'Insufficient Data';

export interface IndicatorCardReport {
  id:
    | 'ema200'
    | 'rsi14'
    | 'macd'
    | 'adx14'
    | 'bollinger'
    | 'atr14'
    | 'vwap'
    | 'volume';
  name: string;
  shortName: string;
  valueText: string;
  secondaryText: string;
  condition: IndicatorCondition;
  interpretation: string;
  measures: string;
  education: string;
  warning: string | null;
}

export interface MultiIndicatorAnalysis {
  summary: TechnicalSummary;
  orderBlocks: OrderBlockZone[];
  wickRejections: WickRejectionSignal[];
  powerOfThree: PowerOfThreeAnalysis;
  supportResistance: SupportResistanceLevel[];
  marketStructure: MarketStructureAnalysis;
  liquidityLevels: LiquidityLevel[];

  // Required Multi-Indicator Dashboard Dimensions
  marketBias: MarketBiasState;
  trendDirectionText: string;
  trendStrength: 'Strong Trend' | 'Moderate Trend' | 'Weak / Ranging' | 'Insufficient Data';
  momentumStatus:
    | 'Bullish Momentum'
    | 'Bearish Momentum'
    | 'Overbought Momentum'
    | 'Oversold Momentum'
    | 'Mixed Momentum'
    | 'Neutral / Flat'
    | 'Insufficient Data';
  volatilityStatus:
    | 'Volatility Expansion'
    | 'Normal Volatility'
    | 'Low Volatility / Squeeze'
    | 'Insufficient Data';
  indicatorAgreement: 'ALIGNED UP' | 'ALIGNED DOWN' | 'MIXED SIGNALS' | 'NOT CONFIRMED';
  indicatorAgreementDetail: string;
  conflictingIndicators: string[];
  marketCondition:
    | 'Trending Up'
    | 'Trending Down'
    | 'Ranging / Consolidation'
    | 'High-Volatility Transition'
    | 'Mixed / Unconfirmed'
    | 'Insufficient Data';
  analysisConfidence: {
    status: 'CONFIRMED ALIGNMENT' | 'MODERATE ALIGNMENT' | 'MIXED SIGNALS' | 'NOT CONFIRMED';
    agreementRatioPercent: number | null;
    bullishCount: number;
    bearishCount: number;
    neutralCount: number;
    totalDirectional: number;
    methodology: string;
  };
  dataQuality: {
    status: 'Verified Live' | 'Delayed Feed' | 'Stale Feed' | 'Incomplete History' | 'Disconnected';
    candleCount: number;
    provider: string;
    volumeAvailable: boolean;
    notes: string[];
  };
  nearestSupport: number | null;
  nearestResistance: number | null;
  indicators: IndicatorCardReport[];
}

const NO_GUARANTEE_NOTE = 'No indicator guarantees future price movements.';

export function evaluateMultiIndicatorAnalysis(params: {
  candles: Candle[];
  decimals: number;
  feedStatus: FeedStatus;
  provider?: string;
}): MultiIndicatorAnalysis {
  const { candles, decimals, feedStatus, provider = 'Market Feed' } = params;

  const summary = computeTechnicalSummary(candles);
  const orderBlocks = detectOrderBlocks(candles, 4);
  const wickRejections = detectWickRejections(candles, 18);
  const powerOfThree = detectPowerOfThree(candles);
  const supportResistance = detectSupportResistance(candles, 2);
  const marketStructure = detectMarketStructure(candles, 4);
  const liquidityLevels = detectLiquidityLevels(candles);

  const currentPrice = summary.currentPrice;
  const nearestSupport =
    supportResistance.find((l) => l.role === 'support')?.price ?? summary.pivots?.s1 ?? null;
  const nearestResistance =
    supportResistance.find((l) => l.role === 'resistance')?.price ?? summary.pivots?.r1 ?? null;

  // 1. EMA 200 Card
  const ema200Condition: IndicatorCondition =
    summary.ema200 === null
      ? 'Insufficient Data'
      : summary.marketBias === 'BIAS: UP'
        ? 'Bullish'
        : summary.marketBias === 'BIAS: DOWN'
          ? 'Bearish'
          : 'Neutral';

  const ema200Card: IndicatorCardReport = {
    id: 'ema200',
    name: 'EMA 200',
    shortName: 'EMA 200',
    valueText: summary.ema200 !== null ? formatPrice(summary.ema200, decimals) : 'Insufficient data',
    secondaryText:
      summary.priceDiffFromEma200 !== null && summary.priceDiffPercentFromEma200 !== null
        ? `${formatSignedChange(summary.priceDiffFromEma200, decimals)} (${formatSignedPercent(summary.priceDiffPercentFromEma200)})`
        : `${candles.length} / 200 bars`,
    condition: ema200Condition,
    interpretation:
      summary.ema200 === null
        ? `Requires at least 200 historical candles to calculate EMA 200 (currently ${candles.length}).`
        : summary.marketBias === 'BIAS: UP'
          ? `Price is above EMA 200 (${formatSignedPercent(summary.priceDiffPercentFromEma200 ?? 0)}), indicating a bullish trend context.`
          : summary.marketBias === 'BIAS: DOWN'
            ? `Price is below EMA 200 (${formatSignedPercent(summary.priceDiffPercentFromEma200 ?? 0)}), indicating a bearish trend context.`
            : 'Price is trading right on EMA 200, indicating a neutral equilibrium zone.',
    measures: 'Long-term directional trend baseline using an exponential 200-period moving average of closes.',
    education: `Price above EMA 200 = bullish trend context. Price below EMA 200 = bearish trend context. ${NO_GUARANTEE_NOTE}`,
    warning:
      summary.ema200 === null
        ? `Insufficient candle history (${candles.length}/200 bars). Switch timeframe or wait for full history.`
        : null,
  };

  // 2. RSI 14 Card
  const rsiCondition: IndicatorCondition =
    summary.rsi14 === null
      ? 'Insufficient Data'
      : summary.rsi14 >= 70
        ? 'Neutral'
        : summary.rsi14 <= 30
          ? 'Neutral'
          : summary.rsi14 >= 55
            ? 'Bullish'
            : summary.rsi14 <= 45
              ? 'Bearish'
              : 'Neutral';

  const rsiCard: IndicatorCardReport = {
    id: 'rsi14',
    name: 'RSI (14)',
    shortName: 'RSI 14',
    valueText: summary.rsi14 !== null ? summary.rsi14.toFixed(1) : 'Insufficient data',
    secondaryText: summary.rsi14 !== null ? summary.rsiState : `${candles.length} / 15 bars`,
    condition: rsiCondition,
    interpretation:
      summary.rsi14 === null
        ? 'Insufficient candle history to compute 14-period RSI.'
        : summary.rsi14 >= 70
          ? `Overbought momentum zone (${summary.rsi14.toFixed(1)} ≥ 70); upward momentum is stretched.`
          : summary.rsi14 <= 30
            ? `Oversold momentum zone (${summary.rsi14.toFixed(1)} ≤ 30); downward momentum is stretched.`
            : summary.rsi14 >= 55
              ? `Constructive bullish momentum (${summary.rsi14.toFixed(1)}) without overbought extremes.`
              : summary.rsi14 <= 45
                ? `Bearish momentum pressure (${summary.rsi14.toFixed(1)}) without oversold extremes.`
                : `Balanced neutral momentum (${summary.rsi14.toFixed(1)}) near the 50 midpoint.`,
    measures: 'Speed and magnitude of recent price gains versus losses on a 0 to 100 scale.',
    education: `Above 70 = overbought zone. Below 30 = oversold zone. Readings between 45 and 55 reflect balanced momentum. ${NO_GUARANTEE_NOTE}`,
    warning: summary.rsi14 === null ? 'Needs at least 15 candles to calculate RSI (14).' : null,
  };

  // 3. MACD (12,26,9) Card
  const macdDecimals = decimals > 3 ? 5 : 2;
  const macdCondition: IndicatorCondition =
    summary.macdLine === null || summary.macdSignal === null || summary.macdHistogram === null
      ? 'Insufficient Data'
      : summary.macdHistogram > 0
        ? 'Bullish'
        : summary.macdHistogram < 0
          ? 'Bearish'
          : 'Neutral';

  const macdCard: IndicatorCardReport = {
    id: 'macd',
    name: 'MACD (12, 26, 9)',
    shortName: 'MACD',
    valueText:
      summary.macdLine !== null ? summary.macdLine.toFixed(macdDecimals) : 'Insufficient data',
    secondaryText:
      summary.macdSignal !== null && summary.macdHistogram !== null
        ? `Sig ${summary.macdSignal.toFixed(macdDecimals)} · Hist ${summary.macdHistogram >= 0 ? '+' : ''}${summary.macdHistogram.toFixed(macdDecimals)}`
        : `${candles.length} / 35 bars`,
    condition: macdCondition,
    interpretation:
      summary.macdHistogram === null
        ? 'Insufficient candle history to compute MACD (12,26,9).'
        : summary.macdHistogram > 0
          ? 'MACD line is above its Signal line (positive histogram), confirming bullish momentum.'
          : summary.macdHistogram < 0
            ? 'MACD line is below its Signal line (negative histogram), confirming bearish momentum.'
            : 'MACD and Signal lines are converging right at zero crossover.',
    measures: 'Momentum shifts and crossovers between fast (12) and slow (26) exponential moving averages.',
    education: `MACD shows momentum changes and crossovers. Positive histogram = upward momentum bias; negative histogram = downward momentum bias. ${NO_GUARANTEE_NOTE}`,
    warning:
      summary.macdHistogram === null ? 'Needs at least 35 candles to compute MACD signal line.' : null,
  };

  // 4. ADX 14 Card (Measures Trend Strength ONLY — NOT direction!)
  const adxVal = summary.adx14;
  const trendStrength: MultiIndicatorAnalysis['trendStrength'] =
    adxVal === null
      ? 'Insufficient Data'
      : adxVal >= 25
        ? 'Strong Trend'
        : adxVal >= 20
          ? 'Moderate Trend'
          : 'Weak / Ranging';

  const adxCard: IndicatorCardReport = {
    id: 'adx14',
    name: 'ADX (14)',
    shortName: 'ADX 14',
    valueText: adxVal !== null ? adxVal.toFixed(1) : 'Insufficient data',
    secondaryText:
      summary.plusDI !== null && summary.minusDI !== null
        ? `+DI ${summary.plusDI.toFixed(1)} · -DI ${summary.minusDI.toFixed(1)}`
        : `${candles.length} / 28 bars`,
    condition: adxVal === null ? 'Insufficient Data' : 'Non-Directional',
    interpretation:
      adxVal === null
        ? 'Insufficient candle history to calculate ADX (14).'
        : adxVal >= 40
          ? `Very strong directional trend strength (${adxVal.toFixed(1)}).`
          : adxVal >= 25
            ? `Established trend strength (${adxVal.toFixed(1)} ≥ 25).`
            : adxVal >= 20
              ? `Emerging / moderate trend strength (${adxVal.toFixed(1)}).`
              : `Weak trend strength (${adxVal.toFixed(1)} < 20), pointing to ranging or consolidating conditions.`,
    measures: 'Trend strength on a 0–100 scale using smoothed directional movement (+DI and -DI).',
    education: `ADX measures trend strength, NOT direction. Below 20 = weak or ranging market; above 25 = strong trend (either up or down). ${NO_GUARANTEE_NOTE}`,
    warning: adxVal === null ? 'Needs at least 28 candles to compute Wilder ADX (14).' : null,
  };

  // 5. Bollinger Bands (20,2) Card
  const bbUpper = summary.bollingerUpper;
  const bbMid = summary.bollingerMiddle;
  const bbLower = summary.bollingerLower;
  const bbBw = summary.bollingerBandwidthPct;

  let bbCondition: IndicatorCondition = 'Insufficient Data';
  let bbInterpretation = 'Insufficient candle history to compute Bollinger Bands (20, 2).';
  if (bbUpper !== null && bbMid !== null && bbLower !== null && currentPrice !== null) {
    if (currentPrice >= bbUpper) {
      bbCondition = 'Bullish';
      bbInterpretation = 'Price is pressing the upper band, signaling strong upward volatility expansion.';
    } else if (currentPrice <= bbLower) {
      bbCondition = 'Bearish';
      bbInterpretation = 'Price is pressing the lower band, signaling strong downward volatility expansion.';
    } else if (currentPrice > bbMid) {
      bbCondition = 'Bullish';
      bbInterpretation = `Price holds in the upper half above the 20-period mean (bandwidth ${(bbBw ?? 0).toFixed(2)}%).`;
    } else if (currentPrice < bbMid) {
      bbCondition = 'Bearish';
      bbInterpretation = `Price holds in the lower half below the 20-period mean (bandwidth ${(bbBw ?? 0).toFixed(2)}%).`;
    } else {
      bbCondition = 'Neutral';
      bbInterpretation = 'Price sits at the 20-period middle band.';
    }
  }

  const bbCard: IndicatorCardReport = {
    id: 'bollinger',
    name: 'Bollinger Bands (20, 2)',
    shortName: 'BB (20,2)',
    valueText:
      bbUpper !== null && bbLower !== null
        ? `${formatPrice(bbLower, decimals)} – ${formatPrice(bbUpper, decimals)}`
        : 'Insufficient data',
    secondaryText:
      bbMid !== null && bbBw !== null
        ? `Mid ${formatPrice(bbMid, decimals)} · BW ${bbBw.toFixed(2)}%`
        : `${candles.length} / 20 bars`,
    condition: bbCondition,
    interpretation: bbInterpretation,
    measures: 'Price dispersion (±2 standard deviations) around a 20-period simple moving average to identify compression and expansion.',
    education: `Narrow bands indicate volatility compression (squeeze); wide bands indicate price expansion. Upper/lower touches mark stretched volatility, not automatic reversals. ${NO_GUARANTEE_NOTE}`,
    warning: bbMid === null ? 'Needs at least 20 candles to calculate Bollinger Bands.' : null,
  };

  // 6. ATR 14 Card (Measures Volatility ONLY — NOT direction!)
  const atrVal = summary.atr14;
  const atrPct = summary.atrPercent;
  const volatilityStatus: MultiIndicatorAnalysis['volatilityStatus'] =
    atrPct === null && bbBw === null
      ? 'Insufficient Data'
      : (atrPct !== null && atrPct >= 0.75) || (bbBw !== null && bbBw >= 3.2)
        ? 'Volatility Expansion'
        : (atrPct !== null && atrPct <= 0.22) || (bbBw !== null && bbBw <= 0.8)
          ? 'Low Volatility / Squeeze'
          : 'Normal Volatility';

  const atrCard: IndicatorCardReport = {
    id: 'atr14',
    name: 'ATR (14)',
    shortName: 'ATR 14',
    valueText: atrVal !== null ? formatPrice(atrVal, decimals) : 'Insufficient data',
    secondaryText:
      atrPct !== null ? `${atrPct.toFixed(2)}% of price` : `${candles.length} / 15 bars`,
    condition: atrVal === null ? 'Insufficient Data' : 'Non-Directional',
    interpretation:
      atrVal === null
        ? 'Insufficient candle history to calculate ATR (14).'
        : volatilityStatus === 'Volatility Expansion'
          ? `Elevated average bar range (${formatPrice(atrVal, decimals)}, ${atrPct?.toFixed(2)}%), reflecting expanded market volatility.`
          : volatilityStatus === 'Low Volatility / Squeeze'
            ? `Compressed average bar range (${formatPrice(atrVal, decimals)}, ${atrPct?.toFixed(2)}%), reflecting quiet consolidation.`
            : `Moderate bar range (${formatPrice(atrVal, decimals)}, ${atrPct?.toFixed(2)}%) within normal session volatility.`,
    measures: 'Average true range per candle over 14 periods, capturing intraday range and gaps.',
    education: `ATR measures market volatility, NOT price direction. Higher ATR means wider price swings; lower ATR means calmer conditions. ${NO_GUARANTEE_NOTE}`,
    warning: atrVal === null ? 'Needs at least 15 candles to calculate ATR (14).' : null,
  };

  // 7. VWAP Card (Strictly volume-gated!)
  const vwapCondition: IndicatorCondition =
    !summary.hasReliableVolume || summary.vwap === null || currentPrice === null
      ? 'Insufficient Data'
      : currentPrice > summary.vwap * 1.0004
        ? 'Bullish'
        : currentPrice < summary.vwap * 0.9996
          ? 'Bearish'
          : 'Neutral';

  const vwapCard: IndicatorCardReport = {
    id: 'vwap',
    name: 'VWAP (Session)',
    shortName: 'VWAP',
    valueText:
      summary.hasReliableVolume && summary.vwap !== null
        ? formatPrice(summary.vwap, decimals)
        : 'Volume unavailable',
    secondaryText:
      summary.hasReliableVolume && summary.vwap !== null && currentPrice !== null
        ? `${formatSignedPercent(((currentPrice - summary.vwap) / summary.vwap) * 100)} vs VWAP`
        : 'Requires provider volume',
    condition: vwapCondition,
    interpretation:
      !summary.hasReliableVolume || summary.vwap === null || currentPrice === null
        ? 'VWAP is hidden because the upstream data provider did not supply reliable intraday volume for this feed.'
        : currentPrice > summary.vwap
          ? 'Price is above session VWAP, indicating buyers paid above volume-weighted fair value.'
          : currentPrice < summary.vwap
            ? 'Price is below session VWAP, indicating intraday distribution below volume-weighted fair value.'
            : 'Price is trading right at intraday session VWAP.',
    measures: 'Volume-Weighted Average Price anchored to the current UTC trading session.',
    education: `VWAP shows the average price weighted by actual volume during the session. Only displayed when genuine provider volume exists. ${NO_GUARANTEE_NOTE}`,
    warning: !summary.hasReliableVolume
      ? 'Provider supplied zero/missing volume for this instrument. VWAP is strictly disabled rather than fabricated.'
      : null,
  };

  // 8. Volume Analysis Card (Provider-supplied volume ONLY)
  const volRatio = summary.volumeRatio;
  const volumeCard: IndicatorCardReport = {
    id: 'volume',
    name: 'Volume Analysis',
    shortName: 'Volume',
    valueText:
      summary.hasReliableVolume && summary.currentVolume !== null
        ? formatCompactVolume(summary.currentVolume)
        : 'Unavailable',
    secondaryText:
      summary.hasReliableVolume && summary.averageVolume20 !== null && volRatio !== null
        ? `20-bar Avg ${formatCompactVolume(summary.averageVolume20)} (${volRatio.toFixed(2)}x)`
        : 'No provider volume',
    condition: summary.hasReliableVolume ? 'Non-Directional' : 'Insufficient Data',
    interpretation:
      !summary.hasReliableVolume || volRatio === null
        ? 'Actual exchange volume was not supplied by this provider for the selected feed.'
        : volRatio >= 1.35
          ? `Above-average participation (${volRatio.toFixed(2)}x 20-bar mean), confirming active market interest.`
          : volRatio <= 0.65
            ? `Below-average volume (${volRatio.toFixed(2)}x 20-bar mean), suggesting thin participation.`
            : `Normal market participation (${volRatio.toFixed(2)}x 20-bar mean).`,
    measures: 'Actual provider-supplied trading activity per candle compared against its 20-bar average.',
    education: `Rising volume confirms participation behind a move; thin volume weakens conviction. ROMANFX displays actual provider volume only. ${NO_GUARANTEE_NOTE}`,
    warning: !summary.hasReliableVolume
      ? 'No exchange volume returned by the current feed for this symbol/timeframe.'
      : null,
  };

  // Directional Consensus Engine (Transparent & Documented — Zero Invented Probability!)
  const votes: Array<{ name: string; dir: 'UP' | 'DOWN' | 'NEUTRAL' }> = [];

  if (summary.ema200 !== null) {
    votes.push({
      name: 'EMA 200',
      dir:
        summary.marketBias === 'BIAS: UP'
          ? 'UP'
          : summary.marketBias === 'BIAS: DOWN'
            ? 'DOWN'
            : 'NEUTRAL',
    });
  }
  if (summary.macdHistogram !== null) {
    votes.push({
      name: 'MACD (12,26,9)',
      dir: summary.macdBias === 'Bullish' ? 'UP' : summary.macdBias === 'Bearish' ? 'DOWN' : 'NEUTRAL',
    });
  }
  if (summary.rsi14 !== null) {
    votes.push({
      name: 'RSI (14)',
      dir: summary.rsi14 >= 55 ? 'UP' : summary.rsi14 <= 45 ? 'DOWN' : 'NEUTRAL',
    });
  }
  if (marketStructure.latestEvent !== null) {
    votes.push({
      name: `Market Structure (${marketStructure.latestEvent.kind})`,
      dir: marketStructure.latestEvent.direction === 'bullish' ? 'UP' : 'DOWN',
    });
  }
  if (summary.hasReliableVolume && summary.vwap !== null && currentPrice !== null) {
    votes.push({
      name: 'VWAP',
      dir:
        currentPrice > summary.vwap * 1.0004
          ? 'UP'
          : currentPrice < summary.vwap * 0.9996
            ? 'DOWN'
            : 'NEUTRAL',
    });
  }

  const bullishVoters = votes.filter((v) => v.dir === 'UP');
  const bearishVoters = votes.filter((v) => v.dir === 'DOWN');
  const neutralVoters = votes.filter((v) => v.dir === 'NEUTRAL');
  const directionalTotal = bullishVoters.length + bearishVoters.length;

  // Detect Conflicting Signals Explicitly
  const conflictingIndicators: string[] = [];

  if (bullishVoters.length > 0 && bearishVoters.length > 0) {
    conflictingIndicators.push(
      `Directional split: ${bullishVoters.map((v) => v.name).join(', ')} lean UP while ${bearishVoters.map((v) => v.name).join(', ')} lean DOWN.`,
    );
  }
  if (summary.marketBias === 'BIAS: UP' && summary.rsi14 !== null && summary.rsi14 >= 70) {
    conflictingIndicators.push(
      `RSI (14) is Overbought (${summary.rsi14.toFixed(1)}) while price trades above EMA 200 (stretched upside momentum).`,
    );
  }
  if (summary.marketBias === 'BIAS: DOWN' && summary.rsi14 !== null && summary.rsi14 <= 30) {
    conflictingIndicators.push(
      `RSI (14) is Oversold (${summary.rsi14.toFixed(1)}) while price trades below EMA 200 (stretched downside momentum).`,
    );
  }
  if (summary.marketBias !== 'NEUTRAL' && adxVal !== null && adxVal < 20) {
    conflictingIndicators.push(
      `ADX (14) is ${adxVal.toFixed(1)} (< 20), showing weak trend strength despite ${summary.marketBias}.`,
    );
  }
  if (
    summary.marketBias === 'BIAS: UP' &&
    marketStructure.latestEvent?.direction === 'bearish'
  ) {
    conflictingIndicators.push(
      `Recent ${marketStructure.latestEvent.kind} broke downward against the upward EMA 200 baseline.`,
    );
  } else if (
    summary.marketBias === 'BIAS: DOWN' &&
    marketStructure.latestEvent?.direction === 'bullish'
  ) {
    conflictingIndicators.push(
      `Recent ${marketStructure.latestEvent.kind} broke upward against the downward EMA 200 baseline.`,
    );
  }

  // Momentum Status Summary
  let momentumStatus: MultiIndicatorAnalysis['momentumStatus'] = 'Insufficient Data';
  if (summary.rsi14 !== null || summary.macdHistogram !== null) {
    if (summary.rsi14 !== null && summary.rsi14 >= 70) {
      momentumStatus = 'Overbought Momentum';
    } else if (summary.rsi14 !== null && summary.rsi14 <= 30) {
      momentumStatus = 'Oversold Momentum';
    } else if (
      summary.macdBias === 'Bullish' &&
      (summary.rsi14 === null || summary.rsi14 >= 50)
    ) {
      momentumStatus = 'Bullish Momentum';
    } else if (
      summary.macdBias === 'Bearish' &&
      (summary.rsi14 === null || summary.rsi14 <= 50)
    ) {
      momentumStatus = 'Bearish Momentum';
    } else if (
      (summary.macdBias === 'Bullish' && summary.rsi14 !== null && summary.rsi14 < 48) ||
      (summary.macdBias === 'Bearish' && summary.rsi14 !== null && summary.rsi14 > 52)
    ) {
      momentumStatus = 'Mixed Momentum';
    } else {
      momentumStatus = 'Neutral / Flat';
    }
  }

  // Indicator Agreement & Validated Confidence (Strictly Agreement Ratio, NEVER probability!)
  let indicatorAgreement: MultiIndicatorAnalysis['indicatorAgreement'] = 'NOT CONFIRMED';
  let confidenceStatus: MultiIndicatorAnalysis['analysisConfidence']['status'] = 'NOT CONFIRMED';
  let agreementRatioPercent: number | null = null;

  const isDataUsable =
    candles.length >= 35 && feedStatus !== 'disconnected' && feedStatus !== 'error';

  if (!isDataUsable || votes.length < 3 || directionalTotal === 0) {
    indicatorAgreement = 'NOT CONFIRMED';
    confidenceStatus = 'NOT CONFIRMED';
    agreementRatioPercent = null;
  } else if (bullishVoters.length > 0 && bearishVoters.length > 0) {
    const majority = Math.max(bullishVoters.length, bearishVoters.length);
    agreementRatioPercent = Math.round((majority / directionalTotal) * 100);
    if (bullishVoters.length === bearishVoters.length) {
      indicatorAgreement = 'NOT CONFIRMED';
      confidenceStatus = 'NOT CONFIRMED';
    } else {
      indicatorAgreement = 'MIXED SIGNALS';
      confidenceStatus = 'MIXED SIGNALS';
    }
  } else if (bullishVoters.length > 0 && bearishVoters.length === 0) {
    indicatorAgreement = 'ALIGNED UP';
    agreementRatioPercent = Math.round((bullishVoters.length / votes.length) * 100);
    confidenceStatus =
      summary.ema200 !== null && (adxVal === null || adxVal >= 20) && bullishVoters.length >= 3
        ? 'CONFIRMED ALIGNMENT'
        : 'MODERATE ALIGNMENT';
  } else if (bearishVoters.length > 0 && bullishVoters.length === 0) {
    indicatorAgreement = 'ALIGNED DOWN';
    agreementRatioPercent = Math.round((bearishVoters.length / votes.length) * 100);
    confidenceStatus =
      summary.ema200 !== null && (adxVal === null || adxVal >= 20) && bearishVoters.length >= 3
        ? 'CONFIRMED ALIGNMENT'
        : 'MODERATE ALIGNMENT';
  }

  const indicatorAgreementDetail =
    votes.length === 0
      ? 'No directional indicators available'
      : `${bullishVoters.length} Bullish · ${bearishVoters.length} Bearish · ${neutralVoters.length} Neutral (${votes.length} evaluated)`;

  // Overall Market Condition
  let marketCondition: MultiIndicatorAnalysis['marketCondition'] = 'Insufficient Data';
  if (isDataUsable) {
    if (indicatorAgreement === 'MIXED SIGNALS' || indicatorAgreement === 'NOT CONFIRMED') {
      marketCondition =
        volatilityStatus === 'Volatility Expansion'
          ? 'High-Volatility Transition'
          : 'Mixed / Unconfirmed';
    } else if (adxVal !== null && adxVal < 20) {
      marketCondition = 'Ranging / Consolidation';
    } else if (summary.marketBias === 'BIAS: UP') {
      marketCondition = 'Trending Up';
    } else if (summary.marketBias === 'BIAS: DOWN') {
      marketCondition = 'Trending Down';
    } else {
      marketCondition = 'Ranging / Consolidation';
    }
  }

  // Data Quality Report
  const dataQualityNotes: string[] = [];
  if (candles.length < 200) {
    dataQualityNotes.push(`Only ${candles.length} candles returned; EMA 200 requires 200.`);
  }
  if (!summary.hasReliableVolume) {
    dataQualityNotes.push('Provider did not supply intraday volume; VWAP & Volume omitted.');
  }
  if (feedStatus === 'delayed') {
    dataQualityNotes.push('Feed is delayed by upstream provider.');
  } else if (feedStatus === 'stale') {
    dataQualityNotes.push('No recent tick received; feed marked STALE.');
  } else if (feedStatus === 'disconnected' || feedStatus === 'error') {
    dataQualityNotes.push('Market data provider is currently disconnected.');
  }

  const dataQualityStatus: MultiIndicatorAnalysis['dataQuality']['status'] =
    feedStatus === 'disconnected' || feedStatus === 'error' || candles.length === 0
      ? 'Disconnected'
      : feedStatus === 'stale'
        ? 'Stale Feed'
        : feedStatus === 'delayed'
          ? 'Delayed Feed'
          : candles.length < 200
            ? 'Incomplete History'
            : 'Verified Live';

  const trendDirectionText =
    summary.ema200 === null
      ? 'EMA 200 Unavailable'
      : summary.marketBias === 'BIAS: UP'
        ? 'Bullish Trend Context (Above EMA 200)'
        : summary.marketBias === 'BIAS: DOWN'
          ? 'Bearish Trend Context (Below EMA 200)'
          : 'Neutral / At EMA 200';

  return {
    summary,
    orderBlocks,
    wickRejections,
    powerOfThree,
    supportResistance,
    marketStructure,
    liquidityLevels,
    marketBias: summary.marketBias,
    trendDirectionText,
    trendStrength,
    momentumStatus,
    volatilityStatus,
    indicatorAgreement,
    indicatorAgreementDetail,
    conflictingIndicators,
    marketCondition,
    analysisConfidence: {
      status: confidenceStatus,
      agreementRatioPercent,
      bullishCount: bullishVoters.length,
      bearishCount: bearishVoters.length,
      neutralCount: neutralVoters.length,
      totalDirectional: votes.length,
      methodology:
        'Deterministic agreement ratio across active directional indicators (EMA 200, MACD, RSI regime, Market Structure, and VWAP when volume is available). Indicator agreement is NOT a probability of future price direction.',
    },
    dataQuality: {
      status: dataQualityStatus,
      candleCount: candles.length,
      provider,
      volumeAvailable: summary.hasReliableVolume,
      notes: dataQualityNotes,
    },
    nearestSupport,
    nearestResistance,
    indicators: [
      ema200Card,
      rsiCard,
      macdCard,
      adxCard,
      bbCard,
      atrCard,
      vwapCard,
      volumeCard,
    ],
  };
}
