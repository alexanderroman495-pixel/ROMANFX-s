import type { CandleResponse, MarketQuote, Timeframe } from '../types/market';
import type { MultiIndicatorAnalysis } from './analysisEngine';
import { formatPrice, formatSignedPercent } from './formatters';

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  timestampUtc: string;
  symbolTag?: string;
}

export interface AnalysisChatContext {
  selectedSymbol: string;
  timeframe: Timeframe;
  decimals: number;
  markets: MarketQuote[];
  candleData: CandleResponse | null;
  analysis: MultiIndicatorAnalysis;
}

export const QUICK_CHAT_PROMPTS: Array<{ id: string; label: string; query: string }> = [
  { id: 'bias', label: 'EMA 200 & Bias', query: 'What is the current EMA 200 trend and Market Bias?' },
  { id: 'conflicts', label: 'Indicator Conflicts', query: 'Show indicator agreement and any conflicting signals.' },
  { id: 'levels', label: 'S&R & Order Blocks', query: 'What are the key Support, Resistance, and Order Block levels?' },
  { id: 'volatility', label: 'RSI, MACD & ADX', query: 'Summarize RSI 14, MACD, ADX 14, and ATR volatility.' },
  { id: 'btc', label: 'BTCUSD Live', query: 'Give me the live BTCUSD market snapshot.' },
];

const DISCLAIMER_LINE = 'ANALYSIS ONLY — NO TRADING. Educational analysis only; no indicator guarantees future price movements.';

function formatUtcClock(date: Date = new Date()): string {
  return date.toISOString().slice(11, 19) + ' UTC';
}

function findMentionedQuote(queryLower: string, markets: MarketQuote[]): MarketQuote | null {
  const aliases: Record<string, string> = {
    gold: 'XAUUSD',
    xau: 'XAUUSD',
    silver: 'XAGUSD',
    xag: 'XAGUSD',
    bitcoin: 'BTCUSD',
    btc: 'BTCUSD',
    ethereum: 'ETHUSD',
    eth: 'ETHUSD',
    euro: 'EURUSD',
    eur: 'EURUSD',
    pound: 'GBPUSD',
    gbp: 'GBPUSD',
    yen: 'USDJPY',
    jpy: 'USDJPY',
    sp500: 'US500',
    nasdaq: 'NAS100',
  };

  for (const m of markets) {
    if (queryLower.includes(m.symbol.toLowerCase())) {
      return m;
    }
  }
  for (const [alias, sym] of Object.entries(aliases)) {
    if (new RegExp(`\\b${alias}\\b`, 'i').test(queryLower)) {
      const match = markets.find((m) => m.symbol === sym);
      if (match) return match;
    }
  }
  return null;
}

/**
 * Deterministic, analysis-only market desk responder powered exclusively by
 * real verified quotes and MultiIndicatorAnalysis data currently loaded in ROMANFX.
 * Never fabricates prices or emits trade execution instructions.
 */
