import type { Candle } from '../types/market';

export interface OrderBlockZone {
  id: string;
  type: 'bullish' | 'bearish';
  startIndex: number;
  startTime: number;
  top: number;
  bottom: number;
  mitigated: boolean;
}

export interface WickRejectionSignal {
  index: number;
  time: number;
  type: 'upper_rejection' | 'lower_rejection';
  price: number;
  wickRatio: number; // 0..1
}

export interface PowerOfThreePhase {
  phase: 'Accumulation' | 'Manipulation' | 'Distribution';
  startIndex: number;
  endIndex: number;
  high: number;
  low: number;
}

export interface PowerOfThreeAnalysis {
  phases: PowerOfThreePhase[];
  activePhase: 'Accumulation' | 'Manipulation' | 'Distribution' | null;
  sessionBias: 'UP' | 'DOWN' | 'NEUTRAL';
}

/**
 * Detects institutional Order Block zones from real OHLC candles:
 * - Bullish OB: last down-close candle immediately preceding a strong upward displacement.
 * - Bearish OB: last up-close candle immediately preceding a strong downward displacement.
 */
export function detectOrderBlocks(candles: Candle[], maxZones = 4): OrderBlockZone[] {
  if (candles.length < 10) return [];

  const bodies = candles.map((c) => Math.abs(c.close - c.open));
  const avgBody =
    bodies.reduce((acc, b) => acc + b, 0) / Math.max(1, bodies.length);
  if (avgBody <= 0) return [];

  const rawZones: OrderBlockZone[] = [];
  const startScan = Math.max(1, candles.length - 120);

  for (let i = startScan; i < candles.length - 2; i += 1) {
    const base = candles[i];
    const next = candles[i + 1];
    const follow = candles[i + 2];

    const baseBearish = base.close < base.open;
    const baseBullish = base.close > base.open;
    const nextBody = Math.abs(next.close - next.open);

    // Bullish Order Block: bearish candle followed by strong bullish displacement breaking base high
    if (
      baseBearish &&
      next.close > next.open &&
      nextBody >= avgBody * 1.45 &&
      next.close > base.high &&
      follow.close >= next.open
    ) {
      const top = Math.max(base.open, base.close);
      const bottom = base.low;
      let mitigated = false;
      for (let j = i + 2; j < candles.length; j += 1) {
        if (candles[j].low <= bottom) {
          mitigated = true;
          break;
        }
      }
      rawZones.push({
        id: `ob-bull-${base.time}`,
        type: 'bullish',
        startIndex: i,
        startTime: base.time,
        top,
        bottom,
        mitigated,
      });
    }

    // Bearish Order Block: bullish candle followed by strong bearish displacement breaking base low
    if (
      baseBullish &&
      next.close < next.open &&
      nextBody >= avgBody * 1.45 &&
      next.close < base.low &&
      follow.close <= next.open
    ) {
      const top = base.high;
      const bottom = Math.min(base.open, base.close);
      let mitigated = false;
      for (let j = i + 2; j < candles.length; j += 1) {
        if (candles[j].high >= top) {
          mitigated = true;
          break;
        }
      }
      rawZones.push({
        id: `ob-bear-${base.time}`,
        type: 'bearish',
        startIndex: i,
        startTime: base.time,
        top,
        bottom,
        mitigated,
      });
    }
  }

  // Prefer unmitigated most recent zones, falling back to latest detected zones
  const unmitigated = rawZones.filter((z) => !z.mitigated);
  const selected = unmitigated.length >= 2 ? unmitigated : rawZones;
  return selected.slice(-maxZones);
}

/**
 * Detects high-conviction liquidity sweep / rejection wicks on live OHLC candles.
 */
