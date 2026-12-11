import { useMemo, useState } from 'react';
import { ArrowRight, BellPlus, Plus, Search, Star, X } from 'lucide-react';
import { CATEGORY_LABELS, INSTRUMENTS } from '../data/instruments';
import type { MarketQuote } from '../types/market';
import { formatPrice, formatSignedChange, formatSignedPercent } from '../utils/formatters';
import { FeedStatusLabel } from './FeedStatusLabel';
import { Sparkline } from './Sparkline';

interface WatchlistScreenProps {
  watchlist: string[];
  markets: MarketQuote[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string) => void;
  onOpenCreateAlert: (symbol: string) => void;
}

export function WatchlistScreen({
  watchlist,
  markets,
  onToggleWatchlist,
  onOpenChart,
  onOpenCreateAlert,
}: WatchlistScreenProps) {
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const quoteBySymbol = useMemo(
    () => new Map(markets.map((m) => [m.symbol, m])),
    [markets],
  );

  const watchedItems = useMemo(
    () =>
      watchlist
        .map((sym) => quoteBySymbol.get(sym))
        .filter((q): q is MarketQuote => Boolean(q)),
    [watchlist, quoteBySymbol],
  );

  const availableToAdd = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return INSTRUMENTS.filter((inst) => {
      if (watchlist.includes(inst.symbol)) return false;
      if (!q) return true;
      return (
        inst.symbol.toLowerCase().includes(q) ||
        inst.name.toLowerCase().includes(q) ||
        CATEGORY_LABELS[inst.category].toLowerCase().includes(q)
      );
    });
  }, [watchlist, pickerSearch]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#F1F2F6]">Watchlist</h1>
          <p className="text-sm text-[#8E96A8] mt-0.5">
            Track your selected market instruments across Metals, Forex, Crypto, Indices, and Commodities.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddPicker((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Instrument
        </button>
      </div>

      {/* Add Instrument Panel */}
      {showAddPicker && (
        <div className="bg-[#111318] border border-[#D4AF37]/35 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E6C55A]">Add to Watchlist</h2>
            <button
              type="button"
              aria-label="Close add instrument panel"
              onClick={() => setShowAddPicker(false)}
              className="text-[#8E96A8] hover:text-[#F1F2F6]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#7E8699] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Filter available instruments..."
              aria-label="Filter available instruments"
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg pl-9 pr-3 py-2 text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]/60"
            />
          </div>
          {availableToAdd.length === 0 ? (
            <p className="text-xs text-[#8E96A8]">All matching instruments are already on your watchlist.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              {availableToAdd.map((inst) => (
                <button
                  key={inst.symbol}
                  type="button"
                  onClick={() => onToggleWatchlist(inst.symbol)}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[#161921] border border-[#232733] hover:border-[#D4AF37]/50 text-left transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#F1F2F6]">{inst.symbol}</div>
                    <div className="text-[11px] text-[#8E96A8]">{inst.name}</div>
                  </div>
                  <Plus className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Watchlist Content */}
      {watchedItems.length === 0 ? (
        <div className="bg-[#111318] border border-[#232733] rounded-xl p-12 text-center space-y-3">
          <Star className="w-8 h-8 text-[#D4AF37]/50 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F1F2F6]">No Instruments Watched Yet</h2>
          <p className="text-sm text-[#8E96A8] max-w-md mx-auto">
            Add Gold (XAUUSD), Forex majors, Crypto, or Indices to monitor live market moves from one streamlined desk.
          </p>
          <button
            type="button"
            onClick={() => setShowAddPicker(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add First Instrument
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {watchedItems.map((q) => {
            const up = (q.changePercent ?? 0) >= 0;
            return (
              <div
                key={q.symbol}
                className="bg-[#111318] border border-[#232733] rounded-xl p-4 flex flex-col justify-between gap-4 hover:border-[#D4AF37]/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold text-[#F1F2F6]">{q.symbol}</span>
                      <span className="text-xs text-[#8E96A8]">· {CATEGORY_LABELS[q.category]}</span>
                    </div>
                    <div className="text-xs text-[#8E96A8] mt-0.5">{q.name}</div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${q.symbol} from watchlist`}
                    onClick={() => onToggleWatchlist(q.symbol)}
                    className="p-1 text-[#D4AF37] hover:text-[#EF4444] transition-colors"
                  >
                    <Star className="w-4 h-4 fill-[#D4AF37]" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono text-2xl font-semibold tabular-nums text-[#F1F2F6]">
                      {formatPrice(q.price, q.decimals)}
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums mt-0.5 ${
                        q.changePercent === null
                          ? 'text-[#8E96A8]'
                          : up
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                      }`}
                    >
                      {q.change !== null && q.changePercent !== null
                        ? `${formatSignedChange(q.change, q.decimals)} (${formatSignedPercent(q.changePercent)})`
                        : '—'}
                    </div>
                  </div>
                  <Sparkline quote={q} width={76} height={28} />
                </div>

                <div className="pt-3 border-t border-[#1D212B] flex items-center justify-between gap-2">
                  <FeedStatusLabel status={q.feedStatus} delayMinutes={q.delayMinutes} compact />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Create alert for ${q.symbol}`}
                      onClick={() => onOpenCreateAlert(q.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A]"
                    >
                      <BellPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChart(q.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#D4AF37]/15 text-[#E6C55A] hover:bg-[#D4AF37] hover:text-[#0A0B0E] transition-colors"
                    >
                      Chart
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
