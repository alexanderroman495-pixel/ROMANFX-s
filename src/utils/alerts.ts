import type { AlertCondition, MarketQuote, PriceAlert } from '../types/market';

export interface AlertValidationResult {
  valid: boolean;
  error?: string;
  normalizedPrice?: number;
}

export function validateAlertInput(
  symbol: string,
  condition: AlertCondition,
  rawPrice: string,
  decimals: number,
): AlertValidationResult {
  if (!symbol.trim()) {
    return { valid: false, error: 'Select a market instrument.' };
  }
  if (condition !== 'above' && condition !== 'below') {
    return { valid: false, error: 'Select a valid trigger condition.' };
  }
  const trimmed = rawPrice.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a target price.' };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, error: 'Target price must be a positive number.' };
  }
  if (parsed > 10_000_000) {
    return { valid: false, error: 'Target price exceeds allowed range.' };
  }
  const factor = Math.pow(10, decimals);
  return {
    valid: true,
    normalizedPrice: Math.round(parsed * factor) / factor,
  };
}

export function evaluateClientAlerts(
  alerts: PriceAlert[],
  quotes: MarketQuote[],
  nowIso = new Date().toISOString(),
): { updated: PriceAlert[]; newlyTriggered: PriceAlert[] } {
  const quoteMap = new Map(quotes.map((q) => [q.symbol, q]));
  const newlyTriggered: PriceAlert[] = [];

  const updated = alerts.map((alert) => {
    if (alert.status !== 'active') return alert;
    const quote = quoteMap.get(alert.symbol);
    if (!quote || quote.price === null) return alert;

    const triggered =
      (alert.condition === 'above' && quote.price >= alert.targetPrice) ||
      (alert.condition === 'below' && quote.price <= alert.targetPrice);

    if (!triggered) return alert;

    const nextAlert: PriceAlert = {
      ...alert,
      status: 'triggered',
      triggeredAt: nowIso,
      triggeredPrice: quote.price,
    };
    newlyTriggered.push(nextAlert);
    return nextAlert;
  });

  return { updated, newlyTriggered };
}

export function toggleWatchlistSymbol(current: string[], symbol: string): string[] {
  const upper = symbol.toUpperCase();
  if (current.includes(upper)) {
    return current.filter((s) => s !== upper);
  }
  return [upper, ...current];
}