export function detectWickRejections(candles: Candle[], maxSignals = 16): WickRejectionSignal[] {
  if (candles.length < 6) return [];

  const ranges = candles.map((c) => Math.max(0, c.high - c.low));
  const avgRange = ranges.reduce((acc, r) => acc + r, 0) / Math.max(1, ranges.length);
  if (avgRange <= 0) return [];

  const signals: WickRejectionSignal[] = [];
  const startScan = Math.max(0, candles.length - 100);

  for (let i = startScan; i < candles.length; i += 1) {
    const c = candles[i];
    const range = c.high - c.low;
    if (range < avgRange * 0.75 || range <= 0) continue;

    const bodyTop = Math.max(c.open, c.close);
    const bodyBottom = Math.min(c.open, c.close);
    const body = Math.max(bodyTop - bodyBottom, range * 0.05);
    const upperWick = c.high - bodyTop;
    const lowerWick = bodyBottom - c.low;

    const upperRatio = upperWick / range;
    const lowerRatio = lowerWick / range;

    if (upperRatio >= 0.55 && upperWick >= body * 1.6 && upperWick > lowerWick * 1.5) {
      signals.push({
        index: i,
        time: c.time,
        type: 'upper_rejection',
        price: c.high,
        wickRatio: Number(upperRatio.toFixed(2)),
      });
    } else if (lowerRatio >= 0.55 && lowerWick >= body * 1.6 && lowerWick > upperWick * 1.5) {
      signals.push({
        index: i,
        time: c.time,
        type: 'lower_rejection',
        price: c.low,
        wickRatio: Number(lowerRatio.toFixed(2)),
      });
    }
  }

  return signals.slice(-maxSignals);
}

/**
 * Detects Power of Three (Accumulation -> Manipulation -> Distribution) structure
 * over the most recent session window of live candles.
 */
export function detectPowerOfThree(candles: Candle[]): PowerOfThreeAnalysis {
  if (candles.length < 18) {
    return { phases: [], activePhase: null, sessionBias: 'NEUTRAL' };
  }

  const windowLen = Math.min(36, candles.length);
  const baseIdx = candles.length - windowLen;
  const slice = candles.slice(baseIdx);

  const accLen = Math.max(6, Math.floor(windowLen * 0.35));
  const manipLen = Math.max(5, Math.floor(windowLen * 0.25));

  const accSlice = slice.slice(0, accLen);
  const manipSlice = slice.slice(accLen, accLen + manipLen);
  const distSlice = slice.slice(accLen + manipLen);

  const getBounds = (arr: Candle[]) => ({
    high: Math.max(...arr.map((c) => c.high)),
    low: Math.min(...arr.map((c) => c.low)),
  });

  const accBounds = getBounds(accSlice);
  const manipBounds = getBounds(manipSlice);
  const distBounds = getBounds(distSlice);

  const phases: PowerOfThreePhase[] = [
    {
      phase: 'Accumulation',
      startIndex: baseIdx,
      endIndex: baseIdx + accLen - 1,
      high: accBounds.high,
      low: accBounds.low,
    },
    {
      phase: 'Manipulation',
      startIndex: baseIdx + accLen,
      endIndex: baseIdx + accLen + manipLen - 1,
      high: manipBounds.high,
      low: manipBounds.low,
    },
    {
      phase: 'Distribution',
      startIndex: baseIdx + accLen + manipLen,
      endIndex: candles.length - 1,
      high: distBounds.high,
      low: distBounds.low,
    },
  ];

  const sweptLow = manipBounds.low < accBounds.low;
  const sweptHigh = manipBounds.high > accBounds.high;
  const lastClose = distSlice[distSlice.length - 1]?.close ?? accSlice[accSlice.length - 1].close;
  const accMid = (accBounds.high + accBounds.low) / 2;

  let sessionBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (sweptLow && lastClose > accMid) {
    sessionBias = 'UP';
  } else if (sweptHigh && lastClose < accMid) {
    sessionBias = 'DOWN';
  } else if (lastClose > accBounds.high) {
    sessionBias = 'UP';
  } else if (lastClose < accBounds.low) {
    sessionBias = 'DOWN';
  }

  return {
    phases,
    activePhase: 'Distribution',
    sessionBias,
  };
}

