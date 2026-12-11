import type {
  Candle,
  ChartType,
  FeedStatus,
  IndicatorToggles,
  MarketQuote,
  TechnicalSummary,
  Timeframe,
} from '../types/market';
import type { MultiIndicatorAnalysis } from './analysisEngine';
import {
  formatCompactVolume,
  formatPrice,
  formatSignedChange,
  formatSignedPercent,
} from './formatters';

export type ExportResolution = 2 | 3;
export type ExportLayout = 'full-report' | 'compact-chart';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatSnapshotUtcTimestamp(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hours = pad2(date.getUTCHours());
  const minutes = pad2(date.getUTCMinutes());
  return `${year}-${month}-${day} ${hours}:${minutes} UTC`;
}

export function buildSnapshotFilename(
  symbol: string,
  timeframe: Timeframe,
  date: Date = new Date(),
  resolution?: ExportResolution,
): string {
  const sanitized = symbol
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 16);
  const cleanSymbol = sanitized.length > 0 ? sanitized : 'MARKET';
  const year = date.getUTCFullYear();
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hours = pad2(date.getUTCHours());
  const minutes = pad2(date.getUTCMinutes());
  const resTag = resolution === 3 ? '_3xUHD' : '';
  return `ROMANFX_${cleanSymbol}_${timeframe}_${year}-${month}-${day}_${hours}${minutes}UTC${resTag}.png`;
}

export function formatActiveIndicators(indicators: IndicatorToggles): string[] {
  const active: string[] = [];
  if (indicators.ema200) active.push('EMA 200');
  if (indicators.bollinger) active.push('Bollinger (20,2)');
  if (indicators.vwap) active.push('VWAP');
  if (indicators.supportResistance) active.push('Support/Resistance');
  if (indicators.orderBlocks) active.push('Order Blocks');
  if (indicators.marketStructure) active.push('BOS/CHoCH');
  if (indicators.liquidity) active.push('Liquidity');
  if (indicators.wickAnalysis) active.push('Wick Analysis');
  if (indicators.powerOfThree) active.push('Power of Three');
  if (indicators.rsi) active.push('RSI (14)');
  if (indicators.macd) active.push('MACD (12,26,9)');
  if (indicators.adx) active.push('ADX (14)');
  if (indicators.volume) active.push('Volume');
  return active;
}

export function formatSnapshotFeedLabel(
  status: FeedStatus,
  delayMinutes = 0,
): { label: string; color: string } {
  switch (status) {
    case 'live':
      return { label: 'LIVE', color: '#10B981' };
    case 'stale':
      return { label: 'STALE', color: '#F59E0B' };
    case 'delayed':
      return {
        label: delayMinutes > 0 ? `DELAYED ${delayMinutes}M` : 'DELAYED',
        color: '#F59E0B',
      };
    case 'unavailable':
      return { label: 'UNAVAILABLE', color: '#8E96A8' };
    case 'error':
      return { label: 'ERROR', color: '#EF4444' };
    case 'sample':
      return { label: 'SAMPLE', color: '#60A5FA' };
    case 'disconnected':
    default:
      return { label: 'DISCONNECTED', color: '#EF4444' };
  }
}

export interface ExportDimensions {
  logicalWidth: number;
  headerLogicalH: number;
  chartLogicalH: number;
  reportLogicalH: number;
  footerLogicalH: number;
  totalLogicalH: number;
  pixelWidth: number;
  pixelHeight: number;
  scale: ExportResolution;
}

/**
 * Pure deterministic layout calculator for high-resolution PNG chart snapshots.
 * Guarantees at least 1200px logical width (>=2400px at 2x HD, >=3600px at 3x Ultra-HD).
 */
