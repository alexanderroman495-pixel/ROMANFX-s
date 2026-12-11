import { CATEGORY_LABELS } from '../data/instruments';
import type { Candle, FeedStatus, MarketQuote, Timeframe } from '../types/market';
import {
  analyzeVolume,
  calculateADX,
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateVWAP,
  determineMarketBias,
} from './indicators';

const DISCLAIMER_TEXT = 'ANALYSIS ONLY — NO TRADING';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcStampForFilename(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}_${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}UTC`;
}

function sanitizeToken(raw: string, fallback = 'MARKET'): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 18);
  return clean.length > 0 ? clean : fallback;
}

/**
 * RFC 4180 CSV cell escaping with formula-injection protection for string values.
 * Numeric values (including negative numbers) stay pure numeric tokens for Excel/Sheets.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let str = String(value);
  if (str.length === 0) return '';

  // Neutralize spreadsheet formula triggers on text cells
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatNum(value: number | null | undefined, decimals: number): number | '' {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return Number(value.toFixed(decimals));
}

export function buildCandlesCsvFilename(
  symbol: string,
  timeframe: Timeframe,
  date: Date = new Date(),
): string {
  const sym = sanitizeToken(symbol, 'MARKET');
  return `ROMANFX_${sym}_${timeframe}_OHLCV_Indicators_${formatUtcStampForFilename(date)}.csv`;
}

export function buildMarketsCsvFilename(
  category: string,
  date: Date = new Date(),
): string {
  const cat = sanitizeToken(category, 'ALL');
  return `ROMANFX_Markets_${cat}_${formatUtcStampForFilename(date)}.csv`;
}

export interface CandlesCsvOptions {
  symbol: string;
  timeframe: Timeframe;
  decimals: number;
  candles: Candle[];
  provider: string;
  feedStatus: FeedStatus;
}

export const CANDLES_CSV_HEADERS = [
  'Timestamp_UTC',
  'Unix_Time',
  'Symbol',
  'Timeframe',
  'Open',
  'High',
  'Low',
  'Close',
  'Volume',
  'EMA_200',
  'RSI_14',
  'MACD_Line',
  'MACD_Signal',
  'MACD_Histogram',
  'ADX_14',
  'Plus_DI_14',
  'Minus_DI_14',
  'BB_Upper_20_2',
  'BB_Middle_20_2',
  'BB_Lower_20_2',
  'ATR_14',
  'VWAP',
  'Market_Bias_vs_EMA200',
  'Provider',
  'Feed_Status',
  'Disclaimer',
] as const;

/**
 * Generates an RFC 4180 CSV containing complete historical OHLCV candles
 * aligned bar-by-bar with EMA 200 (the sole standalone MA), RSI 14, MACD (12,26,9),
 * ADX 14 (+DI / -DI), Bollinger Bands (20,2), ATR 14, volume-gated VWAP, and Market Bias.
 * Never fabricates missing volume or indicator values.
 */
export function buildCandlesIndicatorsCsv(options: CandlesCsvOptions): string {
  const { symbol, timeframe, decimals, candles, provider, feedStatus } = options;
  const lines: string[] = [CANDLES_CSV_HEADERS.join(',')];

  if (candles.length === 0) {
    return lines.join('\r\n');
  }

  const closes = candles.map((c) => c.close);
  const ema200 = calculateEMA(closes, 200);
  const rsi14 = calculateRSI(closes, 14);
  const macd = calculateMACD(closes, 12, 26, 9);
  const adx = calculateADX(candles, 14);
  const bollinger = calculateBollingerBands(closes, 20, 2);
  const atr14 = calculateATR(candles, 14);
  const vwapResult = calculateVWAP(candles);
  const volumeMeta = analyzeVolume(candles);
  const hasRealVolume = volumeMeta.hasReliableVolume;
  const macdDecimals = Math.max(4, Math.min(6, decimals + 2));

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const timestampUtc = new Date(c.time * 1000).toISOString();
    const barEma200 = ema200[i] ?? null;
    const barRsi = rsi14[i] ?? null;
    const barMacd = macd[i];
    const barAdx = adx[i];
    const barBb = bollinger[i];
    const barAtr = atr14[i] ?? null;
    const barVwap = vwapResult.hasReliableVolume ? (vwapResult.values[i] ?? null) : null;
    const barBias = determineMarketBias(c.close, barEma200).marketBias;

    const row: Array<string | number | null> = [
      timestampUtc,
      c.time,
      symbol,
      timeframe,
      formatNum(c.open, decimals),
      formatNum(c.high, decimals),
      formatNum(c.low, decimals),
      formatNum(c.close, decimals),
      hasRealVolume ? formatNum(c.volume, 4) : '',
      formatNum(barEma200, decimals),
      formatNum(barRsi, 2),
      formatNum(barMacd?.macd ?? null, macdDecimals),
      formatNum(barMacd?.signal ?? null, macdDecimals),
      formatNum(barMacd?.histogram ?? null, macdDecimals),
      formatNum(barAdx?.adx ?? null, 2),
      formatNum(barAdx?.plusDI ?? null, 2),
      formatNum(barAdx?.minusDI ?? null, 2),
      formatNum(barBb?.upper ?? null, decimals),
      formatNum(barBb?.middle ?? null, decimals),
      formatNum(barBb?.lower ?? null, decimals),
      formatNum(barAtr, decimals),
      formatNum(barVwap, decimals),
      barBias,
      provider,
      feedStatus.toUpperCase(),
      DISCLAIMER_TEXT,
    ];

    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }

  return lines.join('\r\n');
}

export const MARKETS_CSV_HEADERS = [
  'Symbol',
  'Name',
  'Category',
  'Exchange',
  'Quote_Currency',
  'Last_Price',
  'Open',
  'Day_High',
  'Day_Low',
  'Previous_Close',
  'Change',
  'Change_Percent',
  'Volume',
  'Feed_Status',
  'Delay_Minutes',
  'Provider',
  'Updated_UTC',
  'Disclaimer',
] as const;

/**
 * Generates an RFC 4180 CSV snapshot of the live Markets table.
 */
export function buildMarketsOverviewCsv(markets: MarketQuote[]): string {
  const lines: string[] = [MARKETS_CSV_HEADERS.join(',')];

  for (const m of markets) {
    const row: Array<string | number | null> = [
      m.symbol,
      m.name,
      CATEGORY_LABELS[m.category] ?? m.category,
      m.exchange,
      m.quoteCurrency,
      formatNum(m.price, m.decimals),
      formatNum(m.open, m.decimals),
      formatNum(m.dayHigh, m.decimals),
      formatNum(m.dayLow, m.decimals),
      formatNum(m.previousClose, m.decimals),
      formatNum(m.change, m.decimals),
      formatNum(m.changePercent, 2),
      m.volume !== null && m.volume > 0 ? formatNum(m.volume, 4) : '',
      m.feedStatus.toUpperCase(),
      m.delayMinutes,
      m.provider,
      m.updatedAt,
      DISCLAIMER_TEXT,
    ];
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }

  return lines.join('\r\n');
}

export function triggerCsvDownload(csvContent: string, filename: string): { filename: string; bytes: number } {
  // Prepend UTF-8 BOM so Microsoft Excel preserves UTF-8 symbols (such as em-dashes) cleanly
  const contentWithBom = `\uFEFF${csvContent}`;
  const blob = new Blob([contentWithBom], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);

  return { filename, bytes: blob.size };
}

export function downloadCandlesIndicatorsCsv(
  options: CandlesCsvOptions & { exportedAt?: Date },
): { filename: string; rowCount: number; bytes: number } {
  const csv = buildCandlesIndicatorsCsv(options);
  const filename = buildCandlesCsvFilename(options.symbol, options.timeframe, options.exportedAt);
  const { bytes } = triggerCsvDownload(csv, filename);
  return { filename, rowCount: options.candles.length, bytes };
}

export function downloadMarketsOverviewCsv(
  markets: MarketQuote[],
  category: string,
  exportedAt: Date = new Date(),
): { filename: string; rowCount: number; bytes: number } {
  const csv = buildMarketsOverviewCsv(markets);
  const filename = buildMarketsCsvFilename(category, exportedAt);
  const { bytes } = triggerCsvDownload(csv, filename);
  return { filename, rowCount: markets.length, bytes };
}
