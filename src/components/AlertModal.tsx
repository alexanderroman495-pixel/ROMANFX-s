import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { INSTRUMENT_MAP, INSTRUMENTS } from '../data/instruments';
import type { AlertCondition, MarketQuote, PriceAlert } from '../types/market';
import { validateAlertInput } from '../utils/alerts';
import { formatPrice } from '../utils/formatters';

interface AlertModalProps {
  isOpen: boolean;
  initialSymbol: string;
  editingAlert: PriceAlert | null;
  markets: MarketQuote[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    symbol: string;
    condition: AlertCondition;
    targetPrice: number;
    note: string;
  }) => Promise<void>;
}

export function AlertModal({
  isOpen,
  initialSymbol,
  editingAlert,
  markets,
  onClose,
  onSave,
}: AlertModalProps) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [condition, setCondition] = useState<AlertCondition>('above');
  const [priceInput, setPriceInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inst = INSTRUMENT_MAP.get(symbol) ?? INSTRUMENTS[0];
  const currentQuote = markets.find((m) => m.symbol === symbol);

  useEffect(() => {
    if (!isOpen) return;
    if (editingAlert) {
      setSymbol(editingAlert.symbol);
      setCondition(editingAlert.condition);
      setPriceInput(String(editingAlert.targetPrice));
      setNote(editingAlert.note);
    } else {
      const targetSym = initialSymbol || 'XAUUSD';
      setSymbol(targetSym);
      setCondition('above');
      const q = markets.find((m) => m.symbol === targetSym);
      const def = INSTRUMENT_MAP.get(targetSym);
      if (q?.price !== null && q?.price !== undefined && def) {
        setPriceInput((q.price * 1.005).toFixed(def.decimals));
      } else {
        setPriceInput('');
      }
      setNote('');
    }
    setError(null);
  }, [isOpen, initialSymbol, editingAlert, markets]);

  if (!isOpen) return null;

  const applyOffset = (pct: number) => {
    if (currentQuote?.price === null || currentQuote?.price === undefined) return;
    const nextPrice = currentQuote.price * (1 + pct / 100);
    setPriceInput(nextPrice.toFixed(inst.decimals));
    setCondition(pct >= 0 ? 'above' : 'below');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAlertInput(symbol, condition, priceInput, inst.decimals);
    if (!validation.valid || validation.normalizedPrice === undefined) {
      setError(validation.error ?? 'Invalid alert input.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSave({
        id: editingAlert?.id,
        symbol,
        condition,
        targetPrice: validation.normalizedPrice,
        note: note.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save price alert.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-md bg-[#111318] border border-[#2E3342] rounded-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#232733] flex items-center justify-between">
          <h2 id="alert-modal-title" className="text-base font-semibold text-[#F1F2F6]">
            {editingAlert ? 'Edit Price Alert' : 'Create Price Alert'}
          </h2>
          <button
            type="button"
            aria-label="Close alert modal"
            onClick={onClose}
            className="text-[#8E96A8] hover:text-[#F1F2F6]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="alert-symbol" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Instrument
            </label>
            <select
              id="alert-symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            >
              {INSTRUMENTS.map((item) => (
                <option key={item.symbol} value={item.symbol} className="bg-[#111318]">
                  {item.symbol} — {item.name}
                </option>
              ))}
            </select>
            <div className="mt-1.5 text-xs text-[#8E96A8] font-mono tabular-nums">
              Current Market Price:{' '}
              <span className="text-[#E6C55A]">
                {currentQuote?.price !== null && currentQuote?.price !== undefined
                  ? formatPrice(currentQuote.price, inst.decimals)
                  : 'Unavailable'}
              </span>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#A1A8B8] mb-1.5">Condition</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCondition('above')}
                className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  condition === 'above'
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#E6C55A]'
                    : 'bg-[#0A0B0E] border-[#232733] text-[#A1A8B8]'
                }`}
              >
                Price Rises Above
              </button>
              <button
                type="button"
                onClick={() => setCondition('below')}
                className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  condition === 'below'
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#E6C55A]'
                    : 'bg-[#0A0B0E] border-[#232733] text-[#A1A8B8]'
                }`}
              >
                Price Drops Below
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="alert-target-price" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Target Price ({inst.quoteCurrency})
            </label>
            <input
              id="alert-target-price"
              type="number"
              step="any"
              value={priceInput}
              onChange={(e) => {
                setPriceInput(e.target.value);
                setError(null);
              }}
              placeholder="Enter target level"
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2.5 font-mono tabular-nums text-sm text-[#F1F2F6] focus:outline-none focus:border-[#D4AF37]"
            />
            {currentQuote?.price !== null && currentQuote?.price !== undefined && (
              <div className="mt-2 flex items-center gap-1.5">
                {[-1, -0.5, 0.5, 1].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => applyOffset(pct)}
                    className="flex-1 py-1 text-[11px] font-mono rounded bg-[#161921] border border-[#232733] text-[#A1A8B8] hover:text-[#E6C55A] hover:border-[#D4AF37]/40"
                  >
                    {pct > 0 ? `+${pct}%` : `${pct}%`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="alert-note" className="block text-xs font-medium text-[#A1A8B8] mb-1.5">
              Analysis Note (Optional)
            </label>
            <input
              id="alert-note"
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Breakout above London session high"
              className="w-full bg-[#0A0B0E] border border-[#232733] rounded-lg px-3 py-2 text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[#EF4444]">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-[#232733] text-[#A1A8B8] hover:text-[#F1F2F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0B0E] hover:bg-[#E6C55A] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Saving...' : editingAlert ? 'Save Changes' : 'Create Alert'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