export function computeExportDimensions(
  cssWidth: number,
  cssHeight: number,
  scale: ExportResolution = 2,
  layout: ExportLayout = 'full-report',
  hasAnalysis = true,
): ExportDimensions {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const aspectRatio = safeCssH / safeCssW;

  const logicalWidth = Math.max(1200, Math.round(safeCssW));
  const chartLogicalH = Math.round(logicalWidth * aspectRatio);
  const headerLogicalH = 96;
  const reportLogicalH = !hasAnalysis
    ? 0
    : layout === 'full-report'
      ? 290
      : 82;
  const footerLogicalH = 38;
  const totalLogicalH = headerLogicalH + chartLogicalH + reportLogicalH + footerLogicalH;

  return {
    logicalWidth,
    headerLogicalH,
    chartLogicalH,
    reportLogicalH,
    footerLogicalH,
    totalLogicalH,
    pixelWidth: Math.round(logicalWidth * scale),
    pixelHeight: Math.round(totalLogicalH * scale),
    scale,
  };
}

export interface SnapshotChecklistItem {
  id: 'chart' | 'ema200' | 'indicators' | 'bias' | 'disclaimer';
  label: string;
  detail: string;
  included: boolean;
}

export function buildSnapshotChecklist(params: {
  candleCount: number;
  indicators: IndicatorToggles;
  summary: TechnicalSummary;
  decimals: number;
  marketBias?: string;
}): SnapshotChecklistItem[] {
  const activeIndicators = formatActiveIndicators(params.indicators);
  const emaText =
    params.summary.ema200 !== null
      ? formatPrice(params.summary.ema200, params.decimals)
      : 'Insufficient history (<200 bars)';
  const biasText = params.marketBias ?? params.summary.marketBias;

  return [
    {
      id: 'chart',
      label: 'Active Candlestick Chart',
      detail: `${params.candleCount} bars captured`,
      included: params.candleCount > 0,
    },
    {
      id: 'ema200',
      label: 'EMA 200 (Gold)',
      detail: emaText,
      included: params.indicators.ema200 && params.summary.ema200 !== null,
    },
    {
      id: 'indicators',
      label: 'Technical Indicators',
      detail: `${activeIndicators.length} active`,
      included: activeIndicators.length > 0,
    },
    {
      id: 'bias',
      label: 'Market Bias',
      detail: biasText,
      included: true,
    },
    {
      id: 'disclaimer',
      label: 'Disclaimer Watermark',
      detail: 'ANALYSIS ONLY — NO TRADING',
      included: true,
    },
  ];
}

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  candles: 'Candlesticks',
  hollow: 'Hollow Candles',
  bars: 'OHLC Bars',
  line: 'Line',
  area: 'Area',
};

export interface ChartSnapshotOptions {
  sourceCanvas: HTMLCanvasElement;
  symbol: string;
  instrumentName: string;
  exchange: string;
  timeframe: Timeframe;
  chartType: ChartType;
  decimals: number;
  quote: MarketQuote | null;
  latestCandle: Candle | null;
  indicators: IndicatorToggles;
  summary: TechnicalSummary;
  analysis?: MultiIndicatorAnalysis;
  feedStatus: FeedStatus;
  delayMinutes?: number;
  provider?: string;
  dataTimestamp?: string;
  exportedAt?: Date;
  resolution?: ExportResolution;
  layout?: ExportLayout;
}

export interface ChartSnapshotResult {
  filename: string;
  width: number;
  height: number;
}

export interface ChartSnapshotPreview {
  filename: string;
  width: number;
  height: number;
  sizeKb: number;
  dataUrl: string;
  blob: Blob | null;
  scale: ExportResolution;
  layout: ExportLayout;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function composeChartSnapshotCanvas(options: ChartSnapshotOptions): HTMLCanvasElement {
  const {
    sourceCanvas,
    symbol,
    instrumentName,
    exchange,
    timeframe,
    chartType,
    decimals,
    quote,
    latestCandle,
    indicators,
    summary,
    analysis,
    feedStatus,
    delayMinutes = 0,
    provider,
    dataTimestamp,
    exportedAt = new Date(),
    resolution = 2,
    layout = 'full-report',
  } = options;

  const srcWidth = sourceCanvas.width;
  const srcHeight = sourceCanvas.height;
  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new Error('Chart canvas is not ready for snapshot export.');
  }

