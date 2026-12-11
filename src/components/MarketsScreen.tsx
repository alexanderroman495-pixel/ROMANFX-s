import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BellPlus, Check, FileSpreadsheet, Loader2, RefreshCw, Search, Star } from 'lucide-react';
import { CATEGORY_LABELS } from '../data/instruments';
import type { AssetCategory, MarketQuote } from '../types/market';
import { marketApi } from '../utils/api';
import { downloadCandlesIndicatorsCsv, downloadMarketsOverviewCsv } from '../utils/csvExport';
import { formatPrice, formatSignedChange, formatSignedPercent } from '../utils/formatters';
import { FeedStatusLabel } from './FeedStatusLabel';
import { Sparkline } from './Sparkline';

const GLOBAL_MARKETS_IMAGE = '/src/assets/images/romanfx_global_markets_1796981297659.jpg';

const CATEGORY_TABS: Array<{ id: 'all' | AssetCategory; label: string }> = [
  { id: 'all', label: 'All Markets' },
  { id: 'metals', label: 'Precious Metals' },
  { id: 'forex', label: 'Forex' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'indices', label: 'Indices' },
  { id: 'commodities', label: 'Commodities' },
];

interface MarketsScreenProps {
  markets: MarketQuote[];
  isLoading: boolean;
  onRefresh: () => void;
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string) => void;
  onOpenCreateAlert: (symbol: string) => void;
}

