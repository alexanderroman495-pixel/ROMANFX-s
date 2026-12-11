import { ArrowRight, BellPlus, CalendarClock, Newspaper, Star } from 'lucide-react';
import type {
  AppScreen,
  EconomicEvent,
  FeedStatus,
  MarketQuote,
  NewsArticle,
} from '../types/market';
import {
  formatCalendarTime,
  formatPrice,
  formatRelativeTime,
  formatSignedPercent,
} from '../utils/formatters';
import { FeedStatusLabel } from './FeedStatusLabel';
import { Sparkline } from './Sparkline';

const HERO_BULL_IMAGE = '/src/assets/images/romanfx_hero_bull_1796981297328.jpg';
const GOLD_BULLION_IMAGE = '/src/assets/images/romanfx_gold_bullion_1796981296880.jpg';

interface HomeScreenProps {
  markets: MarketQuote[];
  marketsStatus: FeedStatus;
  isLoadingMarkets: boolean;
  watchlist: string[];
  news: NewsArticle[];
  calendarEvents: EconomicEvent[];
  onNavigate: (screen: AppScreen) => void;
  onOpenChart: (symbol: string) => void;
  onOpenCreateAlert: (symbol: string) => void;
  onToggleWatchlist: (symbol: string) => void;
}

export function HomeScreen({
  markets,
  marketsStatus,
  isLoadingMarkets,
  watchlist,
  news,
  calendarEvents,
  onNavigate,
  onOpenChart,
  onOpenCreateAlert,
  onToggleWatchlist,
}: HomeScreenProps) {
  const quoteBySymbol = new Map(markets.map((m) => [m.symbol, m]));
  const xau = quoteBySymbol.get('XAUUSD');
  const eurusd = quoteBySymbol.get('EURUSD');
  const btcusd = quoteBySymbol.get('BTCUSD');
  const us500 = quoteBySymbol.get('US500');

  const watchedQuotes = watchlist
    .map((sym) => quoteBySymbol.get(sym))
    .filter((q): q is MarketQuote => Boolean(q))
    .slice(0, 6);

  const previewNews = news.slice(0, 4);
  const upcomingHighEvents = calendarEvents
    .filter((e) => e.impact === 'high')
    .slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-[#D4AF37]/25 bg-[#111318] min-h-[220px] sm:min-h-[250px] flex items-center">
        <img
          src={HERO_BULL_IMAGE}
          alt="Metallic gold bull sculpture on dark obsidian background"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0A]/95 via-[#0A0A0A]/85 to-[#0A0A0A]/45 sm:via-[#0A0A0A]/80 sm:to-[#0A0A0A]/20" />

        <div className="relative z-10 p-6 sm:p-8 max-w-xl space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#A1A8B8]">
            <span className="font-semibold tracking-wider text-[#E6C55A]">ROMANFX</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold tracking-wide text-[#D4AF37]">
              ANALYSIS ONLY — NO TRADING
            </span>
            <span aria-hidden="true">·</span>
            <FeedStatusLabel
              status={marketsStatus}
              isLoading={isLoadingMarkets && markets.length === 0}
              compact
            />
          </div>

          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#F1F2F6] leading-tight">
            PROFESSIONAL MARKET ANALYSIS
          </h1>
          <p className="text-sm sm:text-base text-[#C4CAD8] leading-relaxed">
            Real-time Gold (XAUUSD), Bitcoin (BTCUSD), Forex, Indices, and Commodities market monitoring with EMA 200 trend structure, Order Blocks, Wick Analysis, Power of Three, and live price alerts.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenChart('XAUUSD')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#D4AF37] text-[#0A0A0A] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
            >
              Open XAUUSD Chart
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onOpenCreateAlert('XAUUSD')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-[#D4AF37]/40 bg-[#0A0A0A]/70 text-[#E6C55A] hover:bg-[#161921] transition-colors whitespace-nowrap shrink-0"
            >
              <BellPlus className="w-4 h-4" aria-hidden="true" />
              Set Gold Alert
            </button>
          </div>
        </div>
      </section>

      {/* Market Overview 4-Card Strip */}
      <section aria-labelledby="overview-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="overview-heading" className="text-base font-semibold text-[#F1F2F6]">
            Market Overview
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('markets')}
            className="text-xs font-medium text-[#D4AF37] hover:text-[#E6C55A] inline-flex items-center gap-1"
          >
            All Markets
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Featured XAUUSD Gold Card with Bullion Visual */}
          <button
            type="button"
            onClick={() => onOpenChart('XAUUSD')}
            className="group relative overflow-hidden text-left rounded-xl border border-[#D4AF37]/35 bg-[#111318] p-4 hover:border-[#D4AF37]/70 transition-colors"
          >
            <img
              src={GOLD_BULLION_IMAGE}
              alt="Stacked brushed gold bullion bars"
              referrerPolicy="no-referrer"
              className="absolute right-0 top-0 h-full w-1/2 object-cover opacity-35 group-hover:opacity-45 transition-opacity"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#111318] via-[#111318]/90 to-transparent" />
            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#E6C55A]">XAUUSD · Gold</span>
                <FeedStatusLabel
                  status={xau?.feedStatus ?? 'unavailable'}
                  isLoading={isLoadingMarkets && !xau}
                  compact
                />
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-[#F1F2F6]">
                {isLoadingMarkets && !xau ? '...' : formatPrice(xau?.price, 2)}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span
                  className={`font-mono tabular-nums font-medium ${
                    (xau?.changePercent ?? 0) >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {xau?.changePercent !== null && xau?.changePercent !== undefined
                    ? formatSignedPercent(xau.changePercent)
                    : '—'}
                </span>
                <span className="text-[#8E96A8]">Precious Metals</span>
              </div>
            </div>
          </button>

          {/* Secondary Market Leaders */}
          {[
            { q: eurusd, label: 'EURUSD · Forex Major', fallbackSym: 'EURUSD', decimals: 5, cat: 'Forex' },
            { q: btcusd, label: 'BTCUSD · Bitcoin', fallbackSym: 'BTCUSD', decimals: 2, cat: 'Crypto' },
            { q: us500, label: 'US500 · S&P 500', fallbackSym: 'US500', decimals: 2, cat: 'Indices' },
          ].map(({ q, label, fallbackSym, decimals, cat }) => {
            const up = (q?.changePercent ?? 0) >= 0;
            return (
              <button
                key={fallbackSym}
                type="button"
                onClick={() => onOpenChart(fallbackSym)}
                className="text-left rounded-xl border border-[#232733] bg-[#111318] p-4 hover:border-[#D4AF37]/45 transition-colors space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#D4D8E2]">{label}</span>
                  <FeedStatusLabel status={q?.feedStatus ?? 'unavailable'} compact />
                </div>
                <div className="flex items-end justify-between gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[#F1F2F6]">
                    {isLoadingMarkets && !q ? '...' : formatPrice(q?.price, decimals)}
                  </span>
                  {q && <Sparkline quote={q} width={56} height={22} />}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      up ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {q?.changePercent !== null && q?.changePercent !== undefined
                      ? formatSignedPercent(q.changePercent)
                      : '—'}
                  </span>
                  <span className="text-[#8E96A8]">{cat}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Market Watch (Watchlist Preview) */}
      <section aria-labelledby="market-watch-heading" className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#232733] flex items-center justify-between">
          <div>
            <h2 id="market-watch-heading" className="text-base font-semibold text-[#F1F2F6]">
              Market Watch
            </h2>
            <p className="text-xs text-[#8E96A8] mt-0.5">
              Quick overview of your tracked instruments
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('watchlist')}
            className="text-xs font-medium text-[#D4AF37] hover:text-[#E6C55A] inline-flex items-center gap-1"
          >
            Manage Watchlist
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {isLoadingMarkets && watchedQuotes.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 rounded bg-[#161921] animate-pulse" />
            ))}
          </div>
        ) : watchedQuotes.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#8E96A8] mb-3">Your watchlist is currently empty.</p>
            <button
              type="button"
              onClick={() => onNavigate('markets')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
            >
              Browse Markets
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232733] text-[11px] font-medium text-[#7E8699]">
                  <th className="py-2.5 pl-4 pr-2">Instrument</th>
                  <th className="py-2.5 px-2 hidden sm:table-cell">Trend</th>
                  <th className="py-2.5 px-2 text-right">Last Price</th>
                  <th className="py-2.5 px-2 text-right">24h Change</th>
                  <th className="py-2.5 px-2 hidden md:table-cell">Status</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D212B] text-sm">
                {watchedQuotes.map((q) => {
                  const up = (q.changePercent ?? 0) >= 0;
                  return (
                    <tr key={q.symbol} className="hover:bg-[#161921]/80 transition-colors">
                      <td className="py-3 pl-4 pr-2">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            aria-label={`Remove ${q.symbol} from watchlist`}
                            onClick={() => onToggleWatchlist(q.symbol)}
                            className="text-[#D4AF37] hover:text-[#E6C55A]"
                          >
                            <Star className="w-3.5 h-3.5 fill-[#D4AF37]" aria-hidden="true" />
                          </button>
                          <div>
                            <div className="font-semibold text-[#F1F2F6]">{q.symbol}</div>
                            <div className="text-xs text-[#8E96A8]">{q.name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 hidden sm:table-cell">
                        <Sparkline quote={q} width={64} height={22} />
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums font-medium text-[#F1F2F6]">
                        {formatPrice(q.price, q.decimals)}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-mono tabular-nums font-medium ${
                          q.changePercent === null
                            ? 'text-[#8E96A8]'
                            : up
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                        }`}
                      >
                        {q.changePercent !== null ? formatSignedPercent(q.changePercent) : '—'}
                      </td>
                      <td className="py-3 px-2 hidden md:table-cell">
                        <FeedStatusLabel status={q.feedStatus} delayMinutes={q.delayMinutes} compact />
                      </td>
                      <td className="py-3 pl-2 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenChart(q.symbol)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4AF37] hover:text-[#E6C55A] whitespace-nowrap"
                        >
                          Open chart
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom 2-Column Split: Latest News & Upcoming Economic Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Financial News Preview */}
        <section className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#232733] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F1F2F6]">Latest Market News</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="text-xs font-medium text-[#D4AF37] hover:text-[#E6C55A]"
            >
              See All
            </button>
          </div>

          <div className="divide-y divide-[#1D212B] flex-1">
            {previewNews.length === 0 ? (
              <div className="p-6 text-sm text-[#8E96A8]">
                No live headlines available at the moment.
              </div>
            ) : (
              previewNews.map((article) => (
                <a
                  key={article.id}
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-4 hover:bg-[#161921] transition-colors"
                >
                  <div className="text-sm font-medium text-[#F1F2F6] leading-snug mb-1.5">
                    {article.title}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#8E96A8]">
                    <span>{article.source}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(article.publishedAt)}</span>
                    {article.relatedSymbols.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#D4AF37]">
                          {article.relatedSymbols.slice(0, 2).join(', ')}
                        </span>
                      </>
                    )}
                  </div>
                </a>
              ))
            )}
          </div>
        </section>

        {/* Upcoming High-Impact Economic Events Preview */}
        <section className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#232733] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F1F2F6]">Upcoming High-Impact Events</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="text-xs font-medium text-[#D4AF37] hover:text-[#E6C55A]"
            >
              Full Calendar
            </button>
          </div>

          <div className="divide-y divide-[#1D212B] flex-1">
            {upcomingHighEvents.length === 0 ? (
              <div className="p-6 text-sm text-[#8E96A8]">No upcoming events scheduled.</div>
            ) : (
              upcomingHighEvents.map((ev) => {
                const { dateLabel, timeLabel } = formatCalendarTime(ev.timestamp);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('calendar')}
                    className="w-full text-left p-4 hover:bg-[#161921] transition-colors flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#8E96A8]">
                        <span className="font-mono font-semibold text-[#F1F2F6]">{ev.currency}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {dateLabel} · {timeLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#EF4444] font-medium">High Impact</span>
                      </div>
                      <div className="text-sm font-medium text-[#F1F2F6]">{ev.title}</div>
                    </div>
                    <div className="text-right text-xs font-mono tabular-nums shrink-0">
                      <div className="text-[#D4AF37]">Fcst {ev.forecast}</div>
                      <div className="text-[#8E96A8]">Prev {ev.previous}</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
