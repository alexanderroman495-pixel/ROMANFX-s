import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Camera,
  CandlestickChart as CandleIcon,
  Check,
  Crosshair,
  Download,
  Eraser,
  FileSpreadsheet,
  GitCommitHorizontal,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Settings2,
  SlidersHorizontal,
  Square,
  Star,
  Trash2,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { INSTRUMENT_MAP, INSTRUMENTS } from '../data/instruments';
import type {
  CandleResponse,
  ChartDrawing,
  ChartSettings,
  ChartType,
  DrawingTool,
  IndicatorToggles,
  MarketQuote,
  PriceAlert,
  Timeframe,
} from '../types/market';
import { evaluateMultiIndicatorAnalysis } from '../utils/analysisEngine';
import { evaluateFeedDiscrepancy } from '../utils/feedDiscrepancy';
import { calculateMarketSentiment } from '../utils/sentiment';
import { downloadChartSnapshotPng } from '../utils/chartExport';
import { downloadCandlesIndicatorsCsv } from '../utils/csvExport';
import { formatPrice, formatSignedChange, formatSignedPercent } from '../utils/formatters';
import { CandlestickChart } from './CandlestickChart';
import { ChartExportModal } from './ChartExportModal';
import { FeedStatusLabel } from './FeedStatusLabel';
import { MultiIndicatorDashboard } from './MultiIndicatorDashboard';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'];

