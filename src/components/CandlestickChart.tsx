import { useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import type {
  Candle,
  ChartDrawing,
  ChartPoint,
  ChartSettings,
  ChartType,
  DrawingTool,
  FeedStatus,
  IndicatorToggles,
  PriceAlert,
  Timeframe,
} from '../types/market';
import {
  calculateADX,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateVWAP,
} from '../utils/indicators';
import {
  detectLiquidityLevels,
  detectMarketStructure,
  detectOrderBlocks,
  detectPowerOfThree,
  detectSupportResistance,
  detectWickRejections,
} from '../utils/smartMoney';
import { formatCompactVolume, formatPrice } from '../utils/formatters';
import {
  createLabelCollisionTracker,
  placeNonOverlappingLabel,
  resolveRightAxisTagY,
} from '../utils/chartLabelLayout';

interface CandlestickChartProps {
  symbol: string;
  timeframe: Timeframe;
  decimals: number;
  candles: Candle[];
  chartType: ChartType;
  indicators: IndicatorToggles;
  settings: ChartSettings;
  activeTool: DrawingTool;
  drawings: ChartDrawing[];
  onAddDrawing: (drawing: ChartDrawing) => void;
  onRemoveDrawing?: (id: string) => void;
  alerts: PriceAlert[];
  isLoading: boolean;
  feedStatus: FeedStatus;
  errorMessage?: string;
  onRetry: () => void;
  zoomTrigger: { dir: 'in' | 'out' | 'reset'; seq: number };
  exportCanvasRef?: MutableRefObject<HTMLCanvasElement | null>;
  onChangeTimeframe?: (tf: Timeframe) => void;
}

type SubPaneKind = 'rsi' | 'macd' | 'adx' | 'volume';

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

const QUICK_TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: '1m', label: '1m' },
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1D' },
];

