import type { Candle, InstrumentDefinition, TwelveDataStatus } from '../src/types/market.ts';

const TWELVE_DATA_BASE = 'https://api.twelvedata.com';

// Strict interval allowlist mapping both Twelve Data native intervals and ROMANFX short timeframes
const INTERVAL_MAP: ReadonlyMap<string, string> = new Map([
  ['1m', '1min'],
  ['1min', '1min'],
  ['5m', '5min'],
  ['5min', '5min'],
  ['15m', '15min'],
  ['15min', '15min'],
  ['30m', '30min'],
  ['30min', '30min'],
  ['1h', '1h'],
  ['4h', '4h'],
  ['1d', '1day'],
  ['1day', '1day'],
  ['1w', '1week'],
  ['1week', '1week'],
  ['1M', '1month'],
  ['1month', '1month'],
]);

export function resolveTwelveDataInterval(rawInterval: string): string | null {
  return INTERVAL_MAP.get(rawInterval.trim()) ?? null;
}

export function getSanitizedTwelveDataKey(): string | null {
  const raw = process.env.TWELVE_DATA_API_KEY;
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  // Strip accidental surrounding quotes from env pasting
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Strip accidental leading "apikey " prefix
  if (/^apikey\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^apikey\s+/i, '').trim();
  }
  return cleaned.length > 0 ? cleaned : null;
}

export function isTwelveDataConfigured(): boolean {
  return getSanitizedTwelveDataKey() !== null;
}

function getApiKey(): string | null {
  return getSanitizedTwelveDataKey();
}

interface TwelveDataDiagnostics {
  configured: boolean;
  lastStatus: TwelveDataStatus | 'UNCHECKED';
  lastHttpStatus: number | null;
  lastMessage: string | null;
  lastCheckedAt: string | null;
}

let diagnostics: TwelveDataDiagnostics = {
  configured: false,
  lastStatus: 'UNCHECKED',
  lastHttpStatus: null,
  lastMessage: null,
  lastCheckedAt: null,
};

export function getTwelveDataDiagnostics(): TwelveDataDiagnostics {
  return {
    ...diagnostics,
    configured: isTwelveDataConfigured(),
  };
}

function recordDiagnostic(
  status: TwelveDataStatus,
  httpStatus: number | null,
  message: string | null,
): void {
  diagnostics = {
    configured: isTwelveDataConfigured(),
    lastStatus: status,
    lastHttpStatus: httpStatus,
    lastMessage: message,
    lastCheckedAt: new Date().toISOString(),
  };
}

interface CacheItem<T> {
  value: T;
  expiresAt: number;
}

const tdPriceCache = new Map<string, CacheItem<TwelveDataPriceResult>>();
const tdQuoteCache = new Map<string, CacheItem<TwelveDataQuoteResult>>();
const tdHistoryCache = new Map<string, CacheItem<TwelveDataHistoryResult>>();

export interface TwelveDataPriceResult {
  symbol: string;
  romanfxSymbol: string;
  price: number | null;
  status: TwelveDataStatus;
  provider: 'Twelve Data';
  cached: boolean;
  updatedAt: string;
  message?: string;
}

export interface TwelveDataQuoteResult {
  symbol: string;
  romanfxSymbol: string;
  name: string;
  exchange: string;
  currency: string;
  price: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  previousClose: number | null;
  change: number | null;
  percentChange: number | null;
  volume: number | null;
  isMarketOpen: boolean | null;
  status: TwelveDataStatus;
  provider: 'Twelve Data';
  cached: boolean;
  updatedAt: string;
  message?: string;
}

export interface TwelveDataHistoryResult {
  symbol: string;
  romanfxSymbol: string;
  interval: string;
  candles: Candle[];
  status: TwelveDataStatus;
  provider: 'Twelve Data';
  cached: boolean;
  updatedAt: string;
  message?: string;
}

// Sanitize upstream error messages so secrets or query params can never leak
function sanitizeUpstreamMessage(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    return 'Upstream provider request failed.';
  }
  return raw.replace(/apikey=[^&\s]+/gi, 'apikey=[REDACTED]').slice(0, 220);
}

function classifyTwelveDataError(code: unknown, rawMessage: unknown): {
  status: TwelveDataStatus;
  message: string;
} {
  const msg = sanitizeUpstreamMessage(rawMessage);
  const lower = msg.toLowerCase();
  const numCode = Number(code);

  if (
    numCode === 403 ||
    lower.includes('grow') ||
    lower.includes('pro') ||
    lower.includes('plan') ||
    lower.includes('not available') ||
    lower.includes('invalid symbol') ||
    lower.includes('symbol')
  ) {
    return { status: 'UNAVAILABLE', message: msg };
  }
  if (numCode === 429 || lower.includes('credit') || lower.includes('limit')) {
    return { status: 'UNAVAILABLE', message: 'Twelve Data rate limit reached. Try again shortly.' };
  }
  if (numCode === 401 || lower.includes('apikey') || lower.includes('unauthorized')) {
    return { status: 'ERROR', message: 'Twelve Data authentication failed on server.' };
  }
  return { status: 'ERROR', message: msg };
}

