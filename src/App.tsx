import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellPlus,
  Calculator,
  CalendarClock,
  CandlestickChart,
  Home,
  LayoutGrid,
  Menu,
  MessageSquare,
  Newspaper,
  Star,
  User,
  X,
} from 'lucide-react';
import { DEFAULT_WATCHLIST_SYMBOLS } from './data/instruments';
import type {
  AlertCondition,
  AppScreen,
  CandleResponse,
  ChartDrawing,
  ChartType,
  EconomicEvent,
  FeedStatus,
  MarketQuote,
  NewsArticle,
  PriceAlert,
  Timeframe,
  UserPreferences,
} from './types/market';
import { evaluateClientAlerts, toggleWatchlistSymbol } from './utils/alerts';
import { marketApi } from './utils/api';
import { applyLivePriceToCandles, classifyFeedFreshness } from './utils/candleEngine';
import { shouldApplyLiveTickToCandles } from './utils/feedDiscrepancy';
import { formatPrice } from './utils/formatters';
import { AlertModal } from './components/AlertModal';
import { AlertsScreen } from './components/AlertsScreen';
import { AnalysisChatPanel } from './components/AnalysisChatPanel';
import { BrandMark } from './components/BrandMark';
import { CalendarScreen } from './components/CalendarScreen';
import { ChartsScreen } from './components/ChartsScreen';
import { HomeScreen } from './components/HomeScreen';
import { MarketsScreen } from './components/MarketsScreen';
import { NewsScreen } from './components/NewsScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { ToolsScreen } from './components/ToolsScreen';
import { WatchlistScreen } from './components/WatchlistScreen';

const STORAGE_KEYS = {
  watchlist: 'romanfx_watchlist_v1',
  alerts: 'romanfx_alerts_v1',
  drawings: 'romanfx_drawings_v1',
  preferences: 'romanfx_preferences_v1',
};

const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: 'Market Analyst',
  email: 'analyst@romanfx.io',
  accountCurrency: 'USD',
  defaultTimeframe: '1h',
  defaultChartType: 'candles',
  defaultRiskPercent: 1.0,
  timezone: 'UTC',
  refreshIntervalSec: 15,
  alertSoundEnabled: true,
};

const NAV_ITEMS: Array<{ id: AppScreen; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'charts', label: 'Charts', icon: CandlestickChart },
  { id: 'markets', label: 'Markets', icon: LayoutGrid },
  { id: 'watchlist', label: 'Watchlist', icon: Star },
  { id: 'alerts', label: 'Price Alerts', icon: Bell },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'calendar', label: 'Calendar', icon: CalendarClock },
  { id: 'tools', label: 'Tools', icon: Calculator },
  { id: 'profile', label: 'Profile', icon: User },
];