export function MarketsScreen({
  markets,
  isLoading,
  onRefresh,
  watchlist,
  onToggleWatchlist,
  onOpenChart,
  onOpenCreateAlert,
}: MarketsScreenProps) {
  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tableCsvStatus, setTableCsvStatus] = useState<'idle' | 'saved'>('idle');
  const [rowCsvState, setRowCsvState] = useState<Record<string, 'loading' | 'saved' | 'error'>>({});
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const filteredMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return markets.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.exchange.toLowerCase().includes(q)
      );
    });
  }, [markets, category, searchQuery]);

  const handleExportMarketsCsv = () => {
    if (filteredMarkets.length === 0) return;
    downloadMarketsOverviewCsv(filteredMarkets, category);
    setTableCsvStatus('saved');
    const id = window.setTimeout(() => setTableCsvStatus('idle'), 2400);
    timersRef.current.push(id);
  };

  const handleExportRowHistoryCsv = async (quote: MarketQuote) => {
    if (rowCsvState[quote.symbol] === 'loading') return;
    setRowCsvState((prev) => ({ ...prev, [quote.symbol]: 'loading' }));
    try {
      const candleResp = await marketApi.getCandles(quote.symbol, '1h');
      if (!candleResp.candles || candleResp.candles.length === 0) {
        throw new Error('No historical candles available');
      }
      downloadCandlesIndicatorsCsv({
        symbol: quote.symbol,
        timeframe: '1h',
        decimals: quote.decimals,
        candles: candleResp.candles,
        provider: candleResp.provider || quote.provider,
        feedStatus: candleResp.feedStatus || quote.feedStatus,
      });
      setRowCsvState((prev) => ({ ...prev, [quote.symbol]: 'saved' }));
      const id = window.setTimeout(() => {
        setRowCsvState((prev) => {
          const next = { ...prev };
          delete next[quote.symbol];
          return next;
        });
      }, 2400);
      timersRef.current.push(id);
    } catch {
      setRowCsvState((prev) => ({ ...prev, [quote.symbol]: 'error' }));
      const id = window.setTimeout(() => {
        setRowCsvState((prev) => {
          const next = { ...prev };
          delete next[quote.symbol];
          return next;
        });
      }, 2800);
      timersRef.current.push(id);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#F1F2F6]">Global Markets</h1>
          <p className="text-sm text-[#8E96A8] mt-0.5">
            Precious Metals, Forex, Crypto, Indices, and Commodities via secure backend feeds.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-[#7E8699] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search XAUUSD, EURUSD, BTC..."
              aria-label="Search market instruments"
              className="w-full bg-[#111318] border border-[#232733] rounded-lg pl-9 pr-3 py-2 text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]/60"
            />
          </div>
          <button
            type="button"
            data-testid="export-markets-csv-btn"
            disabled={filteredMarkets.length === 0}
            onClick={handleExportMarketsCsv}
            aria-label="Export filtered markets snapshot as CSV"
            title="Download filtered markets table as CSV for offline spreadsheet analysis"
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              filteredMarkets.length === 0
                ? 'bg-[#111318] border-[#232733] text-[#5D6475] cursor-not-allowed'
                : tableCsvStatus === 'saved'
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                  : 'bg-[#111318] border-[#D4AF37]/40 text-[#E6C55A] hover:bg-[#D4AF37]/15 hover:border-[#D4AF37]/70'
            }`}
          >
            {tableCsvStatus === 'saved' ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {tableCsvStatus === 'saved' ? 'Saved CSV' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh market quotes"
            className="p-2.5 rounded-lg bg-[#111318] border border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A] transition-colors shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#D4AF37]' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Market categories">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={category === tab.id}
            onClick={() => setCategory(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              category === tab.id
                ? 'bg-[#D4AF37] text-[#0A0B0E]'
                : 'bg-[#111318] border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Markets Table */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        {isLoading && markets.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="h-12 rounded bg-[#161921] animate-pulse" />
            ))}
          </div>
        ) : filteredMarkets.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-[#A1A8B8] mb-3">
              No instruments matched "{searchQuery}" in this category.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategory('all');
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232733] text-[11px] font-medium text-[#7E8699]">
                  <th className="py-3 pl-3 sm:pl-4 pr-1.5 sm:pr-2">Instrument</th>
                  <th className="py-3 px-2 hidden lg:table-cell">Category</th>
                  <th className="py-3 px-2 hidden sm:table-cell">Trend</th>
                  <th className="py-3 px-1.5 sm:px-2 text-right">Price</th>
                  <th className="py-3 px-1.5 sm:px-2 text-right">24h</th>
                  <th className="py-3 px-2 text-right hidden md:table-cell">Day Range</th>
                  <th className="py-3 px-2 hidden xl:table-cell">Feed</th>
                  <th className="py-3 pl-1.5 sm:pl-2 pr-3 sm:pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D212B] text-sm">
                {filteredMarkets.map((q) => {
                  const watched = watchlist.includes(q.symbol);
                  const up = (q.changePercent ?? 0) >= 0;
                  return (
                    <tr key={q.symbol} className="hover:bg-[#161921]/85 transition-colors">
                      <td className="py-3 pl-3 sm:pl-4 pr-1.5 sm:pr-2">
                        <div className="flex items-center gap-2 sm:gap-2.5">
                          <button
                            type="button"
                            aria-label={`${watched ? 'Remove' : 'Add'} ${q.symbol} watchlist`}
                            onClick={() => onToggleWatchlist(q.symbol)}
                            className={`transition-colors shrink-0 ${
                              watched ? 'text-[#D4AF37]' : 'text-[#525A6D] hover:text-[#D4AF37]'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${watched ? 'fill-[#D4AF37]' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F1F2F6] text-xs sm:text-sm">{q.symbol}</div>
                            <div className="text-[11px] sm:text-xs text-[#8E96A8] truncate max-w-[92px] sm:max-w-none">{q.name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs text-[#8E96A8] hidden lg:table-cell">
                        {CATEGORY_LABELS[q.category]}
                      </td>
                      <td className="py-3 px-2 hidden sm:table-cell">
                        <Sparkline quote={q} width={64} height={22} />
                      </td>
                      <td className="py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums font-semibold text-xs sm:text-sm text-[#F1F2F6]">
                        {formatPrice(q.price, q.decimals)}
                      </td>
                      <td
                        className={`py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums text-xs sm:text-sm ${
                          q.changePercent === null
                            ? 'text-[#8E96A8]'
                            : up
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                        }`}
                      >
                        <div className="font-medium">
                          {q.changePercent !== null ? formatSignedPercent(q.changePercent) : '—'}
                        </div>
                        <div className="text-[10px] sm:text-[11px] opacity-80">
                          {q.change !== null ? formatSignedChange(q.change, q.decimals) : ''}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-[#A1A8B8] hidden md:table-cell">
                        {formatPrice(q.dayLow, q.decimals)} – {formatPrice(q.dayHigh, q.decimals)}
                      </td>
                      <td className="py-3 px-2 hidden xl:table-cell">
                        <FeedStatusLabel status={q.feedStatus} delayMinutes={q.delayMinutes} compact />
                      </td>
                      <td className="py-3 pl-1.5 sm:pl-2 pr-3 sm:pr-4 text-right">
                        <div className="inline-flex items-center gap-1 sm:gap-1.5">
                          <button
                            type="button"
                            data-testid={`export-market-row-csv-${q.symbol}`}
                            aria-label={`Download ${q.symbol} 1h OHLCV and indicators CSV`}
                            title={`Download ${q.symbol} 1h historical OHLCV & technical indicators CSV`}
                            disabled={rowCsvState[q.symbol] === 'loading'}
                            onClick={() => handleExportRowHistoryCsv(q)}
                            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                              rowCsvState[q.symbol] === 'saved'
                                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                                : rowCsvState[q.symbol] === 'error'
                                  ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                                  : 'border-[#232733] text-[#A1A8B8] hover:text-[#E6C55A] hover:border-[#D4AF37]/50'
                            }`}
                          >
                            {rowCsvState[q.symbol] === 'loading' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
                            ) : rowCsvState[q.symbol] === 'saved' ? (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span className="hidden sm:inline">
                              {rowCsvState[q.symbol] === 'saved'
                                ? 'Saved'
                                : rowCsvState[q.symbol] === 'error'
                                  ? 'N/A'
                                  : 'CSV'}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Set alert for ${q.symbol}`}
                            onClick={() => onOpenCreateAlert(q.symbol)}
                            className="hidden sm:inline-flex p-1.5 rounded-md border border-[#232733] text-[#A1A8B8] hover:text-[#D4AF37] hover:border-[#D4AF37]/50 transition-colors"
                          >
                            <BellPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenChart(q.symbol)}
                            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold rounded-md bg-[#161921] border border-[#D4AF37]/30 text-[#E6C55A] hover:bg-[#D4AF37] hover:text-[#0A0B0E] transition-colors whitespace-nowrap"
                          >
                            Chart
                            <ArrowRight className="w-3 h-3 hidden sm:inline" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explore Global Markets Banner */}
      <div className="relative overflow-hidden rounded-xl border border-[#232733] bg-[#111318] p-5 flex items-center justify-between gap-4">
        <img
          src={GLOBAL_MARKETS_IMAGE}
          alt="Metallic gold wireframe globe"
          referrerPolicy="no-referrer"
          className="absolute right-0 top-0 h-full w-1/2 sm:w-2/5 object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#111318] via-[#111318]/90 to-transparent" />
        <div className="relative z-10 max-w-lg">
          <h2 className="text-base font-semibold text-[#F1F2F6]">Explore Global Markets</h2>
          <p className="text-xs text-[#A1A8B8] mt-1">
            Precious Metals · Forex · Crypto · Indices · Commodities — Click any instrument to inspect live candlestick structure, indicators, and pivot levels.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenChart('XAUUSD')}
          className="relative z-10 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
        >
          Launch XAUUSD
        </button>
      </div>
    </div>
  );
}