async function callTwelveData(
  endpoint: '/price' | '/quote' | '/time_series',
  params: Record<string, string>,
  timeoutMs = 6500,
): Promise<{ ok: boolean; statusCode: number; body: Record<string, unknown> }> {
  const apiKey = getApiKey();
  if (!apiKey) {
    recordDiagnostic('UNAVAILABLE', 503, 'TWELVE_DATA_API_KEY is not configured on the server.');
    return {
      ok: false,
      statusCode: 503,
      body: { status: 'error', code: 503, message: 'TWELVE_DATA_API_KEY is not configured on the server.' },
    };
  }

  const url = new URL(endpoint, TWELVE_DATA_BASE);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Authorization: `apikey ${apiKey}`,
        Accept: 'application/json',
      },
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || body.status === 'error') {
      const classified = classifyTwelveDataError(body.code ?? res.status, body.message);
      recordDiagnostic(classified.status, res.status, classified.message);
    } else {
      recordDiagnostic('LIVE', res.status, null);
    }
    return { ok: res.ok, statusCode: res.status, body };
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort ? 'Twelve Data request timed out.' : 'Unable to reach Twelve Data API.';
    recordDiagnostic('ERROR', isAbort ? 504 : 502, msg);
    return {
      ok: false,
      statusCode: isAbort ? 504 : 502,
      body: {
        status: 'error',
        code: isAbort ? 504 : 502,
        message: msg,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseFinite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseUpstreamUtcIso(body: Record<string, unknown>): string {
  const ts = parseFinite(body.timestamp);
  if (ts !== null && ts > 1_000_000_000) {
    return new Date(ts > 10_000_000_000 ? ts : ts * 1000).toISOString();
  }
  if (typeof body.datetime === 'string' && body.datetime.trim().length > 0) {
    const raw = body.datetime.trim();
    const parsed = Date.parse(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

export async function getTwelveDataPrice(
  inst: InstrumentDefinition,
): Promise<TwelveDataPriceResult> {
  const cacheKey = inst.twelveDataSymbol;
  const cached = tdPriceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  if (!isTwelveDataConfigured()) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      price: null,
      status: 'UNAVAILABLE',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'TWELVE_DATA_API_KEY is not configured on the server.',
    };
  }

  const res = await callTwelveData('/price', { symbol: inst.twelveDataSymbol });
  if (!res.ok || res.body.status === 'error') {
    const err = classifyTwelveDataError(res.body.code ?? res.statusCode, res.body.message);
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      price: null,
      status: err.status,
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: err.message,
    };
  }

  const price = parseFinite(res.body.price);
  if (price === null) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      price: null,
      status: 'ERROR',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'Twelve Data returned an invalid price format.',
    };
  }

  const result: TwelveDataPriceResult = {
    symbol: inst.twelveDataSymbol,
    romanfxSymbol: inst.symbol,
    price,
    status: 'LIVE',
    provider: 'Twelve Data',
    cached: false,
    updatedAt: new Date().toISOString(),
  };

  tdPriceCache.set(cacheKey, { value: result, expiresAt: Date.now() + 15_000 });
  return result;
}