export function generateAnalysisReply(
  rawQuery: string,
  context: AnalysisChatContext,
  now: Date = new Date(),
): ChatMessage {
  const q = rawQuery.trim();
  const qLower = q.toLowerCase();
  const { selectedSymbol, timeframe, decimals, markets, candleData, analysis } = context;
  const activeQuote = markets.find((m) => m.symbol === selectedSymbol) ?? candleData?.quote ?? null;
  const mentionedQuote = findMentionedQuote(qLower, markets);
  const summary = analysis.summary;

  // 1. Refuse trading / execution / broker queries cleanly while preserving analysis-only mandate
  if (/\b(buy|sell|execute|place order|copy trad|leverage|deposit|withdraw|signal to enter|long or short)\b/i.test(q)) {
    return {
      id: `msg-${now.getTime()}-a`,
      role: 'assistant',
      symbolTag: selectedSymbol,
      timestampUtc: formatUtcClock(now),
      text: [
        'ROMANFX is strictly a market analysis platform — it does not provide execution directives, order entry instructions, or broker services.',
        `For objective context on ${selectedSymbol} (${timeframe}): Market Bias vs EMA 200 is ${analysis.marketBias}, Indicator Agreement is ${analysis.indicatorAgreement}, and Trend Strength is ${analysis.trendStrength}.`,
        DISCLAIMER_LINE,
      ].join('\n\n'),
    };
  }

  // 2. Specific other instrument snapshot query (e.g. "BTCUSD live" while viewing XAUUSD)
  if (mentionedQuote && mentionedQuote.symbol !== selectedSymbol) {
    const priceText = formatPrice(mentionedQuote.price, mentionedQuote.decimals);
    const chgText =
      mentionedQuote.changePercent !== null
        ? formatSignedPercent(mentionedQuote.changePercent)
        : 'N/A';
    const rangeText = `${formatPrice(mentionedQuote.dayLow, mentionedQuote.decimals)} – ${formatPrice(mentionedQuote.dayHigh, mentionedQuote.decimals)}`;
    return {
      id: `msg-${now.getTime()}-a`,
      role: 'assistant',
      symbolTag: mentionedQuote.symbol,
      timestampUtc: formatUtcClock(now),
      text: [
        `${mentionedQuote.symbol} (${mentionedQuote.name}) — Live Market Snapshot`,
        `• Price: ${priceText} (${chgText}) · Feed: ${mentionedQuote.feedStatus.toUpperCase()} (${mentionedQuote.provider})`,
        `• Day Range: ${rangeText} · Updated: ${mentionedQuote.updatedAt.slice(11, 19)} UTC`,
        `Open ${mentionedQuote.symbol} on the Charts tab for full multi-indicator EMA 200, RSI 14, MACD, ADX 14, and Smart Money structure breakdown.`,
        DISCLAIMER_LINE,
      ].join('\n'),
    };
  }

  const livePriceText = formatPrice(activeQuote?.price ?? summary.currentPrice, decimals);
  const ema200Text =
    summary.ema200 !== null ? formatPrice(summary.ema200, decimals) : 'Unavailable (<200 candles)';
  const providerText = candleData?.provider ?? activeQuote?.provider ?? 'Market Feed';

  // 3. Support / Resistance / Order Blocks / Structure / Liquidity
  if (/\b(support|resistance|s&r|order block|ob|bos|choch|structure|liquidity|po3|power of three|wick)\b/i.test(qLower)) {
    const supText =
      analysis.nearestSupport !== null ? formatPrice(analysis.nearestSupport, decimals) : 'None detected';
    const resText =
      analysis.nearestResistance !== null ? formatPrice(analysis.nearestResistance, decimals) : 'None detected';
    const latestEvt = analysis.marketStructure.latestEvent
      ? `${analysis.marketStructure.latestEvent.kind} (${analysis.marketStructure.latestEvent.direction}) @ ${formatPrice(analysis.marketStructure.latestEvent.price, decimals)}`
      : 'No recent break detected';

    return {
      id: `msg-${now.getTime()}-a`,
      role: 'assistant',
      symbolTag: selectedSymbol,
      timestampUtc: formatUtcClock(now),
      text: [
        `${selectedSymbol} (${timeframe}) — Structure, S&R & Smart Money Zones`,
        `• Price: ${livePriceText} · EMA 200: ${ema200Text}`,
        `• Nearest Support: ${supText} · Nearest Resistance: ${resText}`,
        `• Market Structure: ${analysis.marketStructure.structureTrend} · Latest event: ${latestEvt}`,
        `• Active Order Blocks: ${analysis.orderBlocks.length} · Liquidity Pools: ${analysis.liquidityLevels.length} · Wick Sweeps: ${analysis.wickRejections.length}`,
        `• Power of Three Phase: ${analysis.powerOfThree.activePhase ?? 'N/A'} (${analysis.powerOfThree.sessionBias})`,
        DISCLAIMER_LINE,
      ].join('\n'),
    };
  }

  // 4. Conflicting signals / agreement / confidence
  if (/\b(conflict|agree|mixed|confidence|confirm|diverg)\b/i.test(qLower)) {
    const conflictBody =
      analysis.conflictingIndicators.length > 0
        ? analysis.conflictingIndicators.map((c) => `• ${c}`).join('\n')
        : '• No directional conflicts detected across currently evaluated indicators.';
    return {
      id: `msg-${now.getTime()}-a`,
      role: 'assistant',
      symbolTag: selectedSymbol,
      timestampUtc: formatUtcClock(now),
      text: [
        `${selectedSymbol} (${timeframe}) — Indicator Agreement & Conflicts`,
        `• Agreement: ${analysis.indicatorAgreement} (${analysis.analysisConfidence.bullishCount} Bullish · ${analysis.analysisConfidence.bearishCount} Bearish · ${analysis.analysisConfidence.neutralCount} Neutral)`,
        `• Analysis Confidence: ${analysis.analysisConfidence.status} (agreement ratio only — not probability of future outcome)`,
        conflictBody,
        `• Data Quality: ${analysis.dataQuality.status} (${analysis.dataQuality.candleCount} bars · ${providerText})`,
        DISCLAIMER_LINE,
      ].join('\n'),
    };
  }

  // 5. Momentum & Volatility (RSI, MACD, ADX, ATR, Bollinger, VWAP, Volume)
  if (/\b(rsi|macd|adx|atr|bollinger|bb|vwap|volum|volatil|momentum)\b/i.test(qLower)) {
    const rsiText = summary.rsi14 !== null ? `${summary.rsi14.toFixed(1)} (${summary.rsiState})` : 'N/A';
    const macdText =
      summary.macdLine !== null && summary.macdSignal !== null
        ? `${summary.macdLine.toFixed(2)} vs Signal ${summary.macdSignal.toFixed(2)} (${summary.macdBias})`
        : 'N/A';
    const adxText =
      summary.adx14 !== null
        ? `${summary.adx14.toFixed(1)} (+DI ${summary.plusDI?.toFixed(1) ?? '—'} / -DI ${summary.minusDI?.toFixed(1) ?? '—'}) — ${analysis.trendStrength} (non-directional)`
        : 'N/A';
    const atrText =
      summary.atr14 !== null
        ? `${formatPrice(summary.atr14, decimals)} (${summary.atrPercent?.toFixed(2) ?? '—'}% of price) — ${analysis.volatilityStatus}`
        : 'N/A';
    const vwapText =
      summary.hasReliableVolume && summary.vwap !== null
        ? formatPrice(summary.vwap, decimals)
        : 'Disabled (provider volume unavailable)';

    return {
      id: `msg-${now.getTime()}-a`,
      role: 'assistant',
      symbolTag: selectedSymbol,
      timestampUtc: formatUtcClock(now),
      text: [
        `${selectedSymbol} (${timeframe}) — Momentum, Trend Strength & Volatility`,
        `• RSI (14): ${rsiText}`,
        `• MACD (12,26,9): ${macdText}`,
        `• ADX (14): ${adxText}`,
        `• ATR (14): ${atrText}`,
        `• VWAP: ${vwapText}`,
        DISCLAIMER_LINE,
      ].join('\n'),
    };
  }

  // 6. Default: Complete EMA 200 & Multi-Indicator Executive Summary for active instrument
  const diffPct =
    summary.priceDiffPercentFromEma200 !== null
      ? `${summary.priceDiffPercentFromEma200 >= 0 ? '+' : ''}${summary.priceDiffPercentFromEma200.toFixed(2)}%`
      : 'N/A';
  const conflictNote =
    analysis.conflictingIndicators.length > 0
      ? `Conflicts (${analysis.conflictingIndicators.length}): ${analysis.conflictingIndicators[0]}`
      : 'No directional conflicts detected.';

  return {
    id: `msg-${now.getTime()}-a`,
    role: 'assistant',
    symbolTag: selectedSymbol,
    timestampUtc: formatUtcClock(now),
    text: [
      `${selectedSymbol} (${timeframe}) — Live Technical Analysis Summary`,
      `• Verified Price: ${livePriceText} · Provider: ${providerText}`,
      `• EMA 200 (Gold): ${ema200Text} (${diffPct} vs EMA 200) → ${analysis.marketBias}`,
      `• Trend Strength: ${analysis.trendStrength} (ADX ${summary.adx14 !== null ? summary.adx14.toFixed(1) : 'N/A'}) · Momentum: ${analysis.momentumStatus}`,
      `• Volatility: ${analysis.volatilityStatus} · Agreement: ${analysis.indicatorAgreement}`,
      `• ${conflictNote}`,
      DISCLAIMER_LINE,
    ].join('\n'),
  };
}
