export type AssetCategory = 'metals' | 'forex' | 'crypto' | 'indices' | 'commodities';

export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w' | '1M';

export type ChartType = 'candles' | 'hollow' | 'bars' | 'line' | 'area';

export type DrawingTool = 'cursor' | 'trendline' | 'hline' | 'box' | 'eraser' | 'fibonacci' | 'measure';

export type FeedStatus = 'live' | 'stale' | 'delayed' | 'unavailable' | 'error' | 'disconnected' | 'sample';

export type TwelveDataStatus = 'LIVE' | 'DELAYED' | 'UNAVAILABLE' | 'ERROR';

export type InstrumentFeedType = 'spot' | 'futures' | 'index' | 'unknown';

export interface SpotReferenceQuote {
  symbol: string;
  provider: string;
  instrumentType: 'spot';
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  updatedAt: string; // Exact exchange UTC ISO timestamp
}

export type AppScreen =
  | 'home'
  | 'charts'
  | 'markets'
  | 'watchlist'
  | 'alerts'
  | 'news'
  | 'calendar'
  | 'tools'
  | 'profile';

export interface InstrumentDefinition {
  symbol: string;
  twelveDataSymbol: string;
  yahooSymbol: string;
  binanceSymbol?: string;
  name: string;
  shortName: string;
  category: AssetCategory;
  quoteCurrency: string;
  exchange: string;
  decimals: number;
  pipSize: number;
  contractSize: number;
  description: string;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  shortName: string;
  category: AssetCategory;
  exchange: string;
  quoteCurrency: string;
  decimals: number;
  price: number | null;
  bid?: number | null;
  ask?: number | null;
  spread?: number | null;
  previousClose: number | null;
  open: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  change: number | null;
  changePercent: number | null;
  volume: number | null;
  updatedAt: string;
  feedStatus: FeedStatus;
  delayMinutes: number;
  provider: string;
  instrumentType?: InstrumentFeedType;
  upstreamSymbol?: string;
  spotReference?: SpotReferenceQuote | null;
  errorMessage?: string;
}

export interface LiveTickEvent {
  symbol: string;
  price: number;
  bid?: number | null;
  ask?: number | null;
  spread?: number | null;
  change?: number | null;
  changePercent?: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  updatedAt: string;
  provider: string;
  feedStatus: FeedStatus;
  instrumentType?: InstrumentFeedType;
  source: 'websocket' | 'rest';
}

export interface Candle {
  time: number; // Unix timestamp in seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleResponse {
  symbol: string;
  timeframe: Timeframe;
  decimals: number;
  candles: Candle[];
  quote: MarketQuote | null;
  updatedAt: string;
  feedStatus: FeedStatus;
  delayMinutes: number;
  provider: string;
  instrumentType?: InstrumentFeedType;
  upstreamSymbol?: string;
  spotReference?: SpotReferenceQuote | null;
  twelveDataStatus?: TwelveDataStatus;
  twelveDataMessage?: string;
  errorMessage?: string;
}

export interface IndicatorToggles {
  ema200: boolean;
  bollinger: boolean;
  vwap: boolean;
  supportResistance: boolean;
  orderBlocks: boolean;
  marketStructure: boolean;
  liquidity: boolean;
  wickAnalysis: boolean;
  powerOfThree: boolean;
  rsi: boolean;
  macd: boolean;
  adx: boolean;
  volume: boolean;
}

export interface ChartSettings {
  showGrid: boolean;
  showOhlcLegend: boolean;
  showAlertLines: boolean;
  showPriceLine: boolean;
  colorTheme: 'classic' | 'gold';
}

export interface ChartPoint {
  time: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: Exclude<DrawingTool, 'cursor' | 'eraser'>;
  symbol: string;
  start: ChartPoint;
  end: ChartPoint;
}

export type AlertCondition = 'above' | 'below';
export type AlertStatus = 'active' | 'triggered' | 'paused';

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  note: string;
  status: AlertStatus;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
}

export type CalendarImpact = 'high' | 'medium' | 'low';

export interface EconomicEvent {
  id: string;
  timestamp: string; // ISO UTC
  currency: string;
  country: string;
  title: string;
  impact: CalendarImpact;
  actual: string | null;
  forecast: string;
  previous: string;
  category: 'Monetary Policy' | 'Inflation' | 'Employment' | 'Growth' | 'Energy & Metals';
  relevance: string;
  affectedInstruments: string[];
  details: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  category: AssetCategory | 'macro';
  relatedSymbols: string[];
  feedStatus: FeedStatus;
}

export interface PivotLevels {
  r2: number;
  r1: number;
  pivot: number;
  s1: number;
  s2: number;
}

export type MarketBiasState = 'BIAS: UP' | 'BIAS: DOWN' | 'NEUTRAL';

export interface TechnicalSummary {
  currentPrice: number | null;
  ema200: number | null;
  priceDiffFromEma200: number | null;
  priceDiffPercentFromEma200: number | null;
  marketBias: MarketBiasState;
  rsi14: number | null;
  rsiState: 'Oversold' | 'Neutral' | 'Overbought';
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  macdBias: 'Bullish' | 'Bearish' | 'Neutral';
  adx14: number | null;
  plusDI: number | null;
  minusDI: number | null;
  bollingerUpper: number | null;
  bollingerMiddle: number | null;
  bollingerLower: number | null;
  bollingerBandwidthPct: number | null;
  atr14: number | null;
  atrPercent: number | null;
  vwap: number | null;
  hasReliableVolume: boolean;
  currentVolume: number | null;
  averageVolume20: number | null;
  volumeRatio: number | null;
  pivots: PivotLevels | null;
}

export interface UserPreferences {
  displayName: string;
  email: string;
  accountCurrency: 'USD' | 'EUR' | 'GBP';
  defaultTimeframe: Timeframe;
  defaultChartType: ChartType;
  defaultRiskPercent: number;
  timezone: 'UTC' | 'Local';
  refreshIntervalSec: 15 | 30 | 60;
  alertSoundEnabled: boolean;
}