export interface SupportResistanceLevel {
  id: string;
  price: number;
  role: 'support' | 'resistance';
  touches: number;
  lastTouchIndex: number;
}

/**
 * Detects major Support and Resistance levels by clustering confirmed swing highs/lows
 * from real OHLC candles within an adaptive price tolerance.
 */
export function detectSupportResistance(
  candles: Candle[],
  maxPerSide = 2,
): SupportResistanceLevel[] {
  if (candles.length < 15) return [];

  const startScan = Math.max(2, candles.length - 140);
  const lastPrice = candles[candles.length - 1].close;
  const recentHigh = Math.max(...candles.slice(startScan).map((c) => c.high));
  const recentLow = Math.min(...candles.slice(startScan).map((c) => c.low));
  const range = Math.max(recentHigh - recentLow, lastPrice * 0.002);
  const clusterTolerance = range * 0.035;

  const swingCandidates: Array<{ price: number; index: number }> = [];
  for (let i = startScan; i < candles.length - 2; i += 1) {
    const c = candles[i];
    const isSwingHigh =
      c.high >= candles[i - 1].high &&
      c.high >= candles[i - 2].high &&
      c.high >= candles[i + 1].high &&
      c.high >= candles[i + 2].high;
    const isSwingLow =
      c.low <= candles[i - 1].low &&
      c.low <= candles[i - 2].low &&
      c.low <= candles[i + 1].low &&
      c.low <= candles[i + 2].low;
    if (isSwingHigh) swingCandidates.push({ price: c.high, index: i });
    if (isSwingLow) swingCandidates.push({ price: c.low, index: i });
  }

  // Fallback to 1-bar pivots + recent session extremes on strong unidirectional runs
  if (swingCandidates.length < 2) {
    for (let i = Math.max(1, startScan); i < candles.length - 1; i += 1) {
      const c = candles[i];
      if (c.high >= candles[i - 1].high && c.high >= candles[i + 1].high) {
        swingCandidates.push({ price: c.high, index: i });
      }
      if (c.low <= candles[i - 1].low && c.low <= candles[i + 1].low) {
        swingCandidates.push({ price: c.low, index: i });
      }
    }
    if (swingCandidates.length < 2) {
      swingCandidates.push({ price: recentHigh, index: candles.length - 1 });
      swingCandidates.push({ price: recentLow, index: startScan });
    }
  }

  const clusters: Array<{ sum: number; count: number; lastIdx: number }> = [];
  for (const pt of swingCandidates) {
    let matched = false;
    for (const cl of clusters) {
      const avg = cl.sum / cl.count;
      if (Math.abs(pt.price - avg) <= clusterTolerance) {
        cl.sum += pt.price;
        cl.count += 1;
        cl.lastIdx = Math.max(cl.lastIdx, pt.index);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({ sum: pt.price, count: 1, lastIdx: pt.index });
    }
  }

  const levels: SupportResistanceLevel[] = clusters.map((cl, idx) => {
    const price = cl.sum / cl.count;
    return {
      id: `sr-${idx}-${cl.lastIdx}`,
      price,
      role: price >= lastPrice ? 'resistance' : 'support',
      touches: cl.count,
      lastTouchIndex: cl.lastIdx,
    };
  });

  const supports = levels
    .filter((l) => l.role === 'support')
    .sort((a, b) => b.touches - a.touches || b.price - a.price)
    .slice(0, maxPerSide)
    .sort((a, b) => b.price - a.price);

  const resistances = levels
    .filter((l) => l.role === 'resistance')
    .sort((a, b) => b.touches - a.touches || a.price - b.price)
    .slice(0, maxPerSide)
    .sort((a, b) => a.price - b.price);

  return [...resistances, ...supports];
}

export interface StructureEvent {
  id: string;
  kind: 'BOS' | 'CHoCH';
  direction: 'bullish' | 'bearish';
  fromIndex: number;
  breakIndex: number;
  price: number;
}

export interface MarketStructureAnalysis {
  events: StructureEvent[];
  latestEvent: StructureEvent | null;
  structureTrend: 'Bullish Structure' | 'Bearish Structure' | 'Ranging / Transition';
  swingHighPrice: number | null;
  swingLowPrice: number | null;
}

/**
 * Detects institutional Market Structure events:
 * - BOS (Break of Structure): close beyond prior confirmed swing in trend direction.
 * - CHoCH (Change of Character): first confirmed close beyond opposing swing signaling transition.
 */
export function detectMarketStructure(candles: Candle[], maxEvents = 4): MarketStructureAnalysis {
  if (candles.length < 14) {
    return {
      events: [],
      latestEvent: null,
      structureTrend: 'Ranging / Transition',
      swingHighPrice: null,
      swingLowPrice: null,
    };
  }

  const startScan = Math.max(2, candles.length - 120);
  let lastSwingHigh: { price: number; index: number } | null = null;
  let lastSwingLow: { price: number; index: number } | null = null;
  let brokenHighIndex = -1;
  let brokenLowIndex = -1;
  let currentTrend: 'bullish' | 'bearish' | null = null;
  const events: StructureEvent[] = [];

  for (let i = startScan; i < candles.length; i += 1) {
    // Confirm pivot at i - 2 using 2 bars left & 2 bars right
    const pIdx = i - 2;
    if (pIdx >= 2 && pIdx + 2 < candles.length) {
      const p = candles[pIdx];
      if (
        p.high > candles[pIdx - 1].high &&
        p.high >= candles[pIdx - 2].high &&
        p.high > candles[pIdx + 1].high &&
        p.high >= candles[pIdx + 2].high
      ) {
        lastSwingHigh = { price: p.high, index: pIdx };
      }
      if (
        p.low < candles[pIdx - 1].low &&
        p.low <= candles[pIdx - 2].low &&
        p.low < candles[pIdx + 1].low &&
        p.low <= candles[pIdx + 2].low
      ) {
        lastSwingLow = { price: p.low, index: pIdx };
      }
    }

    const curr = candles[i];
    if (lastSwingHigh && brokenHighIndex !== lastSwingHigh.index && curr.close > lastSwingHigh.price) {
      const kind: 'BOS' | 'CHoCH' = currentTrend === 'bearish' ? 'CHoCH' : 'BOS';
      events.push({
        id: `ms-bull-${i}`,
        kind,
        direction: 'bullish',
        fromIndex: lastSwingHigh.index,
        breakIndex: i,
        price: lastSwingHigh.price,
      });
      brokenHighIndex = lastSwingHigh.index;
      currentTrend = 'bullish';
    } else if (lastSwingLow && brokenLowIndex !== lastSwingLow.index && curr.close < lastSwingLow.price) {
      const kind: 'BOS' | 'CHoCH' = currentTrend === 'bullish' ? 'CHoCH' : 'BOS';
      events.push({
        id: `ms-bear-${i}`,
        kind,
        direction: 'bearish',
        fromIndex: lastSwingLow.index,
        breakIndex: i,
        price: lastSwingLow.price,
      });
      brokenLowIndex = lastSwingLow.index;
      currentTrend = 'bearish';
    }
  }

  const trimmed = events.slice(-maxEvents);
  const latestEvent = trimmed.length > 0 ? trimmed[trimmed.length - 1] : null;
  const structureTrend: MarketStructureAnalysis['structureTrend'] =
    currentTrend === 'bullish'
      ? 'Bullish Structure'
      : currentTrend === 'bearish'
        ? 'Bearish Structure'
        : 'Ranging / Transition';

  return {
    events: trimmed,
    latestEvent,
    structureTrend,
    swingHighPrice: lastSwingHigh?.price ?? null,
    swingLowPrice: lastSwingLow?.price ?? null,
  };
}

export interface LiquidityLevel {
  id: string;
  side: 'upper_pool' | 'lower_pool';
  label: 'EQH LIQ' | 'EQL LIQ' | 'SWING HIGH LIQ' | 'SWING LOW LIQ';
  price: number;
  startIndex: number;
  swept: boolean;
}

/**
 * Detects resting Liquidity Pools above Equal Highs / Swing Highs and below Equal Lows / Swing Lows.
 */
export function detectLiquidityLevels(candles: Candle[]): LiquidityLevel[] {
  if (candles.length < 14) return [];

  const startScan = Math.max(2, candles.length - 100);
  const slice = candles.slice(startScan);
  const highMax = Math.max(...slice.map((c) => c.high));
  const lowMin = Math.min(...slice.map((c) => c.low));
  const eqTol = Math.max((highMax - lowMin) * 0.012, candles[candles.length - 1].close * 0.0005);

  const highs: Array<{ price: number; index: number }> = [];
  const lows: Array<{ price: number; index: number }> = [];

  for (let i = startScan; i < candles.length - 2; i += 1) {
    const c = candles[i];
    if (c.high >= candles[i - 1].high && c.high >= candles[i - 2].high && c.high >= candles[i + 1].high && c.high >= candles[i + 2].high) {
      highs.push({ price: c.high, index: i });
    }
    if (c.low <= candles[i - 1].low && c.low <= candles[i - 2].low && c.low <= candles[i + 1].low && c.low <= candles[i + 2].low) {
      lows.push({ price: c.low, index: i });
    }
  }

  const levels: LiquidityLevel[] = [];

  // Look for Equal Highs (EQH) first, else highest unmitigated swing high
  let eqhFound: LiquidityLevel | null = null;
  for (let i = highs.length - 1; i >= 1; i -= 1) {
    for (let j = i - 1; j >= 0; j -= 1) {
      if (Math.abs(highs[i].price - highs[j].price) <= eqTol) {
        const lvlPrice = Math.max(highs[i].price, highs[j].price);
        const swept = candles.slice(highs[i].index + 1).some((c) => c.high > lvlPrice);
        eqhFound = {
          id: `liq-eqh-${highs[j].index}`,
          side: 'upper_pool',
          label: 'EQH LIQ',
          price: lvlPrice,
          startIndex: highs[j].index,
          swept,
        };
        break;
      }
    }
    if (eqhFound) break;
  }

  if (eqhFound) {
    levels.push(eqhFound);
  } else if (highs.length > 0) {
    const topHigh = highs.reduce((best, h) => (h.price > best.price ? h : best), highs[0]);
    const swept = candles.slice(topHigh.index + 1).some((c) => c.high > topHigh.price);
    levels.push({
      id: `liq-sh-${topHigh.index}`,
      side: 'upper_pool',
      label: 'SWING HIGH LIQ',
      price: topHigh.price,
      startIndex: topHigh.index,
      swept,
    });
  }

  // Look for Equal Lows (EQL) first, else lowest swing low
  let eqlFound: LiquidityLevel | null = null;
  for (let i = lows.length - 1; i >= 1; i -= 1) {
    for (let j = i - 1; j >= 0; j -= 1) {
      if (Math.abs(lows[i].price - lows[j].price) <= eqTol) {
        const lvlPrice = Math.min(lows[i].price, lows[j].price);
        const swept = candles.slice(lows[i].index + 1).some((c) => c.low < lvlPrice);
        eqlFound = {
          id: `liq-eql-${lows[j].index}`,
          side: 'lower_pool',
          label: 'EQL LIQ',
          price: lvlPrice,
          startIndex: lows[j].index,
          swept,
        };
        break;
      }
    }
    if (eqlFound) break;
  }

  if (eqlFound) {
    levels.push(eqlFound);
  } else if (lows.length > 0) {
    const botLow = lows.reduce((best, l) => (l.price < best.price ? l : best), lows[0]);
    const swept = candles.slice(botLow.index + 1).some((c) => c.low < botLow.price);
    levels.push({
      id: `liq-sl-${botLow.index}`,
      side: 'lower_pool',
      label: 'SWING LOW LIQ',
      price: botLow.price,
      startIndex: botLow.index,
      swept,
    });
  }

  return levels;
}