export function CandlestickChart({
  symbol,
  timeframe,
  decimals,
  candles,
  chartType,
  indicators,
  settings,
  activeTool,
  drawings,
  onAddDrawing,
  onRemoveDrawing,
  alerts,
  isLoading,
  feedStatus,
  errorMessage,
  onRetry,
  zoomTrigger,
  exportCanvasRef,
  onChangeTimeframe,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const assignCanvasRef = (el: HTMLCanvasElement | null) => {
    canvasRef.current = el;
    if (exportCanvasRef) {
      exportCanvasRef.current = el;
    }
  };

  // Active stacked sub-panes (RSI 14, MACD, ADX 14, Volume)
  const activeSubPanes = useMemo<SubPaneKind[]>(() => {
    const panes: SubPaneKind[] = [];
    if (indicators.rsi) panes.push('rsi');
    if (indicators.macd) panes.push('macd');
    if (indicators.adx) panes.push('adx');
    if (indicators.volume) panes.push('volume');
    return panes;
  }, [indicators.rsi, indicators.macd, indicators.adx, indicators.volume]);

  // Dynamic container height so main candlestick plot ALWAYS stays spacious and readable even with stacked sub-panes
  const dynamicContainerHeight = useMemo(() => {
    const baseMain = 440;
    const perSubPane = 104;
    const subGap = 12;
    const axisChrome = 48;
    if (activeSubPanes.length === 0) return 500;
    return baseMain + activeSubPanes.length * (perSubPane + subGap) + axisChrome;
  }, [activeSubPanes.length]);

  const [size, setSize] = useState({ width: 920, height: dynamicContainerHeight });
  const [visibleCount, setVisibleCount] = useState(85);
  const [rightOffset, setRightOffset] = useState(0);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [draftStart, setDraftStart] = useState<ChartPoint | null>(null);

  const dragRef = useRef<{ active: boolean; startX: number; initialOffset: number }>({
    active: false,
    startX: 0,
    initialOffset: 0,
  });

  const hadCandlesRef = useRef(false);

  // Reset pan/zoom and draft drawing when switching symbol or timeframe
  useEffect(() => {
    setVisibleCount(Math.min(Math.max(candles.length, 30), 90));
    setRightOffset(0);
    setDraftStart(null);
    hadCandlesRef.current = candles.length > 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe]);

  useEffect(() => {
    if (!hadCandlesRef.current && candles.length > 0) {
      hadCandlesRef.current = true;
      setVisibleCount(Math.min(Math.max(candles.length, 30), 90));
      setRightOffset(0);
    }
  }, [candles.length]);

  useEffect(() => {
    setDraftStart(null);
  }, [activeTool]);

  // Toolbar zoom controls
  useEffect(() => {
    if (zoomTrigger.seq === 0) return;
    if (zoomTrigger.dir === 'reset') {
      setVisibleCount(Math.min(Math.max(candles.length, 30), 90));
      setRightOffset(0);
    } else if (zoomTrigger.dir === 'in') {
      setVisibleCount((prev) => Math.max(20, Math.round(prev * 0.75)));
    } else {
      setVisibleCount((prev) => Math.min(Math.max(candles.length, 40), Math.round(prev * 1.3)));
    }
  }, [zoomTrigger, candles.length]);

  // Responsive container ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [dynamicContainerHeight]);

  // Precompute all indicator & structure series (EMA 200 is the ONLY standalone moving average)
  const computed = useMemo(() => {
    const closes = candles.map((c) => c.close);
    const vols = candles.map((c) => c.volume);
    return {
      ema200: calculateEMA(closes, 200),
      bollinger: calculateBollingerBands(closes, 20, 2),
      vwap: calculateVWAP(candles),
      rsi: calculateRSI(closes, 14),
      macd: calculateMACD(closes, 12, 26, 9),
      adx: calculateADX(candles, 14),
      volSma20: calculateSMA(vols, 20),
      orderBlocks: detectOrderBlocks(candles, 4),
      wickRejections: detectWickRejections(candles, 18),
      powerOfThree: detectPowerOfThree(candles),
      supportResistance: detectSupportResistance(candles, 2),
      marketStructure: detectMarketStructure(candles, 4),
      liquidityLevels: detectLiquidityLevels(candles),
    };
  }, [candles]);

  // Layout geometry helper shared by renderer and pointer mapping
  const geometry = useMemo(() => {
    const padLeft = 10;
    const padRight = 88; // Generous gutter for crisp readable price-axis labels & pills
    const padTop = 36; // Clear headroom so top OHLC + EMA 200 legend never overlaps candles
    const padBottom = 34; // Generous room for UTC time axis labels
    const plotWidth = Math.max(120, size.width - padLeft - padRight);
    const totalPlotHeight = Math.max(200, size.height - padTop - padBottom);

    const subPaneGap = 12;
    const subPaneCount = activeSubPanes.length;
    const subPaneHeight =
      subPaneCount === 0
        ? 0
        : Math.max(88, Math.min(104, Math.floor((totalPlotHeight * 0.45) / subPaneCount)));
    const totalSubPanesHeight =
      subPaneCount > 0 ? subPaneCount * subPaneHeight + subPaneCount * subPaneGap : 0;
    const mainHeight = Math.max(220, totalPlotHeight - totalSubPanesHeight);

    const subPaneRects: Array<{ kind: SubPaneKind; top: number; height: number }> = [];
    let cursorY = padTop + mainHeight + subPaneGap;
    for (const kind of activeSubPanes) {
      subPaneRects.push({ kind, top: cursorY, height: subPaneHeight });
      cursorY += subPaneHeight + subPaneGap;
    }
    const axisBottomY =
      subPaneRects.length > 0
        ? subPaneRects[subPaneRects.length - 1].top + subPaneRects[subPaneRects.length - 1].height
        : padTop + mainHeight;

    const total = candles.length;
    const clampedVisible = Math.min(Math.max(visibleCount, 18), Math.max(total, 18));
    const maxOffset = Math.max(0, total - clampedVisible);
    const safeOffset = Math.min(Math.max(rightOffset, 0), maxOffset);
    const endIdx = Math.max(0, total - safeOffset);
    const startIdx = Math.max(0, endIdx - clampedVisible);
    const sliceLen = Math.max(1, endIdx - startIdx);

    let minPrice = Number.POSITIVE_INFINITY;
    let maxPrice = Number.NEGATIVE_INFINITY;
    let maxVol = 0;

    for (let i = startIdx; i < endIdx; i += 1) {
      const c = candles[i];
      if (!c) continue;
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
      if (indicators.bollinger) {
        const b = computed.bollinger[i];
        if (b?.lower !== null && b.lower < minPrice) minPrice = b.lower;
        if (b?.upper !== null && b.upper > maxPrice) maxPrice = b.upper;
      }
    }

    // Keep EMA 200 clearly overlaid on the candlestick chart when within 15% of visible price midpoint
    if (indicators.ema200 && Number.isFinite(minPrice) && Number.isFinite(maxPrice)) {
      const mid = (minPrice + maxPrice) / 2;
      const maxPull = Math.abs(mid) * 0.15;
      for (let i = startIdx; i < endIdx; i += 1) {
        const emaVal = computed.ema200[i];
        if (emaVal !== null && emaVal !== undefined && Math.abs(emaVal - mid) <= maxPull) {
          if (emaVal < minPrice) minPrice = emaVal;
          if (emaVal > maxPrice) maxPrice = emaVal;
        }
      }
    }

    if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice) || minPrice === maxPrice) {
      minPrice = 0;
      maxPrice = 100;
    }

    const pricePad = (maxPrice - minPrice) * 0.11;
    minPrice -= pricePad;
    maxPrice += pricePad;
    const priceSpan = maxPrice - minPrice || 1;

    const indexToX = (idx: number) =>
      padLeft + ((idx - startIdx + 0.5) / sliceLen) * plotWidth;
    const xToIndex = (x: number) => {
      const rel = (x - padLeft) / plotWidth;
      const raw = startIdx + Math.floor(rel * sliceLen);
      return Math.min(Math.max(raw, startIdx), Math.max(startIdx, endIdx - 1));
    };
    const priceToY = (price: number) =>
      padTop + ((maxPrice - price) / priceSpan) * mainHeight;
    const yToPrice = (y: number) =>
      maxPrice - ((y - padTop) / mainHeight) * priceSpan;

    return {
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotWidth,
      mainHeight,
      subPaneRects,
      totalSubPanesHeight,
      axisBottomY,
      startIdx,
      endIdx,
      sliceLen,
      minPrice,
      maxPrice,
      maxVol,
      indexToX,
      xToIndex,
      priceToY,
      yToPrice,
    };
  }, [
    size,
    activeSubPanes,
    candles,
    visibleCount,
    rightOffset,
    indicators.ema200,
    indicators.bollinger,
    computed.ema200,
    computed.bollinger,
  ]);

  const timeToIndex = (time: number): number => {
    if (candles.length === 0) return 0;
    let best = 0;
    let bestDiff = Math.abs(candles[0].time - time);
    for (let i = 1; i < candles.length; i += 1) {
      const diff = Math.abs(candles[i].time - time);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }
    return best;
  };

  const hoveredIndex = useMemo(() => {
    if (candles.length === 0) return -1;
    if (!hoverPos) return candles.length - 1;
    return geometry.xToIndex(hoverPos.x);
  }, [hoverPos, candles.length, geometry]);

  const legendCandle = hoveredIndex >= 0 ? candles[hoveredIndex] : null;

  const formatAxisTime = (unixSec: number): string => {
    const d = new Date(unixSec * 1000);
    if (timeframe === '1d' || timeframe === '1w' || timeframe === '1M') {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    }
    return d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    });
  };

  // Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Pure #0A0A0A obsidian fill
    ctx.fillStyle = '#0A0A0A';
    ctx.fillRect(0, 0, size.width, size.height);

    if (candles.length === 0) return;

    const {
      padLeft,
      padTop,
      plotWidth,
      mainHeight,
      subPaneRects,
      axisBottomY,
      startIdx,
      endIdx,
      sliceLen,
      minPrice,
      maxPrice,
      maxVol,
      indexToX,
      priceToY,
    } = geometry;

    const bullColor = settings.colorTheme === 'gold' ? '#D4AF37' : '#10B981';
    const bearColor = settings.colorTheme === 'gold' ? '#64748B' : '#EF4444';

    // Subtle right price-axis gutter backing for high-contrast label readability
    ctx.fillStyle = '#0D0F14';
    ctx.fillRect(padLeft + plotWidth, 0, size.width - (padLeft + plotWidth), axisBottomY);

    // Gridlines & Y-axis labels
    const yTicks = 6;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let t = 0; t <= yTicks; t += 1) {
      const price = maxPrice - (t / yTicks) * (maxPrice - minPrice);
      const y = padTop + (t / yTicks) * mainHeight;
      if (settings.showGrid) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.048)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#A6B0C3';
      ctx.fillText(formatPrice(price, decimals), padLeft + plotWidth + 8, y);
    }

    // Bottom X-axis divider & unclipped UTC time labels
    const xTicks = Math.min(Math.max(3, Math.floor(plotWidth / 78)), sliceLen);
    ctx.strokeStyle = '#232733';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, axisBottomY);
    ctx.lineTo(padLeft + plotWidth, axisBottomY);
    ctx.stroke();

    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let lastLabelX = Number.NEGATIVE_INFINITY;
    const minLabelGap = 60;
    for (let t = 0; t < xTicks; t += 1) {
      const idx = Math.min(
        endIdx - 1,
        startIdx + Math.floor((t / Math.max(1, xTicks - 1)) * (sliceLen - 1)),
      );
      const c = candles[idx];
      if (!c) continue;
      const x = indexToX(idx);
      if (settings.showGrid) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + mainHeight);
        ctx.stroke();
      }
      const clampedX = Math.max(padLeft + 24, Math.min(padLeft + plotWidth - 24, x));
      if (clampedX - lastLabelX >= minLabelGap) {
        ctx.fillStyle = '#9CA3AF';
        ctx.fillText(formatAxisTime(c.time), clampedX, axisBottomY + 8);
        lastLabelX = clampedX;
      }
    }

    // Right price-axis hairline
    ctx.strokeStyle = '#232733';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft + plotWidth, padTop);
    ctx.lineTo(padLeft + plotWidth, axisBottomY);
    ctx.stroke();

    // ================= MAIN CHART PLOT (CLIPPED) =================
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotWidth, mainHeight);
    ctx.clip();

    // Shared collision tracker for all in-plot indicator & market-structure badges
    const labelTracker = createLabelCollisionTracker();
    const labelBounds = { minY: padTop + 6, maxY: padTop + mainHeight - 6 };

    // 1. Power of Three (PO3) Session Phases
    if (indicators.powerOfThree && computed.powerOfThree.phases.length > 0) {
      const phaseStyles: Record<
        'Accumulation' | 'Manipulation' | 'Distribution',
        { fill: string; border: string; text: string; short: string }
      > = {
        Accumulation: {
          fill: 'rgba(212, 175, 55, 0.045)',
          border: 'rgba(212, 175, 55, 0.3)',
          text: '#D4AF37',
          short: 'PO3 · ACC',
        },
        Manipulation: {
          fill: 'rgba(245, 158, 11, 0.05)',
          border: 'rgba(245, 158, 11, 0.34)',
          text: '#F59E0B',
          short: 'PO3 · MANIP',
        },
        Distribution: {
          fill: 'rgba(16, 185, 129, 0.04)',
          border: 'rgba(16, 185, 129, 0.28)',
          text: '#34D399',
          short: 'PO3 · DIST',
        },
      };

      for (const phase of computed.powerOfThree.phases) {
        if (phase.endIndex < startIdx || phase.startIndex >= endIdx) continue;
        const xLeft = Math.max(padLeft, indexToX(Math.max(startIdx, phase.startIndex)) - (plotWidth / sliceLen) * 0.4);
        const xRight = Math.min(
          padLeft + plotWidth,
          indexToX(Math.min(endIdx - 1, phase.endIndex)) + (plotWidth / sliceLen) * 0.4,
        );
        const width = xRight - xLeft;
        if (width < 12) continue;

        const yTop = Math.max(padTop + 6, priceToY(phase.high));
        const yBot = Math.min(padTop + mainHeight - 4, priceToY(phase.low));
        const style = phaseStyles[phase.phase];

        ctx.save();
        ctx.fillStyle = style.fill;
        ctx.fillRect(xLeft, yTop, width, Math.max(8, yBot - yTop));
        ctx.strokeStyle = style.border;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(xLeft, yTop, width, Math.max(8, yBot - yTop));
        ctx.setLineDash([]);
        if (width >= 68) {
          ctx.font = '600 9px "JetBrains Mono", monospace';
          const tw = ctx.measureText(style.short).width + 8;
          // Anchor PO3 phase chip in the upper headroom strip so it stays clear of candle wicks & bodies
          const preferredTopY = Math.max(padTop + 4, Math.min(yTop - 16, padTop + 16));
          const placed = placeNonOverlappingLabel(
            labelTracker,
            { x1: xLeft + 4, x2: xLeft + 4 + tw, y1: preferredTopY, y2: preferredTopY + 13 },
            labelBounds,
            2,
          );
          if (placed) {
            ctx.fillStyle = 'rgba(10, 10, 10, 0.88)';
            ctx.fillRect(placed.x1, placed.y1, tw, 13);
            ctx.fillStyle = style.text;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(style.short, placed.x1 + 4, placed.y1 + 6.5);
          }
        }
        ctx.restore();
      }
    }

    // 2. Bollinger Bands (20, 2)
    if (indicators.bollinger) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i += 1) {
        const u = computed.bollinger[i]?.upper;
        if (u === null || u === undefined) continue;
        const x = indexToX(i);
        const y = priceToY(u);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      for (let i = endIdx - 1; i >= startIdx; i -= 1) {
        const l = computed.bollinger[i]?.lower;
        if (l === null || l === undefined) continue;
        ctx.lineTo(indexToX(i), priceToY(l));
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(96, 165, 250, 0.06)';
      ctx.fill();

      const drawBandLine = (key: 'upper' | 'middle' | 'lower', color: string, dashed = false) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        if (dashed) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        let active = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = computed.bollinger[i]?.[key];
          if (val === null || val === undefined) continue;
          const x = indexToX(i);
          const y = priceToY(val);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      };

      drawBandLine('upper', 'rgba(96, 165, 250, 0.55)');
      drawBandLine('middle', 'rgba(148, 163, 184, 0.4)', true);
      drawBandLine('lower', 'rgba(96, 165, 250, 0.55)');
      ctx.restore();
    }

    // 3. Support & Resistance Levels (left-anchored obsidian chips with collision spacing)
    if (indicators.supportResistance && computed.supportResistance.length > 0) {
      for (const lvl of computed.supportResistance) {
        const y = priceToY(lvl.price);
        if (y < padTop + 8 || y > padTop + mainHeight - 8) continue;
        const isRes = lvl.role === 'resistance';
        ctx.save();
        ctx.strokeStyle = isRes ? 'rgba(239, 68, 68, 0.5)' : 'rgba(16, 185, 129, 0.5)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        const text = `${isRes ? 'RES' : 'SUP'} ${formatPrice(lvl.price, decimals)}`;
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width + 10;
        const placed = placeNonOverlappingLabel(
          labelTracker,
          { x1: padLeft + 4, x2: padLeft + 4 + tw, y1: y - 14, y2: y },
          labelBounds,
          2,
        );
        if (placed) {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.88)';
          ctx.fillRect(placed.x1, placed.y1, tw, 14);
          ctx.strokeStyle = isRes ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(placed.x1, placed.y1, tw, 14);
          ctx.fillStyle = isRes ? '#F87171' : '#34D399';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, placed.x1 + 5, placed.y1 + 7);
        }
        ctx.restore();
      }
    }

    // 4. Liquidity Levels (EQH / EQL / Swing Pools — right-edge collision-free tags)
    if (indicators.liquidity && computed.liquidityLevels.length > 0) {
      for (const liq of computed.liquidityLevels) {
        const y = priceToY(liq.price);
        if (y < padTop + 8 || y > padTop + mainHeight - 8) continue;
        const xStart = Math.max(padLeft, indexToX(Math.max(startIdx, liq.startIndex)));
        ctx.save();
        ctx.strokeStyle = liq.side === 'upper_pool' ? 'rgba(192, 132, 252, 0.65)' : 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        const text = `${liq.label}${liq.swept ? ' (SWEPT)' : ''}`;
        ctx.font = '600 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width + 8;
        const bx = padLeft + plotWidth - tw - 4;
        const preferredY1 = liq.side === 'upper_pool' ? y - 14 : y + 2;
        const placed = placeNonOverlappingLabel(
          labelTracker,
          { x1: bx, x2: bx + tw, y1: preferredY1, y2: preferredY1 + 13 },
          labelBounds,
          2,
        );
        if (placed) {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.88)';
          ctx.fillRect(placed.x1, placed.y1, tw, 13);
          ctx.fillStyle = liq.side === 'upper_pool' ? '#C084FC' : '#FACC15';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, placed.x1 + 4, placed.y1 + 6.5);
        }
        ctx.restore();
      }
    }

    // 5. Institutional Order Block Boxes (clean right-margin tags with collision avoidance)
    if (indicators.orderBlocks && computed.orderBlocks.length > 0) {
      for (const ob of computed.orderBlocks) {
        if (ob.startIndex >= endIdx) continue;
        const xStart = Math.max(padLeft, indexToX(Math.max(startIdx, ob.startIndex)));
        const width = padLeft + plotWidth - xStart;
        if (width <= 6) continue;

        const yTop = priceToY(ob.top);
        const yBot = priceToY(ob.bottom);
        const boxH = Math.max(5, yBot - yTop);
        const isBullOb = ob.type === 'bullish';

        ctx.save();
        ctx.fillStyle = isBullOb ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)';
        ctx.strokeStyle = isBullOb ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
        ctx.lineWidth = 1;
        ctx.fillRect(xStart, yTop, width, boxH);
        ctx.strokeRect(xStart, yTop, width, boxH);

        const text = isBullOb ? 'BULL OB' : 'BEAR OB';
        ctx.font = '600 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width + 10;
        const bx = padLeft + plotWidth - tw - 4;
        const midY = yTop + boxH / 2;
        const placed = placeNonOverlappingLabel(
          labelTracker,
          { x1: bx, x2: bx + tw, y1: midY - 7, y2: midY + 7 },
          labelBounds,
          3,
        );
        if (placed) {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.9)';
          ctx.fillRect(placed.x1, placed.y1, tw, 14);
          ctx.strokeStyle = isBullOb ? 'rgba(16, 185, 129, 0.6)' : 'rgba(239, 68, 68, 0.6)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(placed.x1, placed.y1, tw, 14);
          ctx.fillStyle = isBullOb ? '#34D399' : '#F87171';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, placed.x1 + tw / 2, placed.y1 + 7);
        }
        ctx.restore();
      }
    }

    // 6. Primary Price Series (Candles / Hollow / Bars / Line / Area)
    const stepPx = plotWidth / sliceLen;
    const candleW = Math.max(2, Math.min(18, stepPx * 0.66));

    if (chartType === 'line' || chartType === 'area') {
      ctx.beginPath();
      for (let i = startIdx; i < endIdx; i += 1) {
        const x = indexToX(i);
        const y = priceToY(candles[i].close);
        if (i === startIdx) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (chartType === 'area' && endIdx > startIdx) {
        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + mainHeight);
        grad.addColorStop(0, 'rgba(212, 175, 55, 0.24)');
        grad.addColorStop(1, 'rgba(212, 175, 55, 0.0)');
        ctx.lineTo(indexToX(endIdx - 1), padTop + mainHeight);
        ctx.lineTo(indexToX(startIdx), padTop + mainHeight);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
    } else if (chartType === 'bars') {
      const tickHalf = Math.max(2, candleW / 2);
      for (let i = startIdx; i < endIdx; i += 1) {
        const c = candles[i];
        const x = indexToX(i);
        const isUp = c.close >= c.open;
        ctx.strokeStyle = isUp ? bullColor : bearColor;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, priceToY(c.high));
        ctx.lineTo(x, priceToY(c.low));
        ctx.moveTo(x - tickHalf, priceToY(c.open));
        ctx.lineTo(x, priceToY(c.open));
        ctx.moveTo(x, priceToY(c.close));
        ctx.lineTo(x + tickHalf, priceToY(c.close));
        ctx.stroke();
      }
    } else {
      for (let i = startIdx; i < endIdx; i += 1) {
        const c = candles[i];
        const x = indexToX(i);
        const yOpen = priceToY(c.open);
        const yClose = priceToY(c.close);
        const yHigh = priceToY(c.high);
        const yLow = priceToY(c.low);
        const isUp = c.close >= c.open;
        const color = isUp ? bullColor : bearColor;

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();

        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1.2, Math.abs(yClose - yOpen));
        if (chartType === 'hollow' && isUp) {
          ctx.fillStyle = '#0A0A0A';
          ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x - candleW / 2, bodyTop, candleW, bodyH);
        } else {
          ctx.fillStyle = color;
          ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
        }
      }
    }

    // 7. Market Structure Labels (BOS & CHoCH — collision-free so labels never stack or obscure candles)
    if (indicators.marketStructure && computed.marketStructure.events.length > 0) {
      for (const ev of computed.marketStructure.events) {
        if (ev.breakIndex < startIdx || ev.fromIndex >= endIdx) continue;
        const x1 = Math.max(padLeft, indexToX(Math.max(startIdx, ev.fromIndex)));
        const x2 = Math.min(padLeft + plotWidth - 4, indexToX(Math.min(endIdx - 1, ev.breakIndex)));
        const y = priceToY(ev.price);
        if (y < padTop + 10 || y > padTop + mainHeight - 10) continue;

        const color = ev.direction === 'bullish' ? '#10B981' : '#EF4444';
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.setLineDash([]);

        const midX = Math.max(padLeft + 24, Math.min(padLeft + plotWidth - 28, (x1 + x2) / 2));
        const tag = ev.kind;
        ctx.font = '700 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tag).width + 8;
        const preferredY1 = ev.direction === 'bullish' ? y - 18 : y + 5;
        const placed = placeNonOverlappingLabel(
          labelTracker,
          { x1: midX - tw / 2, x2: midX + tw / 2, y1: preferredY1, y2: preferredY1 + 13 },
          labelBounds,
          3,
        );
        if (placed) {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.92)';
          ctx.fillRect(placed.x1, placed.y1, tw, 13);
          ctx.strokeStyle = color;
          ctx.lineWidth = 0.9;
          ctx.strokeRect(placed.x1, placed.y1, tw, 13);
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, placed.x1 + tw / 2, placed.y1 + 6.5);
        }
        ctx.restore();
      }
    }

    // 8. Wick Analysis Rejection Markers
    if (indicators.wickAnalysis && computed.wickRejections.length > 0) {
      ctx.save();
      for (const sig of computed.wickRejections) {
        if (sig.index < startIdx || sig.index >= endIdx) continue;
        const x = indexToX(sig.index);
        const y = priceToY(sig.price);
        if (sig.type === 'upper_rejection') {
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x - 3.5, y - 11);
          ctx.lineTo(x + 3.5, y - 11);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#D4AF37';
          ctx.beginPath();
          ctx.moveTo(x, y + 5);
          ctx.lineTo(x - 3.5, y + 11);
          ctx.lineTo(x + 3.5, y + 11);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 9. Intraday VWAP (ONLY when reliable provider-supplied volume exists)
    if (indicators.vwap && computed.vwap.hasReliableVolume) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      let active = false;
      for (let i = startIdx; i < endIdx; i += 1) {
        const val = computed.vwap.values[i];
        if (val === null || val === undefined) continue;
        const x = indexToX(i);
        const y = priceToY(val);
        if (!active) {
          ctx.moveTo(x, y);
          active = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 10. EMA 200 ONLY — Institutional Gold (#D4AF37) overlaid directly on candlesticks (no duplicate in-plot label)
    let lastEma200Y: number | null = null;
    let lastEma200Val: number | null = null;
    if (indicators.ema200) {
      const emaPoints: Array<{ x: number; y: number; val: number }> = [];
      for (let i = startIdx; i < endIdx; i += 1) {
        const val = computed.ema200[i];
        if (val === null || val === undefined) continue;
        emaPoints.push({ x: indexToX(i), y: priceToY(val), val });
      }
      if (emaPoints.length > 0) {
        const lastPt = emaPoints[emaPoints.length - 1];
        lastEma200Y = lastPt.y;
        lastEma200Val = lastPt.val;

        // Subtle dark halo for contrast over candlesticks & Order Blocks
        ctx.save();
        ctx.strokeStyle = 'rgba(10, 10, 10, 0.78)';
        ctx.lineWidth = 4.2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        emaPoints.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();

        // Crisp Gold EMA 200 overlay curve
        ctx.strokeStyle = '#D4AF37';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Active Price Alert lines
    if (settings.showAlertLines) {
      const symbolAlerts = alerts.filter((a) => a.symbol === symbol && a.status === 'active');
      for (const alrt of symbolAlerts) {
        const y = priceToY(alrt.targetPrice);
        if (y < padTop || y > padTop + mainHeight) continue;
        ctx.save();
        ctx.strokeStyle = alrt.condition === 'above' ? '#D4AF37' : '#F59E0B';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.fillStyle = '#D4AF37';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          `ALERT ${alrt.condition === 'above' ? '▲' : '▼'} ${formatPrice(alrt.targetPrice, decimals)}`,
          padLeft + 8,
          y - 3,
        );
        ctx.restore();
      }
    }

    // User Drawings + Draft Preview
    const renderDrawing = (
      d: { tool: Exclude<DrawingTool, 'cursor' | 'eraser'>; start: ChartPoint; end: ChartPoint },
      isPreview = false,
    ) => {
      const x1 = indexToX(timeToIndex(d.start.time));
      const y1 = priceToY(d.start.price);
      const x2 = indexToX(timeToIndex(d.end.time));
      const y2 = priceToY(d.end.price);

      ctx.save();
      if (d.tool === 'hline') {
        ctx.strokeStyle = '#E6C55A';
        ctx.lineWidth = 1.4;
        if (isPreview) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, y1);
        ctx.lineTo(padLeft + plotWidth, y1);
        ctx.stroke();
        ctx.fillStyle = '#E6C55A';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(formatPrice(d.start.price, decimals), padLeft + plotWidth - 6, y1 - 3);
      } else if (d.tool === 'trendline') {
        ctx.strokeStyle = '#E6C55A';
        ctx.lineWidth = 1.7;
        if (isPreview) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.fillStyle = '#E6C55A';
        ctx.beginPath();
        ctx.arc(x1, y1, 3, 0, Math.PI * 2);
        ctx.arc(x2, y2, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.tool === 'box') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.max(4, Math.abs(x2 - x1));
        const rh = Math.max(4, Math.abs(y2 - y1));
        ctx.fillStyle = 'rgba(212, 175, 55, 0.14)';
        ctx.strokeStyle = '#D4AF37';
        ctx.lineWidth = 1.4;
        if (isPreview) ctx.setLineDash([5, 4]);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      } else if (d.tool === 'fibonacci') {
        const leftX = Math.min(x1, x2);
        const rightX = Math.max(x1, x2, leftX + 60);
        const diff = d.end.price - d.start.price;
        for (const lvl of FIB_LEVELS) {
          const lvlPrice = d.end.price - diff * lvl;
          const ly = priceToY(lvlPrice);
          ctx.strokeStyle =
            lvl === 0.618 || lvl === 0.5 ? 'rgba(212, 175, 55, 0.85)' : 'rgba(212, 175, 55, 0.35)';
          ctx.lineWidth = lvl === 0.618 || lvl === 0.5 ? 1.3 : 1;
          ctx.beginPath();
          ctx.moveTo(leftX, ly);
          ctx.lineTo(rightX, ly);
          ctx.stroke();
          ctx.fillStyle = '#E6C55A';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(
            `${(lvl * 100).toFixed(1)}% (${formatPrice(lvlPrice, decimals)})`,
            leftX + 4,
            ly - 2,
          );
        }
      } else if (d.tool === 'measure') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1);
        const rh = Math.abs(y2 - y1);
        const priceDiff = d.end.price - d.start.price;
        const pct = d.start.price > 0 ? (priceDiff / d.start.price) * 100 : 0;
        const bars = Math.abs(timeToIndex(d.end.time) - timeToIndex(d.start.time));
        const up = priceDiff >= 0;

        ctx.fillStyle = up ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)';
        ctx.strokeStyle = up ? '#10B981' : '#EF4444';
        ctx.lineWidth = 1;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);

        const label = `${priceDiff >= 0 ? '+' : ''}${formatPrice(priceDiff, decimals)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${bars} bars`;
        ctx.font = '11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 14;
        const bx = Math.min(
          padLeft + plotWidth - tw - 4,
          Math.max(padLeft + 4, rx + rw / 2 - tw / 2),
        );
        const by = Math.max(padTop + 4, ry - 24);
        ctx.fillStyle = '#161921';
        ctx.fillRect(bx, by, tw, 20);
        ctx.strokeStyle = up ? '#10B981' : '#EF4444';
        ctx.strokeRect(bx, by, tw, 20);
        ctx.fillStyle = '#F1F2F6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + tw / 2, by + 10);
      }
      ctx.restore();
    };

    for (const d of drawings) {
      if (d.symbol === symbol) {
        renderDrawing(d, false);
      }
    }

    if (
      draftStart &&
      hoverPos &&
      activeTool !== 'cursor' &&
      activeTool !== 'hline' &&
      activeTool !== 'eraser'
    ) {
      const hoverIdx = geometry.xToIndex(hoverPos.x);
      const hoverCandle = candles[hoverIdx];
      if (hoverCandle) {
        renderDrawing(
          {
            tool: activeTool,
            start: draftStart,
            end: { time: hoverCandle.time, price: geometry.yToPrice(hoverPos.y) },
          },
          true,
        );
      }
    }

    ctx.restore(); // End main plot clip

    // Right-Axis Price Pills (Last Price + EMA 200 numeric marker with automatic collision separation)
    const occupiedAxisYs: number[] = [];
    const axisTagBounds = { minY: padTop + 4, maxY: padTop + mainHeight - 4 };
    const lastCandle = candles[candles.length - 1];
    if (settings.showPriceLine && lastCandle) {
      const lastY = priceToY(lastCandle.close);
      if (lastY >= padTop && lastY <= padTop + mainHeight) {
        const isBull = lastCandle.close >= lastCandle.open;
        const tagBg = isBull ? '#10B981' : '#EF4444';
        occupiedAxisYs.push(lastY);

        ctx.save();
        ctx.strokeStyle = isBull ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padLeft, lastY);
        ctx.lineTo(padLeft + plotWidth, lastY);
        ctx.stroke();

        ctx.fillStyle = tagBg;
        ctx.fillRect(padLeft + plotWidth + 1, lastY - 10, 86, 20);
        ctx.fillStyle = '#0A0A0A';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatPrice(lastCandle.close, decimals), padLeft + plotWidth + 7, lastY);
        ctx.restore();
      }
    }

    // Gold right-axis numeric price pill for EMA 200 (zero overlap with candles or live price pill)
    if (
      indicators.ema200 &&
      lastEma200Y !== null &&
      lastEma200Val !== null &&
      lastEma200Y >= padTop &&
      lastEma200Y <= padTop + mainHeight
    ) {
      const safeEmaTagY = resolveRightAxisTagY(lastEma200Y, occupiedAxisYs, 20, axisTagBounds);
      occupiedAxisYs.push(safeEmaTagY);

      ctx.save();
      ctx.fillStyle = '#19160C';
      ctx.fillRect(padLeft + plotWidth + 1, safeEmaTagY - 10, 86, 20);
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(padLeft + plotWidth + 1, safeEmaTagY - 10, 3, 20);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(padLeft + plotWidth + 1.5, safeEmaTagY - 9.5, 85, 19);
      ctx.fillStyle = '#E6C55A';
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(lastEma200Val, decimals), padLeft + plotWidth + 8, safeEmaTagY);
      ctx.restore();
    }

    // ================= SEPARATE STACKED INDICATOR SUB-PANES =================
    const readIdx = hoveredIndex >= 0 ? hoveredIndex : candles.length - 1;

    for (const pane of subPaneRects) {
      const { kind, top: paneTop, height: paneHeight } = pane;
      ctx.strokeStyle = '#232733';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, paneTop);
      ctx.lineTo(padLeft + plotWidth, paneTop);
      ctx.stroke();

      const plotTop = paneTop + 18;
      const plotH = Math.max(32, paneHeight - 26); // 18px header + 8px bottom breathing room

      if (kind === 'rsi') {
        const rsiY = (val: number) => plotTop + ((100 - val) / 100) * plotH;

        ctx.save();
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
        ctx.setLineDash([3, 3]);
        for (const level of [70, 30]) {
          const ly = rsiY(level);
          ctx.beginPath();
          ctx.moveTo(padLeft, ly);
          ctx.lineTo(padLeft + plotWidth, ly);
          ctx.stroke();
          ctx.fillStyle = '#7E8699';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(level), padLeft + plotWidth + 8, ly);
        }
        ctx.restore();

        ctx.strokeStyle = '#D4AF37';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let active = false;
        for (let i = startIdx; i < endIdx; i += 1) {
          const val = computed.rsi[i];
          if (val === null) continue;
          const x = indexToX(i);
          const y = rsiY(val);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        const curRsi = computed.rsi[readIdx];
        ctx.fillStyle = '#D4AF37';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `RSI (14)  ${curRsi !== null && curRsi !== undefined ? curRsi.toFixed(1) : '—'}`,
          padLeft + 6,
          paneTop + 4,
        );
      } else if (kind === 'macd') {
        let maxAbs = 0.0001;
        for (let i = startIdx; i < endIdx; i += 1) {
          const p = computed.macd[i];
          if (!p) continue;
          if (p.macd !== null) maxAbs = Math.max(maxAbs, Math.abs(p.macd));
          if (p.signal !== null) maxAbs = Math.max(maxAbs, Math.abs(p.signal));
          if (p.histogram !== null) maxAbs = Math.max(maxAbs, Math.abs(p.histogram));
        }
        const midY = plotTop + plotH / 2;
        const scale = (plotH * 0.44) / maxAbs;

        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.moveTo(padLeft, midY);
        ctx.lineTo(padLeft + plotWidth, midY);
        ctx.stroke();

        const barW = Math.max(1.5, stepPx * 0.52);
        for (let i = startIdx; i < endIdx; i += 1) {
          const hVal = computed.macd[i]?.histogram;
          if (hVal === null || hVal === undefined) continue;
          const x = indexToX(i);
          const bh = Math.abs(hVal) * scale;
          ctx.fillStyle = hVal >= 0 ? 'rgba(16, 185, 129, 0.58)' : 'rgba(239, 68, 68, 0.58)';
          ctx.fillRect(x - barW / 2, hVal >= 0 ? midY - bh : midY, barW, bh);
        }

        const drawMacdLine = (field: 'macd' | 'signal', color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          let active = false;
          for (let i = startIdx; i < endIdx; i += 1) {
            const val = computed.macd[i]?.[field];
            if (val === null || val === undefined) continue;
            const x = indexToX(i);
            const y = midY - val * scale;
            if (!active) {
              ctx.moveTo(x, y);
              active = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        };

        drawMacdLine('macd', '#60A5FA');
        drawMacdLine('signal', '#D4AF37');

        const curM = computed.macd[readIdx];
        const mDec = decimals > 3 ? 5 : 2;
        ctx.fillStyle = '#93C5FD';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const mText =
          curM && curM.macd !== null && curM.signal !== null && curM.histogram !== null
            ? `MACD (12,26,9)  ${curM.macd.toFixed(mDec)}  Sig ${curM.signal.toFixed(mDec)}  Hist ${curM.histogram >= 0 ? '+' : ''}${curM.histogram.toFixed(mDec)}`
            : 'MACD (12,26,9)  —';
        ctx.fillText(mText, padLeft + 6, paneTop + 4);
      } else if (kind === 'adx') {
        let maxAdx = 50;
        for (let i = startIdx; i < endIdx; i += 1) {
          const p = computed.adx[i];
          if (!p) continue;
          if (p.adx !== null) maxAdx = Math.max(maxAdx, p.adx);
          if (p.plusDI !== null) maxAdx = Math.max(maxAdx, p.plusDI);
          if (p.minusDI !== null) maxAdx = Math.max(maxAdx, p.minusDI);
        }
        maxAdx = Math.min(100, Math.ceil(maxAdx / 10) * 10);
        const adxY = (val: number) => plotTop + ((maxAdx - val) / maxAdx) * plotH;

        ctx.save();
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
        ctx.setLineDash([3, 3]);
        for (const lvl of [50, 25]) {
          if (lvl > maxAdx) continue;
          const ly = adxY(lvl);
          ctx.beginPath();
          ctx.moveTo(padLeft, ly);
          ctx.lineTo(padLeft + plotWidth, ly);
          ctx.stroke();
          ctx.fillStyle = lvl === 25 ? '#D4AF37' : '#7E8699';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(lvl), padLeft + plotWidth + 8, ly);
        }
        ctx.restore();

        const drawAdxSeries = (field: 'adx' | 'plusDI' | 'minusDI', color: string, width = 1.3) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          let active = false;
          for (let i = startIdx; i < endIdx; i += 1) {
            const val = computed.adx[i]?.[field];
            if (val === null || val === undefined) continue;
            const x = indexToX(i);
            const y = adxY(val);
            if (!active) {
              ctx.moveTo(x, y);
              active = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        };

        drawAdxSeries('plusDI', 'rgba(16, 185, 129, 0.65)', 1.1);
        drawAdxSeries('minusDI', 'rgba(239, 68, 68, 0.65)', 1.1);
        drawAdxSeries('adx', '#D4AF37', 1.8);

        const curA = computed.adx[readIdx];
        ctx.fillStyle = '#E6C55A';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const aText =
          curA && curA.adx !== null
            ? `ADX (14)  ${curA.adx.toFixed(1)}  +DI ${(curA.plusDI ?? 0).toFixed(1)}  -DI ${(curA.minusDI ?? 0).toFixed(1)}`
            : 'ADX (14)  —';
        ctx.fillText(aText, padLeft + 6, paneTop + 4);
      } else if (kind === 'volume') {
        if (!computed.vwap.hasReliableVolume || maxVol <= 0) {
          ctx.fillStyle = '#8E96A8';
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText('Volume  —  Not supplied by current feed', padLeft + 6, paneTop + 4);
        } else {
          const barW = Math.max(1.5, stepPx * 0.6);
          for (let i = startIdx; i < endIdx; i += 1) {
            const c = candles[i];
            if (!c || c.volume <= 0) continue;
            const x = indexToX(i);
            const bh = (c.volume / maxVol) * plotH;
            const isUp = c.close >= c.open;
            ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
            ctx.fillRect(x - barW / 2, plotTop + plotH - bh, barW, bh);
          }

          // 20-bar volume average line
          ctx.strokeStyle = '#D4AF37';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          let active = false;
          for (let i = startIdx; i < endIdx; i += 1) {
            const avg = computed.volSma20[i];
            if (avg === null || avg <= 0) continue;
            const x = indexToX(i);
            const y = plotTop + plotH - Math.min(1, avg / maxVol) * plotH;
            if (!active) {
              ctx.moveTo(x, y);
              active = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();

          ctx.fillStyle = '#7E8699';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(formatCompactVolume(maxVol), padLeft + plotWidth + 8, plotTop);

          const curV = candles[readIdx]?.volume ?? 0;
          ctx.fillStyle = '#C8CEDB';
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.fillText(`Volume  ${formatCompactVolume(curV)}`, padLeft + 6, paneTop + 4);
        }
      }
    }

    // Crosshair Overlay
    if (
      hoverPos &&
      hoverPos.x >= padLeft &&
      hoverPos.x <= padLeft + plotWidth &&
      hoverPos.y >= padTop &&
      hoverPos.y <= padTop + mainHeight
    ) {
      const idx = geometry.xToIndex(hoverPos.x);
      const snapX = indexToX(idx);
      const hoverPrice = geometry.yToPrice(hoverPos.y);

      ctx.save();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(snapX, padTop);
      ctx.lineTo(snapX, axisBottomY);
      ctx.moveTo(padLeft, hoverPos.y);
      ctx.lineTo(padLeft + plotWidth, hoverPos.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = '#252A36';
      ctx.fillRect(padLeft + plotWidth + 1, hoverPos.y - 10, 86, 20);
      ctx.fillStyle = '#F1F2F6';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(hoverPrice, decimals), padLeft + plotWidth + 7, hoverPos.y);
      ctx.restore();
    }
  }, [
    size,
    candles,
    chartType,
    indicators,
    settings,
    computed,
    geometry,
    hoverPos,
    hoveredIndex,
    drawings,
    draftStart,
    activeTool,
    alerts,
    symbol,
    decimals,
    timeframe,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (candles.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTool === 'cursor') {
      dragRef.current = { active: true, startX: e.clientX, initialOffset: rightOffset };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (y > geometry.padTop + geometry.mainHeight) return;

    if (activeTool === 'eraser') {
      const symbolDrawings = drawings.filter((d) => d.symbol === symbol);
      const tolerance = 16;
      for (let i = symbolDrawings.length - 1; i >= 0; i -= 1) {
        const d = symbolDrawings[i];
        const x1 = geometry.indexToX(timeToIndex(d.start.time));
        const y1 = geometry.priceToY(d.start.price);
        const x2 = geometry.indexToX(timeToIndex(d.end.time));
        const y2 = geometry.priceToY(d.end.price);

        let hit = false;
        if (d.tool === 'hline') {
          hit = Math.abs(y - y1) <= tolerance;
        } else if (d.tool === 'box' || d.tool === 'measure' || d.tool === 'fibonacci') {
          const minX = Math.min(x1, x2) - tolerance;
          const maxX = Math.max(x1, x2) + tolerance;
          const minY = Math.min(y1, y2) - tolerance;
          const maxY = Math.max(y1, y2) + tolerance;
          hit = x >= minX && x <= maxX && y >= minY && y <= maxY;
        } else if (d.tool === 'trendline') {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const lenSq = dx * dx + dy * dy;
          const t =
            lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
          const px = x1 + t * dx;
          const py = y1 + t * dy;
          hit = Math.hypot(x - px, y - py) <= tolerance;
        }

        if (hit) {
          onRemoveDrawing?.(d.id);
          return;
        }
      }
      return;
    }

    const idx = geometry.xToIndex(x);
    const clickedCandle = candles[idx];
    if (!clickedCandle) return;
    const point: ChartPoint = {
      time: clickedCandle.time,
      price: geometry.yToPrice(y),
    };

    if (activeTool === 'hline') {
      onAddDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        tool: 'hline',
        symbol,
        start: point,
        end: point,
      });
      return;
    }

    if (!draftStart) {
      setDraftStart(point);
    } else {
      onAddDrawing({
        id: `drw-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        tool: activeTool,
        symbol,
        start: draftStart,
        end: point,
      });
      setDraftStart(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setHoverPos({ x, y });

    if (dragRef.current.active && activeTool === 'cursor') {
      const dx = e.clientX - dragRef.current.startX;
      const barsPerPixel = geometry.sliceLen / Math.max(100, geometry.plotWidth);
      const deltaBars = Math.round(dx * barsPerPixel);
      const maxOffset = Math.max(0, candles.length - visibleCount);
      setRightOffset(Math.min(maxOffset, Math.max(0, dragRef.current.initialOffset + deltaBars)));
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const pinchRef = useRef<{ active: boolean; initialDist: number; initialVisible: number }>({
    active: false,
    initialDist: 0,
    initialVisible: 85,
  });

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = {
        active: true,
        initialDist: Math.hypot(dx, dy) || 1,
        initialVisible: visibleCount,
      };
      dragRef.current.active = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && pinchRef.current.active) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDist = Math.hypot(dx, dy) || 1;
      const scale = pinchRef.current.initialDist / currentDist;
      const nextCount = Math.round(pinchRef.current.initialVisible * scale);
      setVisibleCount(Math.min(Math.max(candles.length, 30), Math.max(18, nextCount)));
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.88;
    setVisibleCount((prev) =>
      Math.min(Math.max(candles.length, 30), Math.max(18, Math.round(prev * factor))),
    );
  };

  const readIdx = hoveredIndex >= 0 ? hoveredIndex : candles.length - 1;
  const legendEma200 =
    readIdx >= 0 && computed.ema200[readIdx] !== null
      ? computed.ema200[readIdx]
      : computed.ema200.length > 0
        ? computed.ema200[computed.ema200.length - 1]
        : null;
  const legendBb = readIdx >= 0 ? computed.bollinger[readIdx] : null;
  const legendVwap =
    computed.vwap.hasReliableVolume && readIdx >= 0 ? computed.vwap.values[readIdx] : null;

  // Position floating quick-select timeframe pill cleanly inside the main chart bottom-left
  const mobilePillBottomPx = geometry.totalSubPanesHeight + 44;

  return (
    <div data-testid="chart-rsi-wrapper" className="bg-[#0A0A0A] pb-[8px]">
      <div
        ref={containerRef}
        data-testid="candlestick-chart-container"
        style={{ height: `${dynamicContainerHeight}px` }}
        className="relative w-full bg-[#0A0A0A] select-none overflow-hidden touch-none"
      >
        {/* OHLC & Active Main-Chart Indicator Legend (EMA 200 ONLY standalone MA) */}
        {settings.showOhlcLegend && legendCandle && (
          <div className="pointer-events-none absolute top-2 left-3 right-20 md:right-[336px] z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
            <span className="font-semibold text-[#F1F2F6]">
              {symbol} · {timeframe}
            </span>
            <span className="text-[#8E96A8]">
              O <span className="text-[#F1F2F6]">{formatPrice(legendCandle.open, decimals)}</span>
            </span>
            <span className="text-[#8E96A8]">
              H <span className="text-[#10B981]">{formatPrice(legendCandle.high, decimals)}</span>
            </span>
            <span className="text-[#8E96A8]">
              L <span className="text-[#EF4444]">{formatPrice(legendCandle.low, decimals)}</span>
            </span>
            <span className="text-[#8E96A8]">
              C{' '}
              <span
                className={
                  legendCandle.close >= legendCandle.open ? 'text-[#10B981]' : 'text-[#EF4444]'
                }
              >
                {formatPrice(legendCandle.close, decimals)}
              </span>
            </span>
            {indicators.ema200 && (
              <span data-testid="legend-ema200" className="text-[#D4AF37] font-semibold">
                EMA 200 {legendEma200 !== null ? formatPrice(legendEma200, decimals) : '—'}
              </span>
            )}
            {indicators.bollinger && legendBb?.middle !== null && legendBb?.middle !== undefined && (
              <span className="text-[#60A5FA]">
                BB {formatPrice(legendBb.lower, decimals)}–{formatPrice(legendBb.upper, decimals)}
              </span>
            )}
            {indicators.vwap && (
              <span className="text-[#38BDF8]">
                VWAP {legendVwap !== null && legendVwap !== undefined ? formatPrice(legendVwap, decimals) : 'N/A'}
              </span>
            )}
          </div>
        )}

        {/* Floating Quick-Select Timeframe Pill Bar */}
        {onChangeTimeframe && (
          <div
            data-testid="floating-timeframe-bar"
            role="group"
            aria-label="Quick-select chart timeframe"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ bottom: `${mobilePillBottomPx}px` }}
            className="absolute z-10 flex items-center gap-0.5 p-0.5 rounded-full bg-[#111318]/92 backdrop-blur-md border border-[#2C3242] shadow-lg shadow-black/50 left-2.5 md:left-auto md:right-[94px] md:top-2 md:!bottom-auto"
          >
            {QUICK_TIMEFRAMES.map((item) => {
              const active = timeframe === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`quick-tf-${item.id}`}
                  aria-pressed={active}
                  onClick={() => onChangeTimeframe(item.id)}
                  className={`px-2.5 py-1 text-[11px] leading-none font-mono font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#D4AF37] text-[#0A0A0A] shadow-sm'
                      : 'text-[#A1A8B8] hover:text-[#F1F2F6] hover:bg-[#1D2230]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Drawing Instruction Hint */}
        {activeTool !== 'cursor' && (
          <div
            style={{ bottom: `${mobilePillBottomPx + 36}px` }}
            className="pointer-events-none absolute left-2.5 md:left-3 z-10 bg-[#161921]/95 border border-[#D4AF37]/40 px-2.5 py-1 rounded text-xs text-[#E6C55A]"
          >
            {activeTool === 'hline'
              ? 'Click on chart to place horizontal price level'
              : activeTool === 'eraser'
                ? 'Click on any chart drawing to erase it'
                : draftStart
                  ? 'Click second point to finish drawing'
                  : activeTool === 'box'
                    ? 'Click first corner for zone box'
                    : `Click start point for ${activeTool}`}
          </div>
        )}

        <canvas
          ref={assignCanvasRef}
          data-testid="candlestick-canvas"
          aria-label={`${symbol} ${timeframe} interactive price chart`}
          className={`block w-full h-full ${activeTool === 'cursor' ? 'cursor-crosshair' : activeTool === 'eraser' ? 'cursor-pointer' : 'cursor-cell'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverPos(null);
            dragRef.current.active = false;
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
        />

        {/* Loading State */}
        {isLoading && candles.length === 0 && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0A0A0A]/90">
            <div className="w-8 h-8 border-2 border-[#D4AF37]/30 border-t-[#D4AF37] rounded-full animate-spin mb-3" />
            <p className="text-sm text-[#A1A8B8]">Loading {symbol} market candles...</p>
          </div>
        )}

        {/* Honest Disconnected / Empty State */}
        {!isLoading && (feedStatus === 'disconnected' || candles.length === 0) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0A0A0A]/95 px-6 text-center">
            <WifiOff className="w-9 h-9 text-[#EF4444] mb-3" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#F1F2F6] mb-1">
              Market Data Feed Disconnected
            </h3>
            <p className="text-sm text-[#8E96A8] max-w-md mb-4">
              {errorMessage ||
                `No live candle data was returned for ${symbol} (${timeframe}). ROMANFX does not fabricate simulated market prices.`}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0A0A] hover:bg-[#E6C55A] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Retry Connection
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
