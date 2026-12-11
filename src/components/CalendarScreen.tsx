import { useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Search } from 'lucide-react';
import type { CalendarImpact, EconomicEvent, FeedStatus } from '../types/market';
import { formatCalendarTime } from '../utils/formatters';
import { FeedStatusLabel } from './FeedStatusLabel';

type DateRangeFilter = 'all' | 'today' | 'tomorrow' | 'week';

interface CalendarScreenProps {
  events: EconomicEvent[];
  feedStatus: FeedStatus;
  isLoading: boolean;
  onOpenChart: (symbol: string) => void;
}

const CURRENCIES = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CNY'] as const;

export function CalendarScreen({
  events,
  feedStatus,
  isLoading,
  onOpenChart,
}: CalendarScreenProps) {
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>('all');
  const [impactFilter, setImpactFilter] = useState<'all' | CalendarImpact>('all');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredEvents = useMemo(() => {
    const now = new Date();
    const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const startOfTomorrow = startOfToday + 86_400_000;
    const endOfTomorrow = startOfTomorrow + 86_400_000;
    const q = searchQuery.trim().toLowerCase();

    return events.filter((ev) => {
      const ts = new Date(ev.timestamp).getTime();
      if (dateFilter === 'today' && (ts < startOfToday || ts >= startOfTomorrow)) return false;
      if (dateFilter === 'tomorrow' && (ts < startOfTomorrow || ts >= endOfTomorrow)) return false;
      if (impactFilter !== 'all' && ev.impact !== impactFilter) return false;
      if (currencyFilter !== 'ALL' && ev.currency !== currencyFilter) return false;
      if (
        q &&
        !ev.title.toLowerCase().includes(q) &&
        !ev.country.toLowerCase().includes(q) &&
        !ev.currency.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, dateFilter, impactFilter, currencyFilter, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-[#F1F2F6]">Economic Calendar</h1>
            <FeedStatusLabel status={feedStatus} />
          </div>
          <p className="text-sm text-[#8E96A8] mt-0.5">
            High-impact central bank decisions, inflation prints, and macro releases with market sensitivity details.
          </p>
        </div>

        <div className="relative sm:w-64">
          <Search
            className="w-4 h-4 text-[#7E8699] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search CPI, FOMC, ECB..."
            aria-label="Search economic events"
            className="w-full bg-[#111318] border border-[#232733] rounded-lg pl-9 pr-3 py-2 text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]/60"
          />
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Date Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Date range">
          {(
            [
              ['all', 'All Upcoming'],
              ['today', 'Today'],
              ['tomorrow', 'Tomorrow'],
              ['week', 'This Week'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={dateFilter === id}
              onClick={() => setDateFilter(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                dateFilter === id
                  ? 'bg-[#D4AF37] text-[#0A0B0E]'
                  : 'bg-[#111318] border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Impact + Currency Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#111318] p-1 rounded-lg border border-[#232733]">
            {(['all', 'high', 'medium', 'low'] as const).map((imp) => (
              <button
                key={imp}
                type="button"
                onClick={() => setImpactFilter(imp)}
                className={`px-2.5 py-1 text-xs rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  impactFilter === imp
                    ? 'bg-[#1D222E] text-[#E6C55A] font-semibold'
                    : 'text-[#8E96A8] hover:text-[#F1F2F6]'
                }`}
              >
                {imp === 'all' ? 'All Impact' : imp}
              </button>
            ))}
          </div>

          <label htmlFor="calendar-currency-select" className="sr-only">
            Filter by currency
          </label>
          <select
            id="calendar-currency-select"
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="bg-[#111318] border border-[#232733] rounded-lg px-3 py-1.5 text-xs font-medium text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
          >
            {CURRENCIES.map((cur) => (
              <option key={cur} value={cur} className="bg-[#111318]">
                {cur === 'ALL' ? 'All Currencies' : cur}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Calendar Table */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        {isLoading && events.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 rounded bg-[#161921] animate-pulse" />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Calendar className="w-8 h-8 text-[#D4AF37]/50 mx-auto" aria-hidden="true" />
            <p className="text-sm text-[#A1A8B8]">No economic events match the active filters.</p>
            <button
              type="button"
              onClick={() => {
                setDateFilter('all');
                setImpactFilter('all');
                setCurrencyFilter('ALL');
                setSearchQuery('');
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
            >
              Reset Calendar Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#1D212B]">
            {/* Desktop Column Header */}
            <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2.5 text-[11px] font-medium text-[#7E8699] border-b border-[#232733]">
              <div className="col-span-2">Date / Time</div>
              <div className="col-span-1">Cur.</div>
              <div className="col-span-4">Event</div>
              <div className="col-span-2">Impact</div>
              <div className="col-span-1 text-right">Actual</div>
              <div className="col-span-1 text-right">Forecast</div>
              <div className="col-span-1 text-right">Previous</div>
            </div>

            {filteredEvents.map((ev) => {
              const { dateLabel, timeLabel } = formatCalendarTime(ev.timestamp);
              const isExpanded = expandedId === ev.id;
              const impactColor =
                ev.impact === 'high'
                  ? 'text-[#EF4444]'
                  : ev.impact === 'medium'
                    ? 'text-[#D4AF37]'
                    : 'text-[#8E96A8]';
              const impactBars = ev.impact === 'high' ? 3 : ev.impact === 'medium' ? 2 : 1;

              return (
                <div key={ev.id} className="hover:bg-[#161921]/70 transition-colors">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                    className="w-full text-left px-4 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center"
                  >
                    <div className="md:col-span-2 font-mono tabular-nums text-xs">
                      <div className="text-[#F1F2F6]">{dateLabel}</div>
                      <div className="text-[#8E96A8]">{timeLabel}</div>
                    </div>

                    <div className="md:col-span-1 font-mono text-xs font-semibold text-[#E6C55A]">
                      {ev.currency}
                    </div>

                    <div className="md:col-span-4">
                      <div className="text-sm font-medium text-[#F1F2F6] flex items-center gap-2">
                        <span>{ev.title}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#8E96A8] shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#8E96A8] shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <div className="text-xs text-[#8E96A8] mt-0.5">
                        {ev.country} · {ev.category}
                      </div>
                    </div>

                    <div className={`md:col-span-2 flex items-center gap-2 text-xs font-semibold ${impactColor}`}>
                      <span className="inline-flex items-end gap-0.5" aria-hidden="true">
                        {[1, 2, 3].map((bar) => (
                          <span
                            key={bar}
                            className={`w-1 rounded-xs ${
                              bar <= impactBars
                                ? ev.impact === 'high'
                                  ? 'bg-[#EF4444]'
                                  : ev.impact === 'medium'
                                    ? 'bg-[#D4AF37]'
                                    : 'bg-[#8E96A8]'
                                : 'bg-[#2A2F3D]'
                            }`}
                            style={{ height: `${bar * 4 + 2}px` }}
                          />
                        ))}
                      </span>
                      <span className="capitalize">{ev.impact} Impact</span>
                    </div>

                    <div className="md:col-span-1 md:text-right font-mono tabular-nums text-xs">
                      <span className="md:hidden text-[#7E8699] mr-1">Act:</span>
                      <span className={ev.actual ? 'text-[#10B981] font-semibold' : 'text-[#6E7689]'}>
                        {ev.actual ?? 'Pending'}
                      </span>
                    </div>

                    <div className="md:col-span-1 md:text-right font-mono tabular-nums text-xs text-[#F1F2F6]">
                      <span className="md:hidden text-[#7E8699] mr-1">Fcst:</span>
                      {ev.forecast}
                    </div>

                    <div className="md:col-span-1 md:text-right font-mono tabular-nums text-xs text-[#8E96A8]">
                      <span className="md:hidden text-[#7E8699] mr-1">Prev:</span>
                      {ev.previous}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-1 border-t border-[#1D212B] bg-[#0D0F14] space-y-2.5 text-xs">
                      <p className="text-[#C8CEDB] leading-relaxed max-w-4xl">{ev.details}</p>
                      <p className="text-[#A1A8B8]">
                        <span className="text-[#E6C55A] font-medium">Market Relevance:</span>{' '}
                        {ev.relevance}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[#7E8699]">Inspect affected charts:</span>
                        {ev.affectedInstruments.map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => onOpenChart(sym)}
                            className="font-mono font-semibold text-[#D4AF37] hover:text-[#E6C55A] hover:underline"
                          >
                            {sym}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
