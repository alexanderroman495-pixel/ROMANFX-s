import type { InstrumentFeedType, SpotReferenceQuote, TwelveDataStatus } from '../types/market';

export interface FeedDiscrepancyInput {
  symbol: string;
  decimals: number;
  chartPrice: number | null;
  chartProvider: string;
  chartInstrumentType?: InstrumentFeedType;
  chartUpstreamSymbol?: string;
  chartTimestamp?: string;
  spotReference?: SpotReferenceQuote | null;
  twelveDataStatus?: TwelveDataStatus;
  twelveDataMessage?: string;
}

export interface FeedDiscrepancyReport {
  isMaterial: boolean;
  severity: 'none' | 'info' | 'warning';
  delta: number | null;
  deltaPercent: number | null;
  timestampSkewSeconds: number | null;
  instrumentMismatch: boolean;
  headline: string;
  explanation: string;
}

/**
 * Evaluates whether the active chart candle feed diverges materially from live Spot BBO
 * (e.g., COMEX Gold Futures GC=F trading at a basis premium over Spot XAU/USD / MT5).
 * Pure deterministic analysis — never adjusts or fabricates upstream prices.
 */
export function evaluateFeedDiscrepancy(input: FeedDiscrepancyInput): FeedDiscrepancyReport {
  const {
    symbol,
    decimals,
    chartPrice,
    chartProvider,
    chartInstrumentType = 'unknown',
    chartUpstreamSymbol,
    chartTimestamp,
    spotReference,
    twelveDataStatus,
    twelveDataMessage,
  } = input;

  if (!spotReference || chartPrice === null || !Number.isFinite(chartPrice) || spotReference.mid <= 0) {
    return {
      isMaterial: false,
      severity: 'none',
      delta: null,
      deltaPercent: null,
      timestampSkewSeconds: null,
      instrumentMismatch: false,
      headline: 'Single Feed Active',
      explanation: 'No secondary Spot BBO reference comparison is active for this instrument.',
    };
  }

  const factor = Math.pow(10, decimals);
  const delta = Math.round((chartPrice - spotReference.mid) * factor) / factor;
  const deltaPercent = Number(((delta / spotReference.mid) * 100).toFixed(2));
  const absDelta = Math.abs(delta);
  const absPct = Math.abs(deltaPercent);

  let timestampSkewSeconds: number | null = null;
  if (chartTimestamp && spotReference.updatedAt) {
    const chartMs = Date.parse(chartTimestamp);
    const spotMs = Date.parse(spotReference.updatedAt);
    if (Number.isFinite(chartMs) && Number.isFinite(spotMs)) {
      timestampSkewSeconds = Math.round((spotMs - chartMs) / 1000);
    }
  }

  const instrumentMismatch = chartInstrumentType === 'futures';
  const isGold = symbol.toUpperCase() === 'XAUUSD';
  const materialPriceGap = isGold ? absDelta >= 2.5 || absPct >= 0.1 : absPct >= 0.15;
  const materialTimeSkew = timestampSkewSeconds !== null && Math.abs(timestampSkewSeconds) >= 120;
  const isMaterial = instrumentMismatch || materialPriceGap || materialTimeSkew;

  if (!isMaterial) {
    return {
      isMaterial: false,
      severity: 'none',
      delta,
      deltaPercent,
      timestampSkewSeconds,
      instrumentMismatch: false,
      headline: 'Spot Feeds Aligned',
      explanation: `Chart candles and ${spotReference.provider} Spot BBO are aligned within normal institutional spread tolerance.`,
    };
  }

  const sign = delta >= 0 ? '+' : '';
  const absFmt = absDelta.toFixed(decimals);
  const pctFmt = `${deltaPercent >= 0 ? '+' : ''}${deltaPercent.toFixed(2)}%`;

  if (instrumentMismatch) {
    const tdNote =
      twelveDataStatus && twelveDataStatus !== 'LIVE'
        ? ` Primary Twelve Data Spot feed returned ${twelveDataStatus}${twelveDataMessage ? ` (${twelveDataMessage})` : ''}.`
        : '';
    const skewNote =
      timestampSkewSeconds !== null && Math.abs(timestampSkewSeconds) >= 60
        ? ` Chart candles also lag live Spot UTC by ~${Math.round(Math.abs(timestampSkewSeconds) / 60)}m.`
        : '';

    return {
      isMaterial: true,
      severity: 'warning',
      delta,
      deltaPercent,
      timestampSkewSeconds,
      instrumentMismatch: true,
      headline: `Feed Discrepancy Warning: Futures vs Spot Basis (${sign}${absFmt} / ${pctFmt})`,
      explanation: `Chart candles are sourced from ${chartProvider}${chartUpstreamSymbol ? ` [${chartUpstreamSymbol}]` : ''} (Futures contract), whereas MT5 ${symbol} tracks Spot (${spotReference.provider}).${tdNote}${skewNote} Raw provider prices are displayed unaltered — never artificially adjusted.`,
    };
  }

  return {
    isMaterial: true,
    severity: 'warning',
    delta,
    deltaPercent,
    timestampSkewSeconds,
    instrumentMismatch: false,
    headline: `Feed Discrepancy Warning (${sign}${absFmt} / ${pctFmt})`,
    explanation: `Chart candle close (${chartProvider}) diverges from live ${spotReference.provider} Spot BBO by ${sign}${absFmt} (${pctFmt}). Raw upstream feeds are shown unmodified for transparent comparison.`,
  };
}

/**
 * Guards live tick mutation so a Spot BBO tick never corrupts a Futures candle series
 * (e.g., never injects a $3,730 Spot tick into a $3,755 GC=F Futures candle bar).
 */
export function shouldApplyLiveTickToCandles(
  candleInstrumentType?: InstrumentFeedType,
  tickInstrumentType?: InstrumentFeedType,
): boolean {
  if (!candleInstrumentType || !tickInstrumentType) return true;
  if (candleInstrumentType === 'unknown' || tickInstrumentType === 'unknown') return true;
  return candleInstrumentType === tickInstrumentType;
}
