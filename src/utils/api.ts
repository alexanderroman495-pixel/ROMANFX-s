import type {
  AlertCondition,
  CandleResponse,
  EconomicEvent,
  FeedStatus,
  LiveTickEvent,
  MarketQuote,
  NewsArticle,
  PriceAlert,
  Timeframe,
  UserPreferences,
} from '../types/market';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const marketApi = {
  async getMarkets(category = 'all'): Promise<{
    markets: MarketQuote[];
    feedStatus: FeedStatus;
    updatedAt: string;
  }> {
    return fetchJson(`/api/markets?category=${encodeURIComponent(category)}`);
  },

  async getCandles(symbol: string, timeframe: Timeframe): Promise<CandleResponse> {
    return fetchJson(
      `/api/candles/${encodeURIComponent(symbol)}?timeframe=${encodeURIComponent(timeframe)}`,
    );
  },

  async getLiveTick(symbol: string): Promise<LiveTickEvent> {
    return fetchJson(`/api/live/tick/${encodeURIComponent(symbol)}`);
  },

  subscribeLiveStream(
    symbol: string,
    onTick: (tick: LiveTickEvent) => void,
    onConnectionChange?: (status: 'live' | 'stale' | 'disconnected') => void,
  ): () => void {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return () => {};
    }

    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      source = new EventSource(`/api/stream/live?symbol=${encodeURIComponent(symbol)}`);

      source.addEventListener('tick', (event) => {
        attempt = 0;
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as LiveTickEvent;
          if (parsed && typeof parsed.price === 'number' && Number.isFinite(parsed.price)) {
            onTick(parsed);
            onConnectionChange?.('live');
          }
        } catch {
          // ignore malformed SSE frame
        }
      });

      source.addEventListener('status', (event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as { status?: string };
          if (parsed.status === 'stale' || parsed.status === 'disconnected' || parsed.status === 'live') {
            onConnectionChange?.(parsed.status);
          }
        } catch {
          // ignore
        }
      });

      source.onerror = () => {
        if (source) {
          source.close();
          source = null;
        }
        if (closed) return;
        onConnectionChange?.('stale');
        const delayMs = Math.min(15_000, 1500 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (source) {
        source.close();
        source = null;
      }
    };
  },

  async getNews(category = 'all'): Promise<{
    articles: NewsArticle[];
    feedStatus: FeedStatus;
    provider: string;
    updatedAt: string;
  }> {
    return fetchJson(`/api/news?category=${encodeURIComponent(category)}`);
  },

  async getCalendar(
    impact = 'all',
    currency = 'ALL',
  ): Promise<{
    events: EconomicEvent[];
    feedStatus: FeedStatus;
    sourceLabel: string;
    updatedAt: string;
  }> {
    return fetchJson(
      `/api/calendar?impact=${encodeURIComponent(impact)}&currency=${encodeURIComponent(currency)}`,
    );
  },

  async getWatchlist(): Promise<{ symbols: string[] }> {
    return fetchJson('/api/watchlist');
  },

  async saveWatchlist(symbols: string[]): Promise<{ symbols: string[] }> {
    return fetchJson('/api/watchlist', {
      method: 'PUT',
      body: JSON.stringify({ symbols }),
    });
  },

  async getAlerts(): Promise<{ alerts: PriceAlert[] }> {
    return fetchJson('/api/alerts');
  },

  async createAlert(payload: {
    symbol: string;
    condition: AlertCondition;
    targetPrice: number;
    note: string;
  }): Promise<{ alert: PriceAlert }> {
    return fetchJson('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAlert(
    id: string,
    payload: {
      symbol: string;
      condition: AlertCondition;
      targetPrice: number;
      note: string;
    },
  ): Promise<{ alert: PriceAlert }> {
    return fetchJson(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async setAlertStatus(id: string, status: 'active' | 'paused'): Promise<{ alert: PriceAlert }> {
    return fetchJson(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async deleteAlert(id: string): Promise<{ deleted: string }> {
    return fetchJson(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getPreferences(): Promise<{ preferences: UserPreferences }> {
    return fetchJson('/api/preferences');
  },

  async savePreferences(preferences: Partial<UserPreferences>): Promise<{
    preferences: UserPreferences;
  }> {
    return fetchJson('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(preferences),
    });
  },
};