export async function getTwelveDataQuote(
  inst: InstrumentDefinition,
): Promise<TwelveDataQuoteResult> {
  const cacheKey = inst.twelveDataSymbol;
  const cached = tdQuoteCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  if (!isTwelveDataConfigured()) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      name: inst.name,
      exchange: inst.exchange,
      currency: inst.quoteCurrency,
      price: null,
      open: null,
      high: null,
      low: null,
      previousClose: null,
      change: null,
      percentChange: null,
      volume: null,
      isMarketOpen: null,
      status: 'UNAVAILABLE',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'TWELVE_DATA_API_KEY is not configured on the server.',
    };
  }

  const res = await callTwelveData('/quote', { symbol: inst.twelveDataSymbol });
  if (!res.ok || res.body.status === 'error') {
    const err = classifyTwelveDataError(res.body.code ?? res.statusCode, res.body.message);
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      name: inst.name,
      exchange: inst.exchange,
      currency: inst.quoteCurrency,
      price: null,
      open: null,
      high: null,
      low: null,
      previousClose: null,
      change: null,
      percentChange: null,
      volume: null,
      isMarketOpen: null,
      status: err.status,
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: err.message,
    };
  }

  const closePrice = parseFinite(res.body.close);
  if (closePrice === null) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      name: inst.name,
      exchange: inst.exchange,
      currency: inst.quoteCurrency,
      price: null,
      open: null,
      high: null,
      low: null,
      previousClose: null,
      change: null,
      percentChange: null,
      volume: null,
      isMarketOpen: null,
      status: 'ERROR',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'Twelve Data quote response did not contain a valid close price.',
    };
  }

  const isMarketOpen =
    typeof res.body.is_market_open === 'boolean' ? res.body.is_market_open : null;
  const status: TwelveDataStatus = isMarketOpen === false ? 'DELAYED' : 'LIVE';

  const result: TwelveDataQuoteResult = {
    symbol: inst.twelveDataSymbol,
    romanfxSymbol: inst.symbol,
    name: typeof res.body.name === 'string' ? res.body.name : inst.name,
    exchange: typeof res.body.exchange === 'string' && res.body.exchange ? res.body.exchange : inst.exchange,
    currency: typeof res.body.currency === 'string' && res.body.currency ? res.body.currency : inst.quoteCurrency,
    price: closePrice,
    open: parseFinite(res.body.open),
    high: parseFinite(res.body.high),
    low: parseFinite(res.body.low),
    previousClose: parseFinite(res.body.previous_close),
    change: parseFinite(res.body.change),
    percentChange: parseFinite(res.body.percent_change),
    volume: parseFinite(res.body.volume),
    isMarketOpen,
    status,
    provider: 'Twelve Data',
    cached: false,
    updatedAt: parseUpstreamUtcIso(res.body),
  };

  tdQuoteCache.set(cacheKey, { value: result, expiresAt: Date.now() + 20_000 });
  return result;
}

export async function getTwelveDataHistory(
  inst: InstrumentDefinition,
  interval: string,
  outputsize = 260,
): Promise<TwelveDataHistoryResult> {
  const safeSize = Math.min(300, Math.max(20, Math.round(outputsize)));
  const cacheKey = `${inst.twelveDataSymbol}:${interval}:${safeSize}`;
  const cached = tdHistoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  if (!isTwelveDataConfigured()) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      interval,
      candles: [],
      status: 'UNAVAILABLE',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'TWELVE_DATA_API_KEY is not configured on the server.',
    };
  }

  const res = await callTwelveData('/time_series', {
    symbol: inst.twelveDataSymbol,
    interval,
    outputsize: String(safeSize),
    timezone: 'UTC',
  });

  if (!res.ok || res.body.status === 'error') {
    const err = classifyTwelveDataError(res.body.code ?? res.statusCode, res.body.message);
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      interval,
      candles: [],
      status: err.status,
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: err.message,
    };
  }

  const rawValues = res.body.values;
  if (!Array.isArray(rawValues) || rawValues.length === 0) {
    return {
      symbol: inst.twelveDataSymbol,
      romanfxSymbol: inst.symbol,
      interval,
      candles: [],
      status: 'UNAVAILABLE',
      provider: 'Twelve Data',
      cached: false,
      updatedAt: new Date().toISOString(),
      message: 'Twelve Data returned no historical candles for this symbol and interval.',
    };
  }

  const candles: Candle[] = [];
  for (const row of rawValues) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const dtStr = typeof rec.datetime === 'string' ? rec.datetime : '';
    const parsedTime = Date.parse(dtStr.includes('T') ? dtStr : `${dtStr.replace(' ', 'T')}Z`);
    const open = parseFinite(rec.open);
    const high = parseFinite(rec.high);
    const low = parseFinite(rec.low);
    const close = parseFinite(rec.close);
    const volume = parseFinite(rec.volume) ?? 0;

    if (
      Number.isFinite(parsedTime) &&
      open !== null &&
      high !== null &&
      low !== null &&
      close !== null
    ) {
      candles.push({
        time: Math.floor(parsedTime / 1000),
        open,
        high,
        low,
        close,
        volume: Math.max(0, Math.round(volume)),
      });
    }
  }

  // Twelve Data returns newest first; sort ascending for candlestick chart rendering
  candles.sort((a, b) => a.time - b.time);

  const result: TwelveDataHistoryResult = {
    symbol: inst.twelveDataSymbol,
    romanfxSymbol: inst.symbol,
    interval,
    candles,
    status: 'LIVE',
    provider: 'Twelve Data',
    cached: false,
    updatedAt: new Date().toISOString(),
  };

  tdHistoryCache.set(cacheKey, {
    value: result,
    expiresAt: Date.now() + (interval === '1min' ? 15_000 : 45_000),
  });
  return result;
}