const CHART_TYPES: Array<{ id: ChartType; label: string }> = [
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow' },
  { id: 'bars', label: 'OHLC Bars' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
];

const PRIMARY_DRAWING_TOOLS: Array<{ id: DrawingTool; label: string; icon: typeof Crosshair }> = [
  { id: 'trendline', label: 'Trendline', icon: TrendingUp },
  { id: 'hline', label: 'Horizontal Line', icon: GitCommitHorizontal },
  { id: 'box', label: 'Box', icon: Square },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
];

const SECONDARY_DRAWING_TOOLS: Array<{
  id: DrawingTool;
  label: string;
  shortLabel: string;
  icon: typeof Crosshair;
}> = [
  { id: 'cursor', label: 'Crosshair', shortLabel: 'Crosshair', icon: Crosshair },
  { id: 'fibonacci', label: 'Fib Retracement', shortLabel: 'Fib', icon: SlidersHorizontal },
  { id: 'measure', label: 'Price Measure', shortLabel: 'Measure', icon: Ruler },
];

interface ChartsScreenProps {
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  chartType: ChartType;
  onChangeChartType: (ct: ChartType) => void;
  candleData: CandleResponse | null;
  activeQuote: MarketQuote | null;
  isLoadingCandles: boolean;
  onRetryCandles: () => void;
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  alerts: PriceAlert[];
  onOpenCreateAlert: (symbol: string) => void;
  drawings: ChartDrawing[];
  onAddDrawing: (d: ChartDrawing) => void;
  onRemoveDrawing: (id: string) => void;
  onUndoDrawing: (symbol: string) => void;
  onClearDrawings: (symbol: string) => void;
}

export function ChartsScreen({
  selectedSymbol,
  onSelectSymbol,
  timeframe,
  onChangeTimeframe,
  chartType,
  onChangeChartType,
  candleData,
  activeQuote,
  isLoadingCandles,
  onRetryCandles,
  watchlist,
  onToggleWatchlist,
  alerts,
  onOpenCreateAlert,
  drawings,
  onAddDrawing,
  onRemoveDrawing,
  onUndoDrawing,
  onClearDrawings,
}: ChartsScreenProps) {
  const [indicators, setIndicators] = useState<IndicatorToggles>({
    ema200: true,
    bollinger: false,
    vwap: false,
    supportResistance: true,
    orderBlocks: true,
    marketStructure: true,
    liquidity: false,
    wickAnalysis: true,
    powerOfThree: true,
    rsi: true,
    macd: false,
    adx: false,
    volume: false,
  });

  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<ChartSettings>({
    showGrid: true,
    showOhlcLegend: true,
    showAlertLines: true,
    showPriceLine: true,
    colorTheme: 'classic',
  });
  const [zoomTrigger, setZoomTrigger] = useState<{ dir: 'in' | 'out' | 'reset'; seq: number }>({
    dir: 'reset',
    seq: 0,
  });
  const [exportStatus, setExportStatus] = useState<'idle' | 'exporting' | 'saved' | 'error'>('idle');
  const [csvStatus, setCsvStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportResetTimerRef = useRef<number | null>(null);
  const csvResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exportResetTimerRef.current !== null) {
        window.clearTimeout(exportResetTimerRef.current);
      }
      if (csvResetTimerRef.current !== null) {
        window.clearTimeout(csvResetTimerRef.current);
      }
    };
  }, []);

  const inst = INSTRUMENT_MAP.get(selectedSymbol) ?? INSTRUMENTS[0];
  const chartQuote = candleData?.quote ?? null;
  const quote = activeQuote ?? chartQuote;
  const spotRef = candleData?.spotReference ?? activeQuote?.spotReference ?? null;
  const candles = candleData?.candles ?? [];
  const decimals = inst.decimals;
  const isWatched = watchlist.includes(selectedSymbol);
  const activeFeedStatus = candleData?.feedStatus ?? quote?.feedStatus ?? 'disconnected';
  const activeProvider = candleData?.provider ?? quote?.provider ?? 'Market Feed';
  const latestCandleClose = candles.length > 0 ? candles[candles.length - 1].close : null;

  const discrepancy = useMemo(
    () =>
      evaluateFeedDiscrepancy({
        symbol: selectedSymbol,
        decimals,
        chartPrice: chartQuote?.price ?? latestCandleClose,
        chartProvider: activeProvider,
        chartInstrumentType: candleData?.instrumentType,
        chartUpstreamSymbol: candleData?.upstreamSymbol,
        chartTimestamp: candleData?.updatedAt,
        spotReference: spotRef,
        twelveDataStatus: candleData?.twelveDataStatus,
        twelveDataMessage: candleData?.twelveDataMessage,
      }),
    [
      selectedSymbol,
      decimals,
      chartQuote?.price,
      latestCandleClose,
      activeProvider,
      candleData?.instrumentType,
      candleData?.upstreamSymbol,
      candleData?.updatedAt,
      spotRef,
      candleData?.twelveDataStatus,
      candleData?.twelveDataMessage,
    ],
  );

  const analysis = useMemo(
    () =>
      evaluateMultiIndicatorAnalysis({
        candles,
        decimals,
        feedStatus: activeFeedStatus,
        provider: activeProvider,
      }),
    [candles, decimals, activeFeedStatus, activeProvider],
  );
  const summary = analysis.summary;

  const sentiment = useMemo(
    () => calculateMarketSentiment(candles, chartQuote ?? quote, summary),
    [candles, chartQuote, quote, summary],
  );
  const symbolDrawingsCount = drawings.filter((d) => d.symbol === selectedSymbol).length;

  const formatUtcTime = (iso?: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const ss = String(d.getUTCSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss} UTC`;
  };

  const canExportSnapshot = candles.length > 0 && !isLoadingCandles;

  const handleExportSnapshot = async () => {
    const sourceCanvas = chartCanvasRef.current;
    if (!sourceCanvas || candles.length === 0 || exportStatus === 'exporting') return;

    if (exportResetTimerRef.current !== null) {
      window.clearTimeout(exportResetTimerRef.current);
      exportResetTimerRef.current = null;
    }

    setExportStatus('exporting');
    try {
      await downloadChartSnapshotPng({
        sourceCanvas,
        symbol: selectedSymbol,
        instrumentName: inst.name,
        exchange: inst.exchange,
        timeframe,
        chartType,
        decimals,
        quote,
        latestCandle: candles[candles.length - 1] ?? null,
        indicators,
        summary,
        analysis,
        feedStatus: activeFeedStatus,
        delayMinutes: candleData?.delayMinutes ?? quote?.delayMinutes ?? 0,
        provider: activeProvider,
        dataTimestamp: quote?.updatedAt ?? candleData?.updatedAt,
      });
      setExportStatus('saved');
      exportResetTimerRef.current = window.setTimeout(() => {
        setExportStatus('idle');
      }, 2400);
    } catch {
      setExportStatus('error');
      exportResetTimerRef.current = window.setTimeout(() => {
        setExportStatus('idle');
      }, 2800);
    }
  };

  const handleExportCsv = () => {
    if (candles.length === 0) return;
    if (csvResetTimerRef.current !== null) {
      window.clearTimeout(csvResetTimerRef.current);
      csvResetTimerRef.current = null;
    }
    try {
      downloadCandlesIndicatorsCsv({
        symbol: selectedSymbol,
        timeframe,
        decimals,
        candles,
        provider: activeProvider,
        feedStatus: activeFeedStatus,
      });
      setCsvStatus('saved');
      csvResetTimerRef.current = window.setTimeout(() => {
        setCsvStatus('idle');
      }, 2400);
    } catch {
      setCsvStatus('error');
      csvResetTimerRef.current = window.setTimeout(() => {
        setCsvStatus('idle');
      }, 2800);
    }
  };

  const toggleIndicator = (key: keyof IndicatorToggles) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isPositive = (quote?.change ?? 0) >= 0;

  return (
    <div className="space-y-4 min-w-0">
      {/* Top Instrument Bar */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl p-3.5 sm:p-4 min-w-0 overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {/* Symbol Selector */}
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <label htmlFor="chart-symbol-select" className="sr-only">
                Select instrument
              </label>
              <select
                id="chart-symbol-select"
                value={selectedSymbol}
                onChange={(e) => onSelectSymbol(e.target.value)}
                className="bg-[#161921] border border-[#D4AF37]/40 text-[#F1F2F6] text-sm font-semibold rounded-lg px-3 py-2 max-w-full focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/60"
              >
                {INSTRUMENTS.map((item) => (
                  <option key={item.symbol} value={item.symbol} className="bg-[#111318]">
                    {item.symbol} — {item.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Price & Change */}
            <div className="flex flex-wrap items-baseline gap-3">
              <span
                data-testid="chart-live-price"
                className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-[#F1F2F6]"
              >
                {spotRef
                  ? formatPrice(spotRef.mid, decimals)
                  : quote?.price !== null && quote?.price !== undefined
                    ? formatPrice(quote.price, decimals)
                    : '—'}
              </span>
              {spotRef && (
                <span
                  data-testid="quote-bid-ask"
                  className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-[#C8CEDB] bg-[#161921] border border-[#232733] px-2.5 py-1 rounded-md"
                >
                  <span className="text-[#8E96A8]">
                    Bid <span className="text-[#F1F2F6] font-semibold">{formatPrice(spotRef.bid, decimals)}</span>
                  </span>
                  <span className="text-[#3A4052]" aria-hidden="true">·</span>
                  <span className="text-[#8E96A8]">
                    Ask <span className="text-[#F1F2F6] font-semibold">{formatPrice(spotRef.ask, decimals)}</span>
                  </span>
                  <span className="hidden sm:inline text-[#3A4052]" aria-hidden="true">·</span>
                  <span className="hidden sm:inline text-[#8E96A8]">
                    Spread <span className="text-[#D4AF37]">{formatPrice(spotRef.spread, decimals)}</span>
                  </span>
                </span>
              )}
              {!discrepancy.instrumentMismatch &&
                quote?.change !== null &&
                quote?.change !== undefined &&
                quote.changePercent !== null && (
                  <span
                    className={`text-sm font-mono font-medium tabular-nums ${
                      isPositive ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {formatSignedChange(quote.change, decimals)} ({formatSignedPercent(quote.changePercent)})
                  </span>
                )}
              <FeedStatusLabel
                allowWrap
                status={spotRef ? 'live' : candleData?.feedStatus ?? quote?.feedStatus ?? 'disconnected'}
                delayMinutes={spotRef ? 0 : candleData?.delayMinutes ?? quote?.delayMinutes ?? 0}
                provider={spotRef ? spotRef.provider : candleData?.provider ?? quote?.provider}
                updatedAt={spotRef ? spotRef.updatedAt : quote?.updatedAt ?? candleData?.updatedAt}
              />
              <span
                data-testid="analysis-only-badge"
                className="text-[11px] font-semibold tracking-wide text-[#D4AF37] border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-2 py-0.5 rounded whitespace-nowrap"
              >
                ANALYSIS ONLY — NO TRADING
              </span>
            </div>
          </div>

          {/* Primary Chart Actions: Watchlist + Create Alert */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleWatchlist(selectedSymbol)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isWatched
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E6C55A]'
                  : 'bg-[#161921] border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/40'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${isWatched ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`}
                aria-hidden="true"
              />
              {isWatched ? 'Watchlisted' : 'Watchlist'}
            </button>
            <button
              type="button"
              onClick={() => onOpenCreateAlert(selectedSymbol)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
            >
              <BellPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Set Alert
            </button>
          </div>
        </div>

        {/* Data Discrepancy Warning Banner (Transparent Spot vs Futures / Provider Basis Audit) */}
        {discrepancy.isMaterial && spotRef && (
          <div
            role="status"
            data-testid="data-discrepancy-warning"
            className="mt-2.5 p-2.5 rounded-lg bg-[#1D170B] border border-[#D4AF37]/45 text-xs space-y-1.5 min-w-0 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-start sm:items-center gap-2 font-semibold text-[#F59E0B] min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[#F59E0B]" aria-hidden="true" />
                <span className="min-w-0 break-words">{discrepancy.headline}</span>
              </div>
              <FeedStatusLabel
                allowWrap
                status={activeFeedStatus}
                delayMinutes={candleData?.delayMinutes ?? 0}
                provider={activeProvider}
                updatedAt={candleData?.updatedAt}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-0.5 font-mono tabular-nums text-[11px]">
              <div className="bg-[#111318] border border-[#232733] rounded-md px-2.5 py-1.5 min-w-0">
                <div className="text-[#8E96A8] font-sans text-[10px] uppercase tracking-wider">
                  Live Spot {selectedSymbol} (MT5 Ref)
                </div>
                <div className="text-[#10B981] font-semibold mt-0.5 break-words">
                  Bid {formatPrice(spotRef.bid, decimals)} · Ask {formatPrice(spotRef.ask, decimals)}
                </div>
                <div className="text-[#7E8699] mt-0.5 truncate">
                  {spotRef.provider} · {formatUtcTime(spotRef.updatedAt)}
                </div>
              </div>

              <div className="bg-[#111318] border border-[#232733] rounded-md px-2.5 py-1.5 min-w-0">
                <div className="text-[#8E96A8] font-sans text-[10px] uppercase tracking-wider">
                  Chart OHLC Candles ({candleData?.upstreamSymbol ?? selectedSymbol})
                </div>
                <div className="text-[#E6C55A] font-semibold mt-0.5 break-words">
                  Last {formatPrice(chartQuote?.price ?? latestCandleClose, decimals)} ({candleData?.instrumentType?.toUpperCase() ?? 'FEED'})
                </div>
                <div className="text-[#7E8699] mt-0.5 truncate">
                  {activeProvider} · {formatUtcTime(candleData?.updatedAt)}
                </div>
              </div>

              <div className="bg-[#111318] border border-[#232733] rounded-md px-2.5 py-1.5 min-w-0">
                <div className="text-[#8E96A8] font-sans text-[10px] uppercase tracking-wider">
                  Measured Feed Difference
                </div>
                <div className="text-[#F59E0B] font-semibold mt-0.5">
                  {discrepancy.delta !== null
                    ? `${discrepancy.delta >= 0 ? '+' : ''}${formatPrice(discrepancy.delta, decimals)}`
                    : '—'}{' '}
                  ({discrepancy.deltaPercent !== null ? `${discrepancy.deltaPercent >= 0 ? '+' : ''}${discrepancy.deltaPercent.toFixed(2)}%` : '—'})
                </div>
                <div className="text-[#7E8699] font-sans mt-0.5 truncate">
                  Unmodified raw feeds · Never artificially shifted
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#C8CEDB] leading-snug break-words">
              {discrepancy.explanation}
            </p>
          </div>
        )}

        {/* Session Stats Strip */}
        <div className="mt-3 pt-3 border-t border-[#232733] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#8E96A8]">
          <span>
            Chart Feed{' '}
            <span className="text-[#D4D8E2] font-medium ml-1">{activeProvider}</span>
          </span>
          <span>
            Open{' '}
            <span className="font-mono tabular-nums text-[#F1F2F6] ml-1">
              {formatPrice((chartQuote ?? quote)?.open, decimals)}
            </span>
          </span>
          <span>
            Day High{' '}
            <span className="font-mono tabular-nums text-[#10B981] ml-1">
              {formatPrice((chartQuote ?? quote)?.dayHigh, decimals)}
            </span>
          </span>
          <span>
            Day Low{' '}
            <span className="font-mono tabular-nums text-[#EF4444] ml-1">
              {formatPrice((chartQuote ?? quote)?.dayLow, decimals)}
            </span>
          </span>
          <span>
            Prev Close{' '}
            <span className="font-mono tabular-nums text-[#F1F2F6] ml-1">
              {formatPrice((chartQuote ?? quote)?.previousClose, decimals)}
            </span>
          </span>
        </div>

        {/* Real-Time Bullish vs Bearish Market Sentiment Progress Bar */}
        <div
          data-testid="market-sentiment-widget"
          className="mt-3 pt-3 border-t border-[#1D212C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[#8E96A8] font-medium whitespace-nowrap">
                Market Sentiment
              </span>
              <span
                data-testid="sentiment-bias-label"
                className={`font-semibold whitespace-nowrap ${
                  !sentiment.isAvailable
                    ? 'text-[#7E8699]'
                    : sentiment.biasLabel.includes('Bullish')
                      ? 'text-[#10B981]'
                      : sentiment.biasLabel.includes('Bearish')
                        ? 'text-[#EF4444]'
                        : 'text-[#D4AF37]'
                }`}
              >
                {sentiment.biasLabel}
              </span>
              {sentiment.isAvailable && (
                <span className="hidden md:inline text-[11px] text-[#6E7689] whitespace-nowrap">
                  · Trend: {sentiment.signals.trend} · Momentum: {sentiment.signals.momentum} · Session: {sentiment.signals.session}
                </span>
              )}
            </div>

            {sentiment.isAvailable ? (
              <div className="flex items-center gap-3 font-mono tabular-nums text-xs shrink-0">
                <span data-testid="sentiment-bullish-pct" className="text-[#10B981] font-semibold">
                  Bullish {sentiment.bullishPercent}%
                </span>
                <span data-testid="sentiment-bearish-pct" className="text-[#EF4444] font-semibold">
                  Bearish {sentiment.bearishPercent}%
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-[#7E8699]">Awaiting live market feed</span>
            )}
          </div>

          <div
            role="meter"
            aria-label="Real-time Bullish vs Bearish market sentiment"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={sentiment.bullishPercent}
            aria-valuetext={
              sentiment.isAvailable
                ? `${sentiment.bullishPercent}% Bullish, ${sentiment.bearishPercent}% Bearish (${sentiment.biasLabel})`
                : 'Sentiment unavailable'
            }
            className="w-full h-2 rounded-full bg-[#1B1F2A] overflow-hidden flex items-center"
          >
            {sentiment.isAvailable ? (
              <>
                <div
                  data-testid="sentiment-bullish-bar"
                  className="h-full bg-gradient-to-r from-[#059669] to-[#10B981] transition-all duration-500"
                  style={{ width: `${sentiment.bullishPercent}%` }}
                />
                <div className="w-[2px] h-full bg-[#0A0B0E] shrink-0" aria-hidden="true" />
                <div
                  data-testid="sentiment-bearish-bar"
                  className="h-full bg-gradient-to-r from-[#EF4444] to-[#DC2626] transition-all duration-500"
                  style={{ width: `${sentiment.bearishPercent}%` }}
                />
              </>
            ) : (
              <div className="w-full h-full bg-[#2A2F3D]" />
            )}
          </div>
        </div>
      </div>

      {/* Main Chart Card */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        {/* Timeframe + Chart Type + Settings Toolbar */}
        <div className="px-3 py-2.5 border-b border-[#232733] flex flex-wrap items-center justify-between gap-2">
          {/* Timeframe Selector (1m to 1M) */}
          <div className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto" role="group" aria-label="Chart timeframe">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === tf
                    ? 'bg-[#D4AF37] text-[#0A0B0E] font-semibold'
                    : 'text-[#A1A8B8] hover:text-[#F1F2F6] hover:bg-[#1B1F2A]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Chart Type + Zoom + Settings */}
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <div className="flex items-center gap-1 bg-[#0A0B0E] p-0.5 rounded-lg border border-[#232733] overflow-x-auto max-w-full">
              <CandleIcon className="w-3.5 h-3.5 text-[#D4AF37] ml-2 mr-1 shrink-0" aria-hidden="true" />
              {CHART_TYPES.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => onChangeChartType(ct.id)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartType === ct.id
                      ? 'bg-[#1D222E] text-[#E6C55A] font-medium'
                      : 'text-[#8E96A8] hover:text-[#F1F2F6]'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom in chart"
                onClick={() => setZoomTrigger((z) => ({ dir: 'in', seq: z.seq + 1 }))}
                className="p-1.5 rounded-md border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6] hover:border-[#3A4052]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Zoom out chart"
                onClick={() => setZoomTrigger((z) => ({ dir: 'out', seq: z.seq + 1 }))}
                className="p-1.5 rounded-md border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6] hover:border-[#3A4052]"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reset chart zoom"
                onClick={() => setZoomTrigger((z) => ({ dir: 'reset', seq: z.seq + 1 }))}
                className="p-1.5 rounded-md border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6] hover:border-[#3A4052]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Chart Settings Toggle */}
            <div className="relative">
              <button
                type="button"
                aria-label="Chart settings"
                aria-expanded={showSettings}
                onClick={() => setShowSettings((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  showSettings
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E6C55A]'
                    : 'border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                Settings
              </button>

              {showSettings && (
                <div className="absolute right-0 mt-2 w-60 z-30 bg-[#161921] border border-[#2E3342] rounded-xl p-3.5 shadow-xl space-y-2.5">
                  <div className="text-xs font-semibold text-[#F1F2F6] pb-1.5 border-b border-[#232733]">
                    Chart Appearance
                  </div>
                  {(
                    [
                      ['showGrid', 'Show Gridlines'],
                      ['showOhlcLegend', 'Show OHLC Legend'],
                      ['showAlertLines', 'Show Alert Lines'],
                      ['showPriceLine', 'Show Live Price Line'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between text-xs text-[#C8CEDB] cursor-pointer"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={settings[key]}
                        onChange={() => setSettings((prev) => ({ ...prev, [key]: !prev[key] }))}
                        className="accent-[#D4AF37] w-3.5 h-3.5"
                      />
                    </label>
                  ))}
                  <div className="pt-1.5 border-t border-[#232733]">
                    <div className="text-xs text-[#8E96A8] mb-1.5">Candle Palette</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, colorTheme: 'classic' }))}
                        className={`px-2 py-1 text-xs rounded border ${
                          settings.colorTheme === 'classic'
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E6C55A]'
                            : 'border-[#232733] text-[#A1A8B8]'
                        }`}
                      >
                        Emerald / Red
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, colorTheme: 'gold' }))}
                        className={`px-2 py-1 text-xs rounded border ${
                          settings.colorTheme === 'gold'
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E6C55A]'
                            : 'border-[#232733] text-[#A1A8B8]'
                        }`}
                      >
                        Gold / Slate
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* High-Resolution Screenshot Studio + 1-Click Quick Download */}
            <div className="inline-flex items-center rounded-md overflow-hidden border border-[#D4AF37]/45 shrink-0">
              <button
                type="button"
                data-testid="open-export-studio-btn"
                aria-label="Open high-resolution chart screenshot and export studio"
                title="Preview and export high-resolution PNG with EMA 200, indicators, market bias & disclaimer"
                disabled={!canExportSnapshot}
                onClick={() => setExportModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  !canExportSnapshot
                    ? 'text-[#5D6475] cursor-not-allowed'
                    : 'bg-[#D4AF37]/12 text-[#E6C55A] hover:bg-[#D4AF37]/22'
                }`}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Screenshot
              </button>
              <button
                type="button"
                data-testid="export-chart-png-btn"
                aria-label="Quick download high-resolution PNG"
                title="Instant 2x HD PNG download"
                disabled={!canExportSnapshot || exportStatus === 'exporting'}
                onClick={handleExportSnapshot}
                className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border-l border-[#D4AF37]/35 transition-colors whitespace-nowrap ${
                  !canExportSnapshot
                    ? 'text-[#5D6475] cursor-not-allowed'
                    : exportStatus === 'saved'
                      ? 'bg-[#10B981]/20 text-[#34D399]'
                      : exportStatus === 'error'
                        ? 'bg-[#EF4444]/20 text-[#F87171]'
                        : 'bg-[#D4AF37]/10 text-[#E6C55A] hover:bg-[#D4AF37]/22'
                }`}
              >
                {exportStatus === 'saved' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {exportStatus === 'saved'
                  ? 'Saved'
                  : exportStatus === 'exporting'
                    ? '...'
                    : 'PNG'}
              </button>
            </div>

            {/* Historical OHLCV + Technical Indicators CSV Export */}
            <button
              type="button"
              data-testid="export-chart-csv-btn"
              aria-label="Export historical OHLCV and technical indicators as CSV"
              title="Download historical OHLCV candles + EMA 200, RSI, MACD, ADX, Bollinger, ATR & VWAP as CSV"
              disabled={!canExportSnapshot}
              onClick={handleExportCsv}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                !canExportSnapshot
                  ? 'border-[#232733] text-[#5D6475] cursor-not-allowed'
                  : csvStatus === 'saved'
                    ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                    : csvStatus === 'error'
                      ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                      : 'border-[#2E3342] bg-[#161921] text-[#C8CEDB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A]'
              }`}
            >
              {csvStatus === 'saved' ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {csvStatus === 'saved' ? 'Saved CSV' : csvStatus === 'error' ? 'CSV Error' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* Top Drawing Toolbar — Row 1: Strictly 4 Primary Icons (12px spacing), Row 2: Secondary Drawing Tools */}
        <div className="px-3 py-2.5 border-b border-[#232733] bg-[#0D0F14] space-y-2">
          {/* Row 1: Strictly 4 Primary Drawing Icons (Trendline, Horizontal Line, Box, Eraser — exact 12px gap) */}
          <div
            data-testid="drawing-toolbar-primary"
            role="toolbar"
            aria-label="Primary drawing tools"
            className="flex items-center gap-[12px]"
          >
            {PRIMARY_DRAWING_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.label}
                  aria-label={tool.label}
                  aria-pressed={active}
                  onClick={() => setActiveTool(active ? 'cursor' : tool.id)}
                  className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                    active
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0A0B0E]'
                      : 'bg-[#111318] border-[#232733] text-[#C8CEDB] hover:text-[#E6C55A] hover:border-[#D4AF37]/50'
                  }`}
                >
                  <Icon className="w-[20px] h-[20px] shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          {/* Row 2: Secondary Drawing Tools + Technical Indicators */}
          <div className="pt-2 border-t border-[#1A1E29] flex flex-col gap-2.5">
            <div
              data-testid="drawing-toolbar-secondary"
              role="toolbar"
              aria-label="Additional drawing tools"
              className="flex flex-wrap items-center gap-2"
            >
              {SECONDARY_DRAWING_TOOLS.map((tool) => {
                const Icon = tool.icon;
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    title={tool.label}
                    aria-label={tool.label}
                    aria-pressed={active}
                    onClick={() => setActiveTool(tool.id)}
                    className={`h-8 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/60 text-[#E6C55A] font-medium'
                        : 'bg-[#111318] border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6] hover:border-[#3A4052]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">{tool.shortLabel}</span>
                    <span className="hidden sm:inline">{tool.label}</span>
                  </button>
                );
              })}
              {symbolDrawingsCount > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Undo last drawing"
                    title="Undo last drawing"
                    onClick={() => onUndoDrawing(selectedSymbol)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-[#232733] bg-[#111318] text-[#A1A8B8] hover:text-[#F1F2F6] shrink-0"
                  >
                    <Undo2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Clear all drawings"
                    title="Clear all drawings"
                    onClick={() => onClearDrawings(selectedSymbol)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-[#232733] bg-[#111318] text-[#EF4444]/85 hover:text-[#EF4444] shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* Technical Indicators (Overlays + Expandable Sub-Panels — EMA 200 is the ONLY standalone MA) */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" role="group" aria-label="Technical indicators">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#7E8699]">Overlays</span>
                {(
                  [
                    ['ema200', 'EMA 200'],
                    ['bollinger', 'Bollinger (20,2)'],
                    ['vwap', 'VWAP'],
                    ['supportResistance', 'S&R'],
                    ['orderBlocks', 'Order Blocks'],
                    ['marketStructure', 'BOS / CHoCH'],
                    ['liquidity', 'Liquidity'],
                    ['wickAnalysis', 'Wick'],
                    ['powerOfThree', 'PO3'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-testid={`toggle-ind-${key}`}
                    aria-pressed={indicators[key]}
                    onClick={() => toggleIndicator(key)}
                    className={`px-2 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      indicators[key]
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E6C55A] font-medium'
                        : 'bg-transparent border-[#232733] text-[#8E96A8] hover:text-[#F1F2F6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#7E8699]">Panels</span>
                {(
                  [
                    ['rsi', 'RSI 14'],
                    ['macd', 'MACD'],
                    ['adx', 'ADX 14'],
                    ['volume', 'Volume'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-testid={`toggle-panel-${key}`}
                    aria-pressed={indicators[key]}
                    onClick={() => toggleIndicator(key)}
                    className={`px-2 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      indicators[key]
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E6C55A] font-medium'
                        : 'bg-transparent border-[#232733] text-[#8E96A8] hover:text-[#F1F2F6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Canvas Chart */}
        <CandlestickChart
          symbol={selectedSymbol}
          timeframe={timeframe}
          decimals={decimals}
          candles={candles}
          chartType={chartType}
          indicators={indicators}
          settings={settings}
          activeTool={activeTool}
          drawings={drawings}
          onAddDrawing={(d) => {
            onAddDrawing(d);
            setActiveTool('cursor');
          }}
          onRemoveDrawing={onRemoveDrawing}
          alerts={alerts}
          isLoading={isLoadingCandles}
          feedStatus={candleData?.feedStatus ?? 'disconnected'}
          errorMessage={candleData?.errorMessage}
          onRetry={onRetryCandles}
          zoomTrigger={zoomTrigger}
          exportCanvasRef={chartCanvasRef}
          onChangeTimeframe={onChangeTimeframe}
        />
      </div>

      {/* Multi-Indicator Analysis Dashboard, Educational Guides & Smart Money */}
      <MultiIndicatorDashboard
        analysis={analysis}
        timeframe={timeframe}
        decimals={decimals}
      />

      {/* High-Resolution Chart Screenshot & Export Studio Modal */}
      <ChartExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        sourceCanvas={chartCanvasRef.current}
        symbol={selectedSymbol}
        instrumentName={inst.name}
        exchange={inst.exchange}
        timeframe={timeframe}
        chartType={chartType}
        decimals={decimals}
        quote={quote}
        candles={candles}
        indicators={indicators}
        summary={summary}
        analysis={analysis}
        feedStatus={activeFeedStatus}
        delayMinutes={candleData?.delayMinutes ?? quote?.delayMinutes ?? 0}
        provider={activeProvider}
        dataTimestamp={quote?.updatedAt ?? candleData?.updatedAt}
      />
    </div>
  );
}