  const cssWidth = sourceCanvas.clientWidth || srcWidth;
  const cssHeight = sourceCanvas.clientHeight || srcHeight;
  const dims = computeExportDimensions(cssWidth, cssHeight, resolution, layout, Boolean(analysis));
  const {
    logicalWidth,
    headerLogicalH,
    chartLogicalH,
    reportLogicalH,
    footerLogicalH,
    totalLogicalH,
    pixelWidth,
    pixelHeight,
    scale,
  } = dims;

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = pixelWidth;
  exportCanvas.height = pixelHeight;

  const ctx = exportCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D rendering context for snapshot.');
  }

  ctx.save();
  ctx.scale(scale, scale);

  // Base obsidian canvas fill (#0A0A0A)
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, logicalWidth, totalLogicalH);

  // ================= HEADER =================
  ctx.fillStyle = '#0E1117';
  ctx.fillRect(0, 0, logicalWidth, headerLogicalH);

  const goldAccent = ctx.createLinearGradient(0, 0, logicalWidth, 0);
  goldAccent.addColorStop(0, '#D4AF37');
  goldAccent.addColorStop(0.5, '#F3D97C');
  goldAccent.addColorStop(1, '#8C6D1F');
  ctx.fillStyle = goldAccent;
  ctx.fillRect(0, 0, logicalWidth, 2.5);

  ctx.fillStyle = '#232733';
  ctx.fillRect(0, headerLogicalH - 1, logicalWidth, 1);

  const padX = 20;

  // ROMANFX Brand Mark
  const badgeGrad = ctx.createLinearGradient(padX, 14, padX + 30, 44);
  badgeGrad.addColorStop(0, '#F3D97C');
  badgeGrad.addColorStop(0.55, '#D4AF37');
  badgeGrad.addColorStop(1, '#9E7B1C');
  drawRoundedRect(ctx, padX, 14, 30, 30, 6);
  ctx.fillStyle = badgeGrad;
  ctx.fill();

  ctx.fillStyle = '#0A0A0A';
  ctx.font = '700 17px Inter, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('R', padX + 15, 29.5);

  ctx.textAlign = 'left';
  let cursorX = padX + 40;

  ctx.fillStyle = '#E6C55A';
  ctx.font = '700 14px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('ROMANFX', cursorX, 24);
  ctx.fillStyle = '#8E96A8';
  ctx.font = '600 9.5px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('PROFESSIONAL MARKET ANALYSIS', cursorX, 38);
  cursorX += Math.max(ctx.measureText('PROFESSIONAL MARKET ANALYSIS').width, 165) + 14;

  ctx.fillStyle = '#2E3342';
  ctx.fillRect(cursorX, 16, 1, 26);
  cursorX += 14;

  ctx.fillStyle = '#F1F2F6';
  ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
  const symbolLabel = `${symbol} · ${timeframe}`;
  ctx.fillText(symbolLabel, cursorX, 24);
  ctx.fillStyle = '#9CA3AF';
  ctx.font = '500 11.5px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(`${instrumentName} · ${exchange}`, cursorX, 40);

  // Header Right: Verified Price, Change, Feed Status, Provider & UTC Timestamp
  const displayPrice = quote?.price ?? latestCandle?.close ?? null;
  const feedBadge = formatSnapshotFeedLabel(feedStatus, delayMinutes);
  let rightX = logicalWidth - padX;

  ctx.textAlign = 'right';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = feedBadge.color;
  ctx.fillText(feedBadge.label, rightX, 24);
  const feedWidth = ctx.measureText(feedBadge.label).width;

  ctx.beginPath();
  ctx.arc(rightX - feedWidth - 8, 24, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = feedBadge.color;
  ctx.fill();
  rightX -= feedWidth + 24;

  if (
    quote?.change !== null &&
    quote?.change !== undefined &&
    quote.changePercent !== null
  ) {
    const changeText = `${formatSignedChange(quote.change, decimals)} (${formatSignedPercent(quote.changePercent)})`;
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = quote.change >= 0 ? '#10B981' : '#EF4444';
    ctx.fillText(changeText, rightX, 24);
    rightX -= ctx.measureText(changeText).width + 14;
  }

  if (displayPrice !== null) {
    const priceText = formatPrice(displayPrice, decimals);
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#F1F2F6';
    ctx.fillText(priceText, rightX, 24);
  }

  const parsedDataTime = dataTimestamp ? new Date(dataTimestamp) : exportedAt;
  const dataClockText = Number.isNaN(parsedDataTime.getTime())
    ? formatSnapshotUtcTimestamp(exportedAt)
    : formatSnapshotUtcTimestamp(parsedDataTime);
  ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#9CA3AF';
  ctx.fillText(
    `Provider: ${provider || 'Market Feed'}  ·  Data: ${dataClockText}`,
    logicalWidth - padX,
    40,
  );

  // Header Row 2: OHLC + Active Overlays + ANALYSIS ONLY Badge
  ctx.fillStyle = '#1A1E2A';
  ctx.fillRect(padX, 54, logicalWidth - padX * 2, 1);

  const row2Y = 74;
  ctx.textAlign = 'left';
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  let row2X = padX;

  const drawKv = (label: string, val: string, valColor: string) => {
    ctx.fillStyle = '#7E8699';
    ctx.fillText(label, row2X, row2Y);
    row2X += ctx.measureText(label).width + 4;
    ctx.fillStyle = valColor;
    ctx.fillText(val, row2X, row2Y);
    row2X += ctx.measureText(val).width + 12;
  };

  if (latestCandle) {
    const isUp = latestCandle.close >= latestCandle.open;
    drawKv('O', formatPrice(latestCandle.open, decimals), '#F1F2F6');
    drawKv('H', formatPrice(latestCandle.high, decimals), '#10B981');
    drawKv('L', formatPrice(latestCandle.low, decimals), '#EF4444');
    drawKv('C', formatPrice(latestCandle.close, decimals), isUp ? '#10B981' : '#EF4444');
    if (summary.hasReliableVolume && latestCandle.volume > 0) {
      drawKv('Vol', formatCompactVolume(latestCandle.volume), '#D4AF37');
    }
  }

  const activeItems = formatActiveIndicators(indicators);
  ctx.fillStyle = '#8E96A8';
  ctx.font = '500 10.5px Inter, system-ui, -apple-system, sans-serif';
  const maxIndW = logicalWidth - padX - row2X - 210;
  if (maxIndW > 80) {
    if (activeItems.length === 0) {
      ctx.fillText('Active: Price Only', row2X, row2Y);
    } else {
      let line = 'Active: ';
      let shown = 0;
      for (let i = 0; i < activeItems.length; i += 1) {
        const sep = shown === 0 ? '' : ' · ';
        const remaining = activeItems.length - (i + 1);
        const suffix = remaining > 0 ? ` · +${remaining}` : '';
        const candidate = `${line}${sep}${activeItems[i]}`;
        if (ctx.measureText(`${candidate}${suffix}`).width <= maxIndW) {
          line = candidate;
          shown += 1;
        } else {
          break;
        }
      }
      const omitted = activeItems.length - shown;
      const finalLine =
        shown === 0
          ? truncateText(ctx, `Active: ${activeItems.join(' · ')}`, maxIndW)
          : omitted > 0
            ? `${line} · +${omitted}`
            : line;
      ctx.fillText(finalLine, row2X, row2Y);
    }
  }

  // ANALYSIS ONLY — NO TRADING Badge (Right)
  const disclaimerPill = 'ANALYSIS ONLY — NO TRADING';
  ctx.font = '700 10.5px Inter, system-ui, -apple-system, sans-serif';
  const pillW = ctx.measureText(disclaimerPill).width + 16;
  drawRoundedRect(ctx, logicalWidth - padX - pillW, row2Y - 10, pillW, 20, 4);
  ctx.fillStyle = 'rgba(212, 175, 55, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#E6C55A';
  ctx.textAlign = 'center';
  ctx.fillText(disclaimerPill, logicalWidth - padX - pillW / 2, row2Y + 0.5);

  // ================= MAIN CHART CANVAS (UNCROPPED) =================
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, headerLogicalH, logicalWidth, chartLogicalH);

  // ================= MULTI-INDICATOR ANALYSIS REPORT PANEL =================
  if (analysis) {
    const panelTop = headerLogicalH + chartLogicalH;
    ctx.fillStyle = '#0D1016';
    ctx.fillRect(0, panelTop, logicalWidth, reportLogicalH);
    ctx.fillStyle = '#232733';
    ctx.fillRect(0, panelTop, logicalWidth, 1);

    // Strip 1: Top 6 Analytical Metric Boxes (Included in BOTH full-report and compact-chart!)
    const boxY = panelTop + 14;
    const boxH = 54;
    const boxGap = 10;
    const boxCount = 6;
    const boxW = (logicalWidth - padX * 2 - boxGap * (boxCount - 1)) / boxCount;

    const topMetrics: Array<{ title: string; value: string; sub: string; color: string }> = [
      {
        title: 'MARKET BIAS',
        value: analysis.marketBias,
        sub: summary.ema200 !== null ? `EMA200 ${formatPrice(summary.ema200, decimals)}` : 'No EMA200',
        color:
          analysis.marketBias === 'BIAS: UP'
            ? '#34D399'
            : analysis.marketBias === 'BIAS: DOWN'
              ? '#F87171'
              : '#E6C55A',
      },
      {
        title: 'TREND STRENGTH',
        value: analysis.trendStrength,
        sub: summary.adx14 !== null ? `ADX(14) ${summary.adx14.toFixed(1)}` : 'ADX N/A',
        color: '#F1F2F6',
      },
      {
        title: 'MOMENTUM',
        value: analysis.momentumStatus,
        sub: `RSI ${summary.rsi14 !== null ? summary.rsi14.toFixed(1) : '—'} · MACD ${summary.macdBias}`,
        color: '#F1F2F6',
      },
      {
        title: 'VOLATILITY',
        value: analysis.volatilityStatus,
        sub: summary.atr14 !== null ? `ATR ${formatPrice(summary.atr14, decimals)}` : 'ATR N/A',
        color: '#F1F2F6',
      },
      {
        title: 'AGREEMENT',
        value: analysis.indicatorAgreement,
        sub: analysis.analysisConfidence.status,
        color:
          analysis.indicatorAgreement === 'ALIGNED UP'
            ? '#34D399'
            : analysis.indicatorAgreement === 'ALIGNED DOWN'
              ? '#F87171'
              : '#FBBF24',
      },
      {
        title: 'DATA QUALITY',
        value: analysis.dataQuality.status,
        sub: `${analysis.dataQuality.candleCount} bars · ${analysis.dataQuality.volumeAvailable ? 'Vol OK' : 'No Vol'}`,
        color: analysis.dataQuality.status === 'Verified Live' ? '#34D399' : '#FBBF24',
      },
    ];

    topMetrics.forEach((m, idx) => {
      const x = padX + idx * (boxW + boxGap);
      drawRoundedRect(ctx, x, boxY, boxW, boxH, 6);
      ctx.fillStyle = '#11151E';
      ctx.fill();
      ctx.strokeStyle = '#232733';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '600 9.5px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#8E96A8';
      ctx.fillText(m.title, x + 10, boxY + 8);

      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = m.color;
      ctx.fillText(truncateText(ctx, m.value, boxW - 20), x + 10, boxY + 22);

      ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#9CA3AF';
      ctx.fillText(truncateText(ctx, m.sub, boxW - 20), x + 10, boxY + 38);
    });

    // Strips 2 & 3: Detailed Indicator Table + Conflicting Signals Bar (Full Report mode)
    if (layout === 'full-report') {
      const tableTop = boxY + boxH + 14;
      const colGap = 18;
      const colW = (logicalWidth - padX * 2 - colGap) / 2;

      const emaCard = analysis.indicators.find((i) => i.id === 'ema200');
      const rsiCard = analysis.indicators.find((i) => i.id === 'rsi14');
      const macdCard = analysis.indicators.find((i) => i.id === 'macd');
      const adxCard = analysis.indicators.find((i) => i.id === 'adx14');
      const bbCard = analysis.indicators.find((i) => i.id === 'bollinger');
      const atrCard = analysis.indicators.find((i) => i.id === 'atr14');

      const srText = `Support ${analysis.nearestSupport !== null ? formatPrice(analysis.nearestSupport, decimals) : '—'}  ·  Resistance ${analysis.nearestResistance !== null ? formatPrice(analysis.nearestResistance, decimals) : '—'}`;
      const obText = `${analysis.orderBlocks.length} Order Block(s)  ·  ${analysis.marketStructure.structureTrend}${analysis.marketStructure.latestEvent ? ` (${analysis.marketStructure.latestEvent.kind})` : ''}`;

      const rows: Array<{ label: string; value: string; note: string; accent: string }> = [
        {
          label: 'EMA 200',
          value: emaCard?.valueText ?? '—',
          note: emaCard?.interpretation ?? '',
          accent: '#D4AF37',
        },
        {
          label: 'RSI (14)',
          value: rsiCard ? `${rsiCard.valueText} (${rsiCard.secondaryText})` : '—',
          note: rsiCard?.interpretation ?? '',
          accent: '#E6C55A',
        },
        {
          label: 'MACD (12,26,9)',
          value: macdCard ? `${macdCard.valueText} (${summary.macdBias})` : '—',
          note: macdCard?.interpretation ?? '',
          accent: '#60A5FA',
        },
        {
          label: 'ADX (14)',
          value: adxCard ? `${adxCard.valueText} · ${analysis.trendStrength}` : '—',
          note: adxCard?.interpretation ?? '',
          accent: '#E6C55A',
        },
        {
          label: 'Bollinger (20,2)',
          value: bbCard?.valueText ?? '—',
          note: bbCard?.interpretation ?? '',
          accent: '#60A5FA',
        },
        {
          label: 'ATR (14)',
          value: atrCard ? `${atrCard.valueText} (${atrCard.secondaryText})` : '—',
          note: atrCard?.interpretation ?? '',
          accent: '#93C5FD',
        },
        {
          label: 'Support / Resist.',
          value: srText,
          note: `Pivot ${summary.pivots ? formatPrice(summary.pivots.pivot, decimals) : '—'} · ${analysis.liquidityLevels.length} Liquidity pool(s)`,
          accent: '#34D399',
        },
        {
          label: 'Order Blocks / SMC',
          value: obText,
          note: `Wick sweeps: ${analysis.wickRejections.length} · PO3: ${analysis.powerOfThree.activePhase ?? 'N/A'} (${analysis.powerOfThree.sessionBias})`,
          accent: '#D4AF37',
        },
      ];

      const rowH = 38;
      rows.forEach((row, idx) => {
        const col = idx < 4 ? 0 : 1;
        const rIdx = idx % 4;
        const x = padX + col * (colW + colGap);
        const y = tableTop + rIdx * rowH;

        ctx.fillStyle = '#1A1F2B';
        ctx.fillRect(x, y, colW, 1);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = row.accent;
        ctx.fillText(row.label, x, y + 6);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#F1F2F6';
        ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(truncateText(ctx, row.value, colW - 135), x + colW, y + 6);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#9CA3AF';
        ctx.font = '400 10px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(truncateText(ctx, row.note, colW), x, y + 21);
      });

      // Strip 3: Conflicting Signals Bar
      const conflictY = tableTop + 4 * rowH + 8;
      const conflictH = 36;
      const hasConflicts = analysis.conflictingIndicators.length > 0;
      drawRoundedRect(ctx, padX, conflictY, logicalWidth - padX * 2, conflictH, 6);
      ctx.fillStyle = hasConflicts ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.1)';
      ctx.fill();
      ctx.strokeStyle = hasConflicts ? 'rgba(245, 158, 11, 0.45)' : 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '700 10.5px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = hasConflicts ? '#FBBF24' : '#34D399';
      const conflictPrefix = hasConflicts ? 'CONFLICTING SIGNALS: ' : 'CONFLICTING SIGNALS: NONE DETECTED — ';
      ctx.fillText(conflictPrefix, padX + 12, conflictY + conflictH / 2);
      const prefixW = ctx.measureText(conflictPrefix).width;

      ctx.font = '400 10.5px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#E5E7EB';
      const conflictSummary = hasConflicts
        ? analysis.conflictingIndicators.join(' | ')
        : 'Directional indicators align without conflict on this timeframe.';
      ctx.fillText(
        truncateText(ctx, conflictSummary, logicalWidth - padX * 2 - prefixW - 24),
        padX + 12 + prefixW,
        conflictY + conflictH / 2,
      );
    }
  }

  // ================= FOOTER DISCLAIMER =================
  const footerY = totalLogicalH - footerLogicalH;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, footerY, logicalWidth, footerLogicalH);
  ctx.fillStyle = '#232733';
  ctx.fillRect(0, footerY, logicalWidth, 1);

  const footerMidY = footerY + footerLogicalH / 2 + 0.5;
  ctx.font = '600 10.5px Inter, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#D4AF37';
  ctx.fillText(
    'ROMANFX · ANALYSIS ONLY — NO TRADING · Educational analysis only. No indicator guarantees future price movements.',
    padX,
    footerMidY,
  );

  ctx.textAlign = 'right';
  ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#9CA3AF';
  ctx.fillText(
    `${CHART_TYPE_LABELS[chartType]}  ·  ${pixelWidth}×${pixelHeight}px  ·  Exported ${formatSnapshotUtcTimestamp(exportedAt)}`,
    logicalWidth - padX,
    footerMidY,
  );

  ctx.restore();

  // Crisp outer 1px border
  ctx.strokeStyle = '#232733';
  ctx.lineWidth = scale;
  ctx.strokeRect(0.5, 0.5, exportCanvas.width - 1, exportCanvas.height - 1);

  return exportCanvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } else {
      resolve(null);
    }
  });
}

