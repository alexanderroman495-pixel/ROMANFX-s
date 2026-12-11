import type { LiveTickEvent } from '../src/types/market.ts';
import { getSanitizedTwelveDataKey, isTwelveDataConfigured } from './twelveData.ts';
import { fetchSpotBboQuote, supportsSpotBbo } from './spotBbo.ts';

type TickListener = (tick: LiveTickEvent) => void;

const BINANCE_TO_ROMANFX: Record<string, string> = {
  BTCUSDT: 'BTCUSD',
  ETHUSDT: 'ETHUSD',
  SOLUSDT: 'SOLUSD',
  XRPUSDT: 'XRPUSD',
};

const TWELVE_DATA_TO_ROMANFX: Record<string, string> = {
  'XAU/USD': 'XAUUSD',
  'XAG/USD': 'XAGUSD',
  'EUR/USD': 'EURUSD',
  'GBP/USD': 'GBPUSD',
  'USD/JPY': 'USDJPY',
  'BTC/USD': 'BTCUSD',
};

const SPOT_DECIMALS: Record<string, number> = {
  XAUUSD: 2,
  XAGUSD: 3,
  EURUSD: 5,
  GBPUSD: 5,
  USDJPY: 3,
  AUDUSD: 5,
  USDCAD: 5,
  USDCHF: 5,
  EURGBP: 5,
  EURJPY: 3,
  GBPJPY: 3,
};

class LiveMarketHub {
  private listeners = new Map<string, Set<TickListener>>();
  private latestTicks = new Map<string, LiveTickEvent>();

