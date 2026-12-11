import { useEffect, useState } from 'react';
import { Check, RotateCcw, Server, ShieldCheck } from 'lucide-react';
import type { ChartType, Timeframe, UserPreferences } from '../types/market';
import { BrandMark } from './BrandMark';

interface ProviderStatusPayload {
  twelveDataConfigured: boolean;
  twelveDataWsConnected?: boolean;
  binanceWsConnected?: boolean;
  supportedPrimarySymbols: string[];
  endpoints: string[];
  checkedAt: string;
}

interface ProfileScreenProps {
  preferences: UserPreferences;
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  onResetWorkspace: () => void;
}

export function ProfileScreen({
  preferences,
  onSavePreferences,
  onResetWorkspace,
}: ProfileScreenProps) {
  const [form, setForm] = useState<UserPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusPayload | null>(null);

  useEffect(() => {
    setForm(preferences);
  }, [preferences]);

  useEffect(() => {
    let active = true;
    fetch('/api/provider/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ProviderStatusPayload | null) => {
        if (active && data) setProviderStatus(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSavePreferences(form);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-[#F1F2F6]">Profile & Settings</h1>
        <p className="text-sm text-[#8E96A8] mt-0.5">
          Manage your ROMANFX analyst profile, chart defaults, and backend data provider status.
        </p>
      </div>

      {/* Analyst Header Card */}
      <div className="bg-[#111318] border border-[#D4AF37]/30 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <BrandMark size={48} />
          <div>
            <div className="text-lg font-semibold text-[#F1F2F6]">{form.displayName}</div>
            <div className="text-sm text-[#8E96A8]">{form.email}</div>
            <div className="text-xs text-[#D4AF37] mt-1">
              English · PROFESSIONAL MARKET ANALYSIS · ANALYSIS ONLY — NO TRADING
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#232733] text-[#C8CEDB] hover:border-[#EF4444]/50 hover:text-[#EF4444] transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset Chart Drawings
        </button>
      </div>

      {/* Preferences Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#111318] border border-[#232733] rounded-xl p-5 space-y-5"
      >
        <h2 className="text-sm font-semibold text-[#F1F2F6] pb-3 border-b border-[#232733]">
          Analyst & Workspace Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-name" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Display Name
            </label>
            <input
              id="pref-name"
              type="text"
              maxLength={60}
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <label htmlFor="pref-email" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Contact Email
            </label>
            <input
              id="pref-email"
              type="email"
              maxLength={100}
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <label htmlFor="pref-currency" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Display Currency
            </label>
            <select
              id="pref-currency"
              value={form.accountCurrency}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  accountCurrency: e.target.value as UserPreferences['accountCurrency'],
                }))
              }
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="USD" className="bg-[#111318]">USD ($)</option>
              <option value="EUR" className="bg-[#111318]">EUR (€)</option>
              <option value="GBP" className="bg-[#111318]">GBP (£)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-timeframe" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Default Chart Timeframe
            </label>
            <select
              id="pref-timeframe"
              value={form.defaultTimeframe}
              onChange={(e) =>
                setForm((f) => ({ ...f, defaultTimeframe: e.target.value as Timeframe }))
              }
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            >
              {(['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'] as Timeframe[]).map(
                (tf) => (
                  <option key={tf} value={tf} className="bg-[#111318]">
                    {tf}
                  </option>
                ),
              )}
            </select>
          </div>

          <div>
            <label htmlFor="pref-chart-type" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Default Chart Style
            </label>
            <select
              id="pref-chart-type"
              value={form.defaultChartType}
              onChange={(e) =>
                setForm((f) => ({ ...f, defaultChartType: e.target.value as ChartType }))
              }
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="candles" className="bg-[#111318]">Candlesticks</option>
              <option value="hollow" className="bg-[#111318]">Hollow Candles</option>
              <option value="bars" className="bg-[#111318]">OHLC Bars</option>
              <option value="line" className="bg-[#111318]">Line</option>
              <option value="area" className="bg-[#111318]">Area</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-refresh" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Live Quote Refresh Interval
            </label>
            <select
              id="pref-refresh"
              value={form.refreshIntervalSec}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  refreshIntervalSec: Number(e.target.value) as 15 | 30 | 60,
                }))
              }
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            >
              <option value={15} className="bg-[#111318]">Every 15 seconds</option>
              <option value={30} className="bg-[#111318]">Every 30 seconds</option>
              <option value={60} className="bg-[#111318]">Every 60 seconds</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-risk" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Default Calculator Risk (%)
            </label>
            <input
              id="pref-risk"
              type="number"
              step="0.1"
              min="0.1"
              max="10"
              value={form.defaultRiskPercent}
              onChange={(e) =>
                setForm((f) => ({ ...f, defaultRiskPercent: Number(e.target.value) || 1 }))
              }
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2.5 text-sm text-[#C8CEDB] cursor-pointer">
              <input
                type="checkbox"
                checked={form.alertSoundEnabled}
                onChange={(e) =>
                  setForm((f) => ({ ...f, alertSoundEnabled: e.target.checked }))
                }
                className="accent-[#D4AF37] w-4 h-4"
              />
              Enable in-app alert banner notifications
            </label>
          </div>
        </div>

        <div className="pt-3 border-t border-[#232733] flex items-center justify-between gap-4">
          <div className="text-xs text-[#10B981] flex items-center gap-1.5">
            {savedToast && (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Preferences saved</span>
              </>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Backend Provider & Security Transparency Card */}
      <div className="bg-[#111318] border border-[#232733] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F2F6]">
          <Server className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
          <h2>Backend Market Data Connections</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-lg bg-[#0A0A0A] border border-[#232733] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F1F2F6]">Twelve Data API (XAU/USD)</span>
              <span
                className={`font-semibold ${
                  providerStatus?.twelveDataConfigured ? 'text-[#10B981]' : 'text-[#D4AF37]'
                }`}
              >
                {providerStatus?.twelveDataConfigured
                  ? providerStatus.twelveDataWsConnected
                    ? 'LIVE WS'
                    : 'Configured'
                  : 'Key Not Set'}
              </span>
            </div>
            <p className="text-[#8E96A8] leading-relaxed">
              {providerStatus?.twelveDataConfigured
                ? 'Active via server-side Authorization header for XAU/USD REST & WebSocket streams.'
                : 'Add TWELVE_DATA_API_KEY in server secrets to activate Twelve Data XAU/USD REST and WebSocket feeds.'}
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0A0A0A] border border-[#232733] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F1F2F6]">Binance Live WebSocket (BTCUSDT)</span>
              <span
                className={`font-semibold ${
                  providerStatus?.binanceWsConnected ? 'text-[#10B981]' : 'text-[#D4AF37]'
                }`}
              >
                {providerStatus?.binanceWsConnected ? 'LIVE WS' : 'Connecting'}
              </span>
            </div>
            <p className="text-[#8E96A8] leading-relaxed">
              Real-time Binance Spot WebSocket + REST OHLC candles for Crypto, alongside Yahoo Finance and RSS feeds routed strictly through backend APIs.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#8E96A8] pt-1">
          <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
          <span>
            API credentials remain strictly on the server. Browser clients communicate solely with ROMANFX /api/* endpoints.
          </span>
        </div>
      </div>
    </div>
  );
}
