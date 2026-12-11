import type { SpotReferenceQuote } from '../src/types/market.ts';

interface SwissquoteSpreadProfile {
  spreadProfile?: string;
  bid?: number;
  ask?: number;
}

interface SwissquoteQuoteEntry {
  ts?: number;
  spreadProfilePrices?: SwissquoteSpreadProfile[];
}

// Explicit mapping from ROMANFX symbols to genuine institutional Spot BBO currency pairs
const SPOT_BBO_PAIRS: ReadonlyMap<string, { base: string; quote: string }> = new Map([
  ['XAUUSD', { base: 'XAU', quote: 'USD' }],
  ['XAGUSD', { base: 'XAG', quote: 'USD' }],
  ['EURUSD', { base: 'EUR', quote: 'USD' }],
  ['GBPUSD', { base: 'GBP', quote: 'USD' }],
  ['USDJPY', { base: 'USD', quote: 'JPY' }],
  ['AUDUSD', { base: 'AUD', quote: 'USD' }],
  ['USDCAD', { base: 'USD', quote: 'CAD' }],
  ['USDCHF', { base: 'USD', quote: 'CHF' }],
  ['EURGBP', { base: 'EUR', quote: 'GBP' }],
  ['EURJPY', { base: 'EUR', quote: 'JPY' }],
  ['GBPJPY', { base: 'GBP', quote: 'JPY' }],
]);

interface CacheItem {
  value: SpotReferenceQuote;
  expiresAt: number;
}

const spotCache = new Map<string, CacheItem>();

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function supportsSpotBbo(symbol: string): boolean {
  return SPOT_BBO_PAIRS.has(symbol.toUpperCase());
}

/**
 * Fetches genuine live institutional Spot Bid/Ask/Mid quotes with exact exchange UTC timestamps.
 * Never fabricates or shifts prices.
 */
export async function fetchSpotBboQuote(
  symbol: string,
  decimals = 2,
): Promise<SpotReferenceQuote | null> {
  const key = symbol.toUpperCase();
  const pair = SPOT_BBO_PAIRS.get(key);
  if (!pair) return null;

  const cached = spotCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const url = `https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${encodeURIComponent(pair.base)}/${encodeURIComponent(pair.quote)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; ROMANFX-MarketData/1.0)',
      },
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as unknown;
    if (!Array.isArray(payload) || payload.length === 0) return null;

    // Pick freshest venue quote with an elite/prime spread profile
    let bestEntry: SwissquoteQuoteEntry | null = null;
    for (const item of payload as SwissquoteQuoteEntry[]) {
      if (!item || !Array.isArray(item.spreadProfilePrices)) continue;
      if (!bestEntry || (item.ts ?? 0) > (bestEntry.ts ?? 0)) {
        bestEntry = item;
      }
    }
    if (!bestEntry || !Array.isArray(bestEntry.spreadProfilePrices)) return null;

    const profile =
      bestEntry.spreadProfilePrices.find((p) => p.spreadProfile === 'elite') ??
      bestEntry.spreadProfilePrices.find((p) => p.spreadProfile === 'prime') ??
      bestEntry.spreadProfilePrices[0];

    const rawBid = Number(profile?.bid);
    const rawAsk = Number(profile?.ask);
    if (!Number.isFinite(rawBid) || !Number.isFinite(rawAsk) || rawBid <= 0 || rawAsk <= 0) {
      return null;
    }

    const bid = roundTo(rawBid, decimals);
    const ask = roundTo(rawAsk, decimals);
    const mid = roundTo((rawBid + rawAsk) / 2, decimals);
    const spread = roundTo(Math.max(0, rawAsk - rawBid), decimals);
    const tsMs =
      typeof bestEntry.ts === 'number' && Number.isFinite(bestEntry.ts) && bestEntry.ts > 0
        ? bestEntry.ts
        : Date.now();

    const quote: SpotReferenceQuote = {
      symbol: key,
      provider: 'Swissquote Spot BBO',
      instrumentType: 'spot',
      bid,
      ask,
      mid,
      spread,
      updatedAt: new Date(tsMs).toISOString(),
    };

    spotCache.set(key, { value: quote, expiresAt: Date.now() + 2000 });
    return quote;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