  private binanceWs: WebSocket | null = null;
  private binanceConnected = false;
  private binanceReconnectAttempt = 0;
  private binanceReconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private twelveDataWs: WebSocket | null = null;
  private twelveDataConnected = false;
  private twelveDataReconnectAttempt = 0;
  private twelveDataReconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private spotBboTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    this.connectBinanceWs();
    if (isTwelveDataConfigured()) {
      this.connectTwelveDataWs();
    }
    this.startSpotBboPoller();
  }

  getStatus(): {
    binanceWsConnected: boolean;
    twelveDataWsConnected: boolean;
    spotBboPollerActive: boolean;
    activeSymbols: string[];
  } {
    return {
      binanceWsConnected: this.binanceConnected,
      twelveDataWsConnected: this.twelveDataConnected,
      spotBboPollerActive: this.spotBboTimer !== null,
      activeSymbols: Array.from(this.latestTicks.keys()),
    };
  }

  getLatestTick(symbol: string): LiveTickEvent | null {
    return this.latestTicks.get(symbol.toUpperCase()) ?? null;
  }

  publishTick(tick: LiveTickEvent): void {
    const key = tick.symbol.toUpperCase();
    this.latestTicks.set(key, tick);
    const set = this.listeners.get(key);
    if (!set || set.size === 0) return;
    for (const listener of set) {
      try {
        listener(tick);
      } catch {
        // isolate failing subscriber
      }
    }
  }

  subscribe(symbol: string, listener: TickListener): () => void {
    const key = symbol.toUpperCase();
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    return () => {
      const current = this.listeners.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(key);
      }
    };
  }

  private startSpotBboPoller(): void {
    if (this.spotBboTimer) return;
    // Poll genuine institutional Spot BBO every 2.5s only for actively subscribed Spot symbols
    this.spotBboTimer = setInterval(() => {
      const subscribedSpotSymbols = Array.from(this.listeners.keys()).filter((sym) =>
        supportsSpotBbo(sym),
      );
      if (subscribedSpotSymbols.length === 0) return;

      for (const sym of subscribedSpotSymbols) {
        const latest = this.latestTicks.get(sym);
        const hasFreshTwelveDataWs =
          latest &&
          latest.provider === 'Twelve Data WebSocket' &&
          Date.now() - Date.parse(latest.updatedAt) < 5000;
        if (hasFreshTwelveDataWs) continue;

        const decimals = SPOT_DECIMALS[sym] ?? 2;
        fetchSpotBboQuote(sym, decimals)
          .then((spot) => {
            if (!spot) return;
            this.publishTick({
              symbol: sym,
              price: spot.mid,
              bid: spot.bid,
              ask: spot.ask,
              spread: spot.spread,
              updatedAt: spot.updatedAt,
              provider: spot.provider,
              feedStatus: 'live',
              instrumentType: 'spot',
              source: 'rest',
            });
          })
          .catch(() => {
            // isolate network glitches
          });
      }
    }, 2500);
  }

  private connectBinanceWs(): void {
    if (typeof WebSocket === 'undefined') return;
    if (this.binanceReconnectTimer) {
      clearTimeout(this.binanceReconnectTimer);
      this.binanceReconnectTimer = null;
    }

    const streams = 'btcusdt@miniTicker/ethusdt@miniTicker/solusdt@miniTicker/xrpusdt@miniTicker';
    const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;

    try {
      const ws = new WebSocket(url);
      this.binanceWs = ws;

      ws.onopen = () => {
        this.binanceConnected = true;
        this.binanceReconnectAttempt = 0;
      };

      ws.onmessage = (event) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : String(event.data);
          const envelope = JSON.parse(raw) as {
            data?: { s?: string; c?: string; E?: number };
          };
          const payload = envelope?.data;
          if (!payload?.s || !payload?.c) return;

          const romanfxSymbol = BINANCE_TO_ROMANFX[payload.s.toUpperCase()];
          const price = Number(payload.c);
          if (!romanfxSymbol || !Number.isFinite(price) || price <= 0) return;

          const tsMs = typeof payload.E === 'number' && Number.isFinite(payload.E) ? payload.E : Date.now();
          this.publishTick({
            symbol: romanfxSymbol,
            price,
            updatedAt: new Date(tsMs).toISOString(),
            provider: 'Binance WebSocket',
            feedStatus: 'live',
            instrumentType: 'spot',
            source: 'websocket',
          });
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        this.binanceConnected = false;
      };

      ws.onclose = () => {
        this.binanceConnected = false;
        this.binanceWs = null;
        const delayMs = Math.min(30_000, 2000 * Math.pow(2, this.binanceReconnectAttempt));
        this.binanceReconnectAttempt += 1;
        this.binanceReconnectTimer = setTimeout(() => this.connectBinanceWs(), delayMs);
      };
    } catch {
      this.binanceConnected = false;
      const delayMs = Math.min(30_000, 2000 * Math.pow(2, this.binanceReconnectAttempt));
      this.binanceReconnectAttempt += 1;
      this.binanceReconnectTimer = setTimeout(() => this.connectBinanceWs(), delayMs);
    }
  }

  private connectTwelveDataWs(): void {
    const apiKey = getSanitizedTwelveDataKey();
    if (!apiKey || typeof WebSocket === 'undefined') return;
    if (this.twelveDataReconnectTimer) {
      clearTimeout(this.twelveDataReconnectTimer);
      this.twelveDataReconnectTimer = null;
    }

    // Twelve Data WS auth happens server-side only; never logged or exposed to clients
    const url = `wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(apiKey)}`;

    try {
      const ws = new WebSocket(url);
      this.twelveDataWs = ws;

      ws.onopen = () => {
        this.twelveDataConnected = true;
        this.twelveDataReconnectAttempt = 0;
        ws.send(
          JSON.stringify({
            action: 'subscribe',
            params: {
              symbols: 'XAU/USD,EUR/USD,GBP/USD,USD/JPY',
            },
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : String(event.data);
          const msg = JSON.parse(raw) as {
            event?: string;
            symbol?: string;
            price?: number | string;
            timestamp?: number;
          };
          if (msg.event !== 'price' || !msg.symbol) return;

          const romanfxSymbol = TWELVE_DATA_TO_ROMANFX[msg.symbol.toUpperCase()];
          const price = Number(msg.price);
          if (!romanfxSymbol || !Number.isFinite(price) || price <= 0) return;

          const tsMs =
            typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp)
              ? msg.timestamp * 1000
              : Date.now();
          this.publishTick({
            symbol: romanfxSymbol,
            price,
            updatedAt: new Date(tsMs).toISOString(),
            provider: 'Twelve Data WebSocket',
            feedStatus: 'live',
            instrumentType: 'spot',
            source: 'websocket',
          });
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        this.twelveDataConnected = false;
      };

      ws.onclose = () => {
        this.twelveDataConnected = false;
        this.twelveDataWs = null;
        const delayMs = Math.min(30_000, 3000 * Math.pow(2, this.twelveDataReconnectAttempt));
        this.twelveDataReconnectAttempt += 1;
        this.twelveDataReconnectTimer = setTimeout(() => this.connectTwelveDataWs(), delayMs);
      };
    } catch {
      this.twelveDataConnected = false;
    }
  }
}

export const liveMarketHub = new LiveMarketHub();