const MOBILE_TABS: Array<{ id: AppScreen; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'charts', label: 'Charts', icon: CandlestickChart },
  { id: 'markets', label: 'Markets', icon: LayoutGrid },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'profile', label: 'Profile', icon: User },
];

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Market & Chart state (starts with XAUUSD Gold)
  const [selectedSymbol, setSelectedSymbol] = useState('XAUUSD');
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadStorage(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES),
  );
  const [timeframe, setTimeframe] = useState<Timeframe>(preferences.defaultTimeframe);
  const [chartType, setChartType] = useState<ChartType>(preferences.defaultChartType);

  const [markets, setMarkets] = useState<MarketQuote[]>([]);
  const [marketsStatus, setMarketsStatus] = useState<FeedStatus>('unavailable');
  const [isLoadingMarkets, setIsLoadingMarkets] = useState(true);

  const [candleData, setCandleData] = useState<CandleResponse | null>(null);
  const [isLoadingCandles, setIsLoadingCandles] = useState(false);

  const [news, setNews] = useState<NewsArticle[]>([]);
  const [newsStatus, setNewsStatus] = useState<FeedStatus>('unavailable');
  const [newsProvider, setNewsProvider] = useState('Yahoo Finance RSS');
  const [isLoadingNews, setIsLoadingNews] = useState(true);

  const [calendarEvents, setCalendarEvents] = useState<EconomicEvent[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<FeedStatus>('sample');
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(true);

  const [watchlist, setWatchlist] = useState<string[]>(() =>
    loadStorage(STORAGE_KEYS.watchlist, [...DEFAULT_WATCHLIST_SYMBOLS]),
  );
  const [alerts, setAlerts] = useState<PriceAlert[]>(() =>
    loadStorage(STORAGE_KEYS.alerts, []),
  );
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() =>
    loadStorage(STORAGE_KEYS.drawings, []),
  );
  const [triggeredBanner, setTriggeredBanner] = useState<PriceAlert | null>(null);

  // Alert Modal state
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertModalSymbol, setAlertModalSymbol] = useState('XAUUSD');
  const [editingAlert, setEditingAlert] = useState<PriceAlert | null>(null);

  // Persist user collections to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(watchlist));
    } catch {
      // ignore storage quota issues
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alerts));
    } catch {
      // ignore
    }
  }, [alerts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.drawings, JSON.stringify(drawings));
    } catch {
      // ignore
    }
  }, [drawings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
    } catch {
      // ignore
    }
  }, [preferences]);

  // Fetch Markets
  const loadMarkets = useCallback(async () => {
    try {
      const res = await marketApi.getMarkets('all');
      setMarkets(res.markets);
      setMarketsStatus(res.feedStatus);
      setAlerts((prev) => {
        const { updated, newlyTriggered } = evaluateClientAlerts(prev, res.markets);
        if (newlyTriggered.length > 0 && preferences.alertSoundEnabled) {
          setTriggeredBanner(newlyTriggered[0]);
        }
        return updated;
      });
    } catch {
      setMarketsStatus('error');
    } finally {
      setIsLoadingMarkets(false);
    }
  }, [preferences.alertSoundEnabled]);

  // Fetch Candles for active symbol & timeframe
  const loadCandles = useCallback(async (sym: string, tf: Timeframe) => {
    setIsLoadingCandles(true);
    try {
      const res = await marketApi.getCandles(sym, tf);
      setCandleData(res);
    } catch {
      setCandleData({
        symbol: sym,
        timeframe: tf,
        decimals: 2,
        candles: [],
        quote: null,
        updatedAt: new Date().toISOString(),
        feedStatus: 'error',
        delayMinutes: 0,
        provider: 'Disconnected',
        errorMessage: 'Unable to reach ROMANFX market data backend.',
      });
    } finally {
      setIsLoadingCandles(false);
    }
  }, []);

  // Fetch News
  const loadNews = useCallback(async () => {
    setIsLoadingNews(true);
    try {
      const res = await marketApi.getNews('all');
      setNews(res.articles);
      setNewsStatus(res.feedStatus);
      setNewsProvider(res.provider);
    } catch {
      setNewsStatus('error');
    } finally {
      setIsLoadingNews(false);
    }
  }, []);

  // Fetch Economic Calendar
  const loadCalendar = useCallback(async () => {
    setIsLoadingCalendar(true);
    try {
      const res = await marketApi.getCalendar('all', 'ALL');
      setCalendarEvents(res.events);
      setCalendarStatus(res.feedStatus);
    } catch {
      setCalendarStatus('error');
    } finally {
      setIsLoadingCalendar(false);
    }
  }, []);

  // Initial Hydration from backend
  useEffect(() => {
    loadMarkets();
    loadNews();
    loadCalendar();
    marketApi
      .getAlerts()
      .then((res) => {
        if (res.alerts.length > 0) {
          setAlerts((local) => {
            const merged = new Map<string, PriceAlert>();
            for (const a of res.alerts) merged.set(a.id, a);
            for (const a of local) merged.set(a.id, a);
            return Array.from(merged.values());
          });
        }
      })
      .catch(() => {});
  }, [loadMarkets, loadNews, loadCalendar]);

  // Periodic live quote refresh
  useEffect(() => {
    const timer = setInterval(() => {
      loadMarkets();
    }, preferences.refreshIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [loadMarkets, preferences.refreshIntervalSec]);

  // Load candles whenever symbol or timeframe changes
  useEffect(() => {
    loadCandles(selectedSymbol, timeframe);
  }, [selectedSymbol, timeframe, loadCandles]);

  // Real-time live tick stream via backend WebSocket hub (Binance WS / Twelve Data WS)
  useEffect(() => {
    const unsubscribe = marketApi.subscribeLiveStream(
      selectedSymbol,
      (tick) => {
        if (!Number.isFinite(tick.price) || tick.price <= 0) return;
        const tickSec = Math.floor(Date.parse(tick.updatedAt) / 1000);
        if (!Number.isFinite(tickSec)) return;

        // 1. Update live forming candle ONLY when tick matches chart candle instrument type
        // (never inject Spot XAU/USD ticks into COMEX Futures GC=F candles; update spotReference instead)
        setCandleData((prev) => {
          if (!prev || prev.symbol !== tick.symbol) return prev;

          const nextSpotRef =
            tick.instrumentType === 'spot' &&
            tick.bid !== undefined &&
            tick.bid !== null &&
            tick.ask !== undefined &&
            tick.ask !== null
              ? {
                  symbol: tick.symbol,
                  provider: tick.provider,
                  instrumentType: 'spot' as const,
                  bid: tick.bid,
                  ask: tick.ask,
                  mid: tick.price,
                  spread:
                    tick.spread ??
                    Number(Math.max(0, tick.ask - tick.bid).toFixed(prev.decimals)),
                  updatedAt: tick.updatedAt,
                }
              : prev.spotReference ?? null;

          if (!shouldApplyLiveTickToCandles(prev.instrumentType, tick.instrumentType)) {
            return {
              ...prev,
              spotReference: nextSpotRef,
            };
          }

          const nextCandles = applyLivePriceToCandles(
            prev.candles,
            tick.price,
            tickSec,
            timeframe,
            prev.decimals,
          );
          const prevClose = prev.quote?.previousClose ?? prev.candles[0]?.open ?? tick.price;
          const change = Number((tick.price - prevClose).toFixed(prev.decimals));
          const changePercent =
            prevClose > 0 ? Number((((tick.price - prevClose) / prevClose) * 100).toFixed(2)) : 0;

          const updatedQuote: MarketQuote | null = prev.quote
            ? {
                ...prev.quote,
                price: tick.price,
                bid: tick.bid ?? prev.quote.bid,
                ask: tick.ask ?? prev.quote.ask,
                spread: tick.spread ?? prev.quote.spread,
                change: tick.change ?? change,
                changePercent: tick.changePercent ?? changePercent,
                dayHigh:
                  tick.dayHigh ??
                  (prev.quote.dayHigh !== null ? Math.max(prev.quote.dayHigh, tick.price) : tick.price),
                dayLow:
                  tick.dayLow ??
                  (prev.quote.dayLow !== null ? Math.min(prev.quote.dayLow, tick.price) : tick.price),
                updatedAt: tick.updatedAt,
                provider: tick.provider,
                feedStatus: 'live',
                delayMinutes: 0,
                spotReference: nextSpotRef,
              }
            : null;

          return {
            ...prev,
            candles: nextCandles,
            quote: updatedQuote,
            spotReference: nextSpotRef,
            updatedAt: tick.updatedAt,
            provider: tick.provider,
            feedStatus: 'live',
            delayMinutes: 0,
          };
        });

        // 2. Sync live quote across watchlist & overview cards and evaluate client price alerts
        setMarkets((prev) => {
          const nextMarkets = prev.map((m) => {
            if (m.symbol !== tick.symbol) return m;
            if (!shouldApplyLiveTickToCandles(m.instrumentType, tick.instrumentType)) {
              return m;
            }
            const prevClose = m.previousClose;
            const change =
              tick.change !== undefined && tick.change !== null
                ? tick.change
                : prevClose !== null
                  ? Number((tick.price - prevClose).toFixed(m.decimals))
                  : m.change;
            const changePercent =
              tick.changePercent !== undefined && tick.changePercent !== null
                ? tick.changePercent
                : prevClose !== null && prevClose > 0
                  ? Number((((tick.price - prevClose) / prevClose) * 100).toFixed(2))
                  : m.changePercent;
            const nextSpotRef =
              tick.instrumentType === 'spot' &&
              tick.bid !== undefined &&
              tick.bid !== null &&
              tick.ask !== undefined &&
              tick.ask !== null
                ? {
                    symbol: tick.symbol,
                    provider: tick.provider,
                    instrumentType: 'spot' as const,
                    bid: tick.bid,
                    ask: tick.ask,
                    mid: tick.price,
                    spread:
                      tick.spread ?? Number(Math.max(0, tick.ask - tick.bid).toFixed(m.decimals)),
                    updatedAt: tick.updatedAt,
                  }
                : m.spotReference;
            return {
              ...m,
              price: tick.price,
              bid: tick.bid ?? m.bid,
              ask: tick.ask ?? m.ask,
              spread: tick.spread ?? m.spread,
              change,
              changePercent,
              dayHigh:
                tick.dayHigh ?? (m.dayHigh !== null ? Math.max(m.dayHigh, tick.price) : null),
              dayLow:
                tick.dayLow ?? (m.dayLow !== null ? Math.min(m.dayLow, tick.price) : null),
              updatedAt: tick.updatedAt,
              provider: tick.provider,
              feedStatus: 'live' as const,
              delayMinutes: 0,
              spotReference: nextSpotRef,
            };
          });

          setAlerts((currentAlerts) => {
            const { updated, newlyTriggered } = evaluateClientAlerts(currentAlerts, nextMarkets);
            if (newlyTriggered.length > 0 && preferences.alertSoundEnabled) {
              setTriggeredBanner(newlyTriggered[0]);
            }
            return updated;
          });

          return nextMarkets;
        });
      },
      (status) => {
        if (status === 'disconnected') {
          setCandleData((prev) =>
            prev && prev.symbol === selectedSymbol && prev.feedStatus === 'live'
              ? { ...prev, feedStatus: 'stale' }
              : prev,
          );
        }
      },
    );

    return () => {
      unsubscribe();
    };
  }, [selectedSymbol, timeframe, preferences.alertSoundEnabled]);

  // Honest feed freshness monitor: transition LIVE -> STALE / DISCONNECTED if ticks stop arriving
  useEffect(() => {
    const timer = setInterval(() => {
      setCandleData((prev) => {
        if (!prev || prev.candles.length === 0) return prev;
        if (prev.feedStatus === 'live' || prev.feedStatus === 'stale') {
          const freshness = classifyFeedFreshness(prev.feedStatus, prev.updatedAt, Date.now());
          if (freshness !== prev.feedStatus) {
            return { ...prev, feedStatus: freshness };
          }
        }
        return prev;
      });
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  // Handlers
  const handleOpenChart = (symbol: string) => {
    setSelectedSymbol(symbol);
    setScreen('charts');
    setMobileDrawerOpen(false);
  };

  const handleToggleWatchlist = (symbol: string) => {
    setWatchlist((prev) => {
      const next = toggleWatchlistSymbol(prev, symbol);
      marketApi.saveWatchlist(next).catch(() => {});
      return next;
    });
  };

  const handleOpenCreateAlert = (symbol = selectedSymbol) => {
    setEditingAlert(null);
    setAlertModalSymbol(symbol);
    setAlertModalOpen(true);
  };

  const handleOpenEditAlert = (alert: PriceAlert) => {
    setEditingAlert(alert);
    setAlertModalSymbol(alert.symbol);
    setAlertModalOpen(true);
  };

  const handleSaveAlert = async (payload: {
    id?: string;
    symbol: string;
    condition: AlertCondition;
    targetPrice: number;
    note: string;
  }) => {
    if (payload.id) {
      try {
        const res = await marketApi.updateAlert(payload.id, {
          symbol: payload.symbol,
          condition: payload.condition,
          targetPrice: payload.targetPrice,
          note: payload.note,
        });
        setAlerts((prev) => prev.map((a) => (a.id === payload.id ? res.alert : a)));
      } catch {
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === payload.id
              ? {
                  ...a,
                  symbol: payload.symbol,
                  condition: payload.condition,
                  targetPrice: payload.targetPrice,
                  note: payload.note,
                  status: 'active',
                }
              : a,
          ),
        );
      }
      return;
    }

    const res = await marketApi.createAlert({
      symbol: payload.symbol,
      condition: payload.condition,
      targetPrice: payload.targetPrice,
      note: payload.note,
    });
    setAlerts((prev) => [res.alert, ...prev]);
  };

  const handleToggleAlertStatus = async (id: string, nextStatus: 'active' | 'paused') => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: nextStatus } : a)),
    );
    marketApi.setAlertStatus(id, nextStatus).catch(() => {});
  };

  const handleDeleteAlert = async (id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    marketApi.deleteAlert(id).catch(() => {});
  };

  const handleSavePreferences = async (next: UserPreferences) => {
    setPreferences(next);
    setTimeframe(next.defaultTimeframe);
    setChartType(next.defaultChartType);
    await marketApi.savePreferences(next).catch(() => {});
  };

  const activeQuote = markets.find((m) => m.symbol === selectedSymbol) ?? null;
  const activeAlertsCount = alerts.filter((a) => a.status === 'active').length;
  const currentScreenTitle =
    NAV_ITEMS.find((item) => item.id === screen)?.label ?? 'Home';

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#F1F2F6] flex">
      {/* Desktop Left Sidebar Navigation (232px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[232px] lg:fixed lg:inset-y-0 bg-[#0D0F14] border-r border-[#1F232F] z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#1F232F]">
          <BrandMark size={30} />
          <div className="min-w-0">
            <div className="font-display text-lg font-bold tracking-tight text-[#E6C55A] leading-none whitespace-nowrap">
              ROMANFX
            </div>
            <div className="text-[9px] font-semibold tracking-wider text-[#8E96A8] mt-1 whitespace-nowrap">
              MARKET ANALYSIS
            </div>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setScreen(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#D4AF37]/14 text-[#E6C55A]'
                    : 'text-[#A1A8B8] hover:text-[#F1F2F6] hover:bg-[#151822]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 ${active ? 'text-[#D4AF37]' : 'text-[#7E8699]'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && activeAlertsCount > 0 && (
                  <span className="font-mono text-xs text-[#D4AF37] tabular-nums">
                    {activeAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1F232F] space-y-1">
          <div className="text-[10px] font-semibold tracking-wider text-[#D4AF37]">
            ANALYSIS ONLY — NO TRADING
          </div>
          <div className="text-[11px] text-[#6E7689] leading-snug">
            Professional market analysis platform. No broker accounts or order execution.
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[232px] flex flex-col min-w-0">
        {/* Top Bar (Compact 56px mobile / 64px desktop) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[#0A0A0A]/95 backdrop-blur border-b border-[#1F232F] px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 lg:gap-4">
          {/* Left Zone: Brand on Mobile / Contextual Breadcrumb on Desktop */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-1.5 -ml-1 text-[#C8CEDB] hover:text-[#E6C55A] shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1.5 lg:hidden min-w-0">
              <BrandMark size={24} />
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-[#E6C55A] leading-none whitespace-nowrap">
                  ROMANFX
                </div>
                <div className="text-[8px] font-semibold tracking-tight text-[#8E96A8] whitespace-nowrap mt-0.5">
                  ANALYSIS ONLY — NO TRADING
                </div>
              </div>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm shrink-0">
              <span className="text-[#7E8699]">ROMANFX</span>
              <span className="text-[#3A4052]" aria-hidden="true">/</span>
              <span className="font-semibold text-[#F1F2F6] whitespace-nowrap">
                {currentScreenTitle}
              </span>
              <span className="ml-1.5 text-[10px] font-semibold tracking-wider text-[#D4AF37] border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5 rounded whitespace-nowrap">
                ANALYSIS ONLY — NO TRADING
              </span>
            </div>
          </div>

          {/* Center Quick Market Switcher (Desktop) */}
          <div className="hidden xl:flex items-center gap-3.5 2xl:gap-5 text-xs font-mono tabular-nums min-w-0 overflow-hidden">
            {(['XAUUSD', 'EURUSD', 'BTCUSD', 'US500'] as const).map((sym, idx) => {
              const q = markets.find((m) => m.symbol === sym);
              const up = (q?.changePercent ?? 0) >= 0;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => handleOpenChart(sym)}
                  className={`${idx === 3 ? 'hidden 2xl:inline-flex' : 'inline-flex'} items-center gap-1.5 text-[#A1A8B8] hover:text-[#F1F2F6] transition-colors whitespace-nowrap shrink-0`}
                >
                  <span className="font-semibold text-[#E6C55A]">{sym}</span>
                  <span className="text-[#F1F2F6]">
                    {q ? formatPrice(q.price, q.decimals) : '—'}
                  </span>
                  {q?.changePercent !== null && q?.changePercent !== undefined && (
                    <span className={up ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                      {up ? '+' : ''}
                      {q.changePercent.toFixed(2)}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Zone: Analysis Chat + Primary Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              data-testid="open-chat-btn"
              aria-expanded={chatOpen}
              aria-label={chatOpen ? 'Close ROMANFX Analysis Chat' : 'Open ROMANFX Analysis Chat'}
              onClick={() => setChatOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                chatOpen
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E6C55A]'
                  : 'bg-[#111318] border-[#D4AF37]/40 text-[#E6C55A] hover:bg-[#D4AF37]/15'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Chat</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenCreateAlert(selectedSymbol)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
            >
              <BellPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Create Alert</span>
              <span className="sm:hidden">Alert</span>
            </button>
          </div>
        </header>

        {/* Triggered Alert Banner */}
        {triggeredBanner && (
          <div
            role="status"
            className="mx-4 lg:mx-6 mt-4 px-4 py-3 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-between gap-4 text-xs"
          >
            <div>
              <strong className="text-[#E6C55A]">Price Alert Triggered:</strong>{' '}
              <span className="text-[#F1F2F6]">
                {triggeredBanner.symbol} crossed {triggeredBanner.condition}{' '}
                {triggeredBanner.targetPrice} (Live:{' '}
                {triggeredBanner.triggeredPrice ?? triggeredBanner.targetPrice})
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss triggered alert notification"
              onClick={() => setTriggeredBanner(null)}
              className="text-[#E6C55A] hover:text-[#F1F2F6]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Active Screen Viewport */}
        <main className="flex-1 p-4 lg:p-6 pb-[calc(88px+env(safe-area-inset-bottom,0px))] lg:pb-8 max-w-[1440px] w-full mx-auto">
          {screen === 'home' && (
            <HomeScreen
              markets={markets}
              marketsStatus={marketsStatus}
              isLoadingMarkets={isLoadingMarkets}
              watchlist={watchlist}
              news={news}
              calendarEvents={calendarEvents}
              onNavigate={setScreen}
              onOpenChart={handleOpenChart}
              onOpenCreateAlert={handleOpenCreateAlert}
              onToggleWatchlist={handleToggleWatchlist}
            />
          )}

          {screen === 'charts' && (
            <ChartsScreen
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
              chartType={chartType}
              onChangeChartType={setChartType}
              candleData={candleData}
              activeQuote={activeQuote}
              isLoadingCandles={isLoadingCandles}
              onRetryCandles={() => loadCandles(selectedSymbol, timeframe)}
              watchlist={watchlist}
              onToggleWatchlist={handleToggleWatchlist}
              alerts={alerts}
              onOpenCreateAlert={handleOpenCreateAlert}
              drawings={drawings}
              onAddDrawing={(d) => setDrawings((prev) => [...prev, d])}
              onRemoveDrawing={(id) =>
                setDrawings((prev) => prev.filter((item) => item.id !== id))
              }
              onUndoDrawing={(sym) =>
                setDrawings((prev) => {
                  const idx = [...prev].reverse().findIndex((item) => item.symbol === sym);
                  if (idx === -1) return prev;
                  const removeAt = prev.length - 1 - idx;
                  return prev.filter((_, i) => i !== removeAt);
                })
              }
              onClearDrawings={(sym) =>
                setDrawings((prev) => prev.filter((item) => item.symbol !== sym))
              }
            />
          )}

          {screen === 'markets' && (
            <MarketsScreen
              markets={markets}
              isLoading={isLoadingMarkets}
              onRefresh={loadMarkets}
              watchlist={watchlist}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenChart={handleOpenChart}
              onOpenCreateAlert={handleOpenCreateAlert}
            />
          )}

          {screen === 'watchlist' && (
            <WatchlistScreen
              watchlist={watchlist}
              markets={markets}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenChart={handleOpenChart}
              onOpenCreateAlert={handleOpenCreateAlert}
            />
          )}

          {screen === 'alerts' && (
            <AlertsScreen
              alerts={alerts}
              markets={markets}
              onOpenCreate={handleOpenCreateAlert}
              onOpenEdit={handleOpenEditAlert}
              onToggleStatus={handleToggleAlertStatus}
              onDelete={handleDeleteAlert}
              onOpenChart={handleOpenChart}
            />
          )}

          {screen === 'news' && (
            <NewsScreen
              articles={news}
              feedStatus={newsStatus}
              provider={newsProvider}
              isLoading={isLoadingNews}
              onRefresh={loadNews}
              onOpenChart={handleOpenChart}
            />
          )}

          {screen === 'calendar' && (
            <CalendarScreen
              events={calendarEvents}
              feedStatus={calendarStatus}
              isLoading={isLoadingCalendar}
              onOpenChart={handleOpenChart}
            />
          )}

          {screen === 'tools' && (
            <ToolsScreen
              markets={markets}
              defaultRiskPercent={preferences.defaultRiskPercent}
              accountCurrency={preferences.accountCurrency}
            />
          )}

          {screen === 'profile' && (
            <ProfileScreen
              preferences={preferences}
              onSavePreferences={handleSavePreferences}
              onResetWorkspace={() => setDrawings([])}
            />
          )}
        </main>
      </div>

      {/* Mobile Slide-Over Navigation Drawer (All 9 Screens) */}
      {mobileDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-[#0D0F14] border-r border-[#232733] flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1F232F]">
              <div className="flex items-center gap-2">
                <BrandMark size={26} />
                <span className="font-display text-base font-bold text-[#E6C55A]">ROMANFX</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1 text-[#8E96A8] hover:text-[#F1F2F6]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setScreen(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-[#D4AF37]/15 text-[#E6C55A]'
                        : 'text-[#A1A8B8] hover:text-[#F1F2F6]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Fixed 64px + safe-area inset, Flexbox, 5 equal-width items, 16px side padding, 24x24px icons, 11px labels) */}
      <nav
        aria-label="Mobile bottom navigation"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[calc(64px+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] px-[16px] bg-[#0D0F14]/98 backdrop-blur-md border-t border-[#1F232F] flex items-center"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = screen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setScreen(tab.id)}
              className={`flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-[4px] overflow-hidden transition-colors ${
                active ? 'text-[#D4AF37]' : 'text-[#8E96A8] hover:text-[#F1F2F6]'
              }`}
            >
              <Icon className="w-[24px] h-[24px] shrink-0" aria-hidden="true" />
              <span className="text-[11px] leading-[13px] font-medium whitespace-nowrap truncate max-w-full text-center">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Fixed 75vh ROMANFX Analysis Chat Panel (Full Width, Rounded Top Corners, Zero Bottom-Nav Overlap) */}
      <AnalysisChatPanel
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        selectedSymbol={selectedSymbol}
        timeframe={timeframe}
        markets={markets}
        candleData={candleData}
      />

      {/* Price Alert Create / Edit Modal */}
      <AlertModal
        isOpen={alertModalOpen}
        initialSymbol={alertModalSymbol}
        editingAlert={editingAlert}
        markets={markets}
        onClose={() => setAlertModalOpen(false)}
        onSave={handleSaveAlert}
      />
    </div>
  );
}
