import { useMemo, useState } from 'react';
import { Bell, BellPlus, Edit3, Pause, Play, Trash2 } from 'lucide-react';
import { INSTRUMENT_MAP } from '../data/instruments';
import type { AlertStatus, MarketQuote, PriceAlert } from '../types/market';
import { formatPrice, formatRelativeTime } from '../utils/formatters';

interface AlertsScreenProps {
  alerts: PriceAlert[];
  markets: MarketQuote[];
  onOpenCreate: (symbol?: string) => void;
  onOpenEdit: (alert: PriceAlert) => void;
  onToggleStatus: (id: string, nextStatus: 'active' | 'paused') => void;
  onDelete: (id: string) => void;
  onOpenChart: (symbol: string) => void;
}

export function AlertsScreen({
  alerts,
  markets,
  onOpenCreate,
  onOpenEdit,
  onToggleStatus,
  onDelete,
  onOpenChart,
}: AlertsScreenProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | AlertStatus>('all');
  const quoteMap = useMemo(() => new Map(markets.map((m) => [m.symbol, m])), [markets]);

  const filtered = useMemo(
    () => (statusFilter === 'all' ? alerts : alerts.filter((a) => a.status === statusFilter)),
    [alerts, statusFilter],
  );

  const counts = useMemo(
    () => ({
      all: alerts.length,
      active: alerts.filter((a) => a.status === 'active').length,
      triggered: alerts.filter((a) => a.status === 'triggered').length,
      paused: alerts.filter((a) => a.status === 'paused').length,
    }),
    [alerts],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#F1F2F6]">Price Alerts</h1>
          <p className="text-sm text-[#8E96A8] mt-0.5">
            Create, edit, pause, and manage live price threshold alerts across all supported markets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenCreate('XAUUSD')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
        >
          <BellPlus className="w-4 h-4" aria-hidden="true" />
          New Price Alert
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Alert status filter">
        {(
          [
            ['all', `All (${counts.all})`],
            ['active', `Active (${counts.active})`],
            ['triggered', `Triggered (${counts.triggered})`],
            ['paused', `Paused (${counts.paused})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={statusFilter === id}
            onClick={() => setStatusFilter(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === id
                ? 'bg-[#D4AF37] text-[#0A0B0E]'
                : 'bg-[#111318] border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Alerts List */}
      {filtered.length === 0 ? (
        <div className="bg-[#111318] border border-[#232733] rounded-xl p-12 text-center space-y-3">
          <Bell className="w-8 h-8 text-[#D4AF37]/50 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F1F2F6]">
            {statusFilter === 'all' ? 'No Price Alerts Configured' : `No ${statusFilter} alerts`}
          </h2>
          <p className="text-sm text-[#8E96A8] max-w-md mx-auto">
            Set custom price targets on XAUUSD, Forex pairs, Crypto, or Indices to receive instant in-app notifications when levels are reached.
          </p>
          <button
            type="button"
            onClick={() => onOpenCreate('XAUUSD')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E]"
          >
            <BellPlus className="w-4 h-4" aria-hidden="true" />
            Create Price Alert
          </button>
        </div>
      ) : (
        <div className="bg-[#111318] border border-[#232733] rounded-xl divide-y divide-[#1D212B]">
          {filtered.map((alert) => {
            const inst = INSTRUMENT_MAP.get(alert.symbol);
            const decimals = inst?.decimals ?? 2;
            const livePrice = quoteMap.get(alert.symbol)?.price ?? null;
            const distancePct =
              livePrice !== null && livePrice > 0
                ? ((alert.targetPrice - livePrice) / livePrice) * 100
                : null;

            return (
              <div
                key={alert.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#161921]/70 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenChart(alert.symbol)}
                      className="text-sm font-semibold text-[#F1F2F6] hover:text-[#D4AF37] transition-colors"
                    >
                      {alert.symbol}
                    </button>
                    <span className="text-xs text-[#8E96A8]">·</span>
                    <span className="text-xs text-[#C8CEDB]">
                      {alert.condition === 'above' ? 'Rises above' : 'Drops below'}{' '}
                      <strong className="font-mono tabular-nums text-[#E6C55A]">
                        {formatPrice(alert.targetPrice, decimals)}
                      </strong>
                    </span>
                    <span className="text-xs text-[#8E96A8]">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        alert.status === 'triggered'
                          ? 'text-[#10B981]'
                          : alert.status === 'paused'
                            ? 'text-[#8E96A8]'
                            : 'text-[#D4AF37]'
                      }`}
                    >
                      {alert.status === 'triggered'
                        ? 'Triggered'
                        : alert.status === 'paused'
                          ? 'Paused'
                          : 'Active'}
                    </span>
                  </div>

                  {alert.note && <p className="text-xs text-[#A1A8B8]">{alert.note}</p>}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#7E8699] font-mono tabular-nums">
                    <span>Current: {formatPrice(livePrice, decimals)}</span>
                    {distancePct !== null && (
                      <span>
                        Distance: {distancePct >= 0 ? '+' : ''}
                        {distancePct.toFixed(2)}%
                      </span>
                    )}
                    <span>Created {formatRelativeTime(alert.createdAt)}</span>
                    {alert.triggeredAt && (
                      <span className="text-[#10B981]">
                        Hit at {formatPrice(alert.triggeredPrice, decimals)} ({formatRelativeTime(alert.triggeredAt)})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label={`Edit ${alert.symbol} alert`}
                    onClick={() => onOpenEdit(alert)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A]"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={alert.status === 'active' ? `Pause ${alert.symbol} alert` : `Resume ${alert.symbol} alert`}
                    onClick={() =>
                      onToggleStatus(alert.id, alert.status === 'active' ? 'paused' : 'active')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-[#232733] text-[#C8CEDB] hover:border-[#D4AF37]/50"
                  >
                    {alert.status === 'active' ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                        Activate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${alert.symbol} alert`}
                    onClick={() => onDelete(alert.id)}
                    className="p-1.5 rounded-md border border-[#232733] text-[#8E96A8] hover:text-[#EF4444] hover:border-[#EF4444]/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