export function triggerSnapshotDownload(
  blob: Blob | null,
  fallbackDataUrl: string,
  filename: string,
): void {
  const link = document.createElement('a');
  link.download = filename;
  link.rel = 'noopener';

  let objectUrl: string | null = null;
  if (blob) {
    objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
  } else {
    link.href = fallbackDataUrl;
  }

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (objectUrl) {
    window.setTimeout(() => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }, 1500);
  }
}

export async function generateChartSnapshotPreview(
  options: ChartSnapshotOptions,
): Promise<ChartSnapshotPreview> {
  const exportedAt = options.exportedAt ?? new Date();
  const scale = options.resolution ?? 2;
  const layout = options.layout ?? 'full-report';
  const filename = buildSnapshotFilename(options.symbol, options.timeframe, exportedAt, scale);
  const compositeCanvas = composeChartSnapshotCanvas({
    ...options,
    exportedAt,
    resolution: scale,
    layout,
  });

  const blob = await canvasToPngBlob(compositeCanvas);
  const dataUrl = compositeCanvas.toDataURL('image/png');
  const approxBytes = blob ? blob.size : Math.round((dataUrl.length * 3) / 4);

  return {
    filename,
    width: compositeCanvas.width,
    height: compositeCanvas.height,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    dataUrl,
    blob,
    scale,
    layout,
  };
}

export async function copyChartSnapshotToClipboard(blob: Blob | null): Promise<boolean> {
  if (
    !blob ||
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }

  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export async function downloadChartSnapshotPng(
  options: ChartSnapshotOptions,
): Promise<ChartSnapshotResult> {
  const preview = await generateChartSnapshotPreview(options);
  triggerSnapshotDownload(preview.blob, preview.dataUrl, preview.filename);

  return {
    filename: preview.filename,
    width: preview.width,
    height: preview.height,
  };
}
