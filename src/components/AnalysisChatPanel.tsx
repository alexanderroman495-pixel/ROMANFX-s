import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert, Trash2, X } from 'lucide-react';
import { INSTRUMENT_MAP, INSTRUMENTS } from '../data/instruments';
import type { CandleResponse, MarketQuote, Timeframe } from '../types/market';
import {
  generateAnalysisReply,
  QUICK_CHAT_PROMPTS,
  type ChatMessage,
} from '../utils/analysisChat';
import { evaluateMultiIndicatorAnalysis } from '../utils/analysisEngine';
import { computeChatPanelMetrics } from '../utils/chatLayout';
import { formatPrice } from '../utils/formatters';

interface AnalysisChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  selectedSymbol: string;
  timeframe: Timeframe;
  markets: MarketQuote[];
  candleData: CandleResponse | null;
}

function buildWelcomeMessage(symbol: string, timeframe: Timeframe): ChatMessage {
  return {
    id: 'welcome-romanfx',
    role: 'assistant',
    symbolTag: symbol,
    timestampUtc: new Date().toISOString().slice(11, 19) + ' UTC',
    text: [
      `ROMANFX Market Analysis Desk ready for ${symbol} (${timeframe}).`,
      'Ask about EMA 200 trend bias, RSI 14, MACD, ADX 14, Bollinger Bands, ATR volatility, Support & Resistance, Order Blocks, conflicting signals, or any live instrument.',
      'ANALYSIS ONLY — NO TRADING. Educational analysis only; no indicator guarantees future price movements.',
    ].join('\n\n'),
  };
}

export const AnalysisChatPanel: React.FC<AnalysisChatPanelProps> = ({
  isOpen,
  onClose,
  selectedSymbol,
  timeframe,
  markets,
  candleData,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMessage(selectedSymbol, timeframe),
  ]);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const inst = INSTRUMENT_MAP.get(selectedSymbol) ?? INSTRUMENTS[0];
  const activeQuote = markets.find((m) => m.symbol === selectedSymbol) ?? candleData?.quote ?? null;
  const candles = candleData?.candles ?? [];
  const activeFeedStatus = candleData?.feedStatus ?? activeQuote?.feedStatus ?? 'disconnected';
  const activeProvider = candleData?.provider ?? activeQuote?.provider ?? 'Market Feed';

  const analysis = useMemo(
    () =>
      evaluateMultiIndicatorAnalysis({
        candles,
        decimals: inst.decimals,
        feedStatus: activeFeedStatus,
        provider: activeProvider,
      }),
    [candles, inst.decimals, activeFeedStatus, activeProvider],
  );

  // VisualViewport listener for iOS Safari / Android Chrome virtual keyboard protection
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;

    const syncViewportVars = () => {
      const vv = window.visualViewport;
      const isDesktop = window.innerWidth >= 1024;
      const metrics = computeChatPanelMetrics({
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        visualViewportHeight: vv?.height,
        visualViewportOffsetTop: vv?.offsetTop,
        isDesktop,
        bottomNavHeight: 64,
        safeAreaTop: 0,
        safeAreaBottom: 0,
      });

      root.style.setProperty('--romanfx-kb-offset', `${metrics.keyboardHeightPx}px`);
      root.style.setProperty('--romanfx-chat-height', `${metrics.heightPx}px`);
    };

    syncViewportVars();
    window.addEventListener('resize', syncViewportVars);
    window.visualViewport?.addEventListener('resize', syncViewportVars);
    window.visualViewport?.addEventListener('scroll', syncViewportVars);

    return () => {
      window.removeEventListener('resize', syncViewportVars);
      window.visualViewport?.removeEventListener('resize', syncViewportVars);
      window.visualViewport?.removeEventListener('scroll', syncViewportVars);
    };
  }, [isOpen]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Auto-scroll message feed whenever new messages arrive or panel opens
  useEffect(() => {
    if (!isOpen) return;
    const container = scrollRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, isOpen]);

  const sendQuery = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const now = new Date();
    const userMsg: ChatMessage = {
      id: `msg-${now.getTime()}-u`,
      role: 'user',
      text: trimmed,
      timestampUtc: now.toISOString().slice(11, 19) + ' UTC',
    };
    const reply = generateAnalysisReply(
      trimmed,
      {
        selectedSymbol,
        timeframe,
        decimals: inst.decimals,
        markets,
        candleData,
        analysis,
      },
      new Date(now.getTime() + 1),
    );
    setMessages((prev) => [...prev, userMsg, reply]);
    setDraft('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuery(draft);
  };

  const handleClear = () => {
    setMessages([buildWelcomeMessage(selectedSymbol, timeframe)]);
  };

  const livePriceLabel = formatPrice(
    activeQuote?.price ?? analysis.summary.currentPrice,
    inst.decimals,
  );

  return (
    <>
      {/* Subtle Backdrop covering only the area above the fixed 64px mobile bottom nav so the remaining 25% of the app stays visible and dismissible */}
      <div
        data-testid="chat-backdrop"
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-x-0 top-0 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] lg:bottom-0 lg:left-[232px] z-30 bg-black/45 transition-opacity duration-300 ease-out ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Fixed 75vh ROMANFX Analysis Chat Panel — Full Width, Rounded Top Corners, Zero Bottom-Nav Overlap, Keyboard Safe */}
      <section
        data-testid="romanfx-chat-panel"
        role="dialog"
        aria-modal="false"
        aria-label="ROMANFX Market Analysis Chat"
        aria-hidden={!isOpen}
        className={`fixed left-0 right-0 lg:left-[232px] z-30 w-full lg:w-[calc(100%-232px)] h-[min(75vh,var(--romanfx-chat-height,75vh))] max-h-[calc(100dvh-64px-env(safe-area-inset-bottom,0px)-env(safe-area-inset-top,0px))] lg:max-h-[75vh] bottom-[max(var(--romanfx-kb-offset,0px),calc(64px+env(safe-area-inset-bottom,0px)))] lg:bottom-0 rounded-t-[20px] bg-[#0A0A0A] border-t-2 border-x border-[#D4AF37]/45 shadow-[0_-16px_48px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden transition-all duration-300 ease-out will-change-transform ${
          isOpen
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-[calc(100%+96px)] opacity-0 pointer-events-none'
        }`}
      >
        {/* Top Handle & Header (Fixed at top of Chat panel) */}
        <div className="shrink-0 bg-[#0E1117] border-b border-[#232733] px-4 pt-2 pb-3">
          <div className="w-10 h-1 rounded-full bg-[#D4AF37]/40 mx-auto mb-2.5" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/45 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 text-[#E6C55A]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#F1F2F6] truncate">
                    ROMANFX Analysis Chat
                  </h2>
                  <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#E6C55A] bg-[#D4AF37]/12 border border-[#D4AF37]/35 rounded whitespace-nowrap">
                    <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    ANALYSIS ONLY — NO TRADING
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#8E96A8] truncate">
                  {selectedSymbol} · {timeframe} · {livePriceLabel} · {analysis.marketBias}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="chat-clear-btn"
                aria-label="Clear chat messages"
                title="Clear chat history"
                onClick={handleClear}
                className="w-8 h-8 rounded-lg border border-[#232733] bg-[#111318] text-[#8E96A8] hover:text-[#F1F2F6] hover:border-[#3A4052] inline-flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="chat-close-btn"
                aria-label="Close analysis chat"
                onClick={onClose}
                className="w-8 h-8 rounded-lg border border-[#232733] bg-[#111318] text-[#A1A8B8] hover:text-[#E6C55A] hover:border-[#D4AF37]/50 inline-flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Quick Analytical Prompt Row (Fixed below header) */}
        <div className="shrink-0 px-4 py-2 border-b border-[#1A1E29] bg-[#0B0D12] flex items-center gap-1.5 overflow-x-auto">
          {QUICK_CHAT_PROMPTS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`chat-prompt-${item.id}`}
              onClick={() => sendQuery(item.query)}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#232733] bg-[#111318] text-[#C8CEDB] hover:border-[#D4AF37]/55 hover:text-[#E6C55A] transition-colors whitespace-nowrap shrink-0"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Scrollable Message Area */}
        <div
          ref={scrollRef}
          data-testid="chat-messages-scroll"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-line ${
                    isUser
                      ? 'bg-[#D4AF37]/18 border border-[#D4AF37]/45 text-[#F6E9B2]'
                      : 'bg-[#111318] border border-[#232733] text-[#E5E7EB]'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="mt-1 px-1 text-[10px] font-mono text-[#6E7689]">
                  {isUser ? 'You' : `ROMANFX Desk${msg.symbolTag ? ` · ${msg.symbolTag}` : ''}`} ·{' '}
                  {msg.timestampUtc}
                </span>
              </div>
            );
          })}
        </div>

        {/* Fixed Bottom Message Input (Never covered by keyboard or mobile bottom nav) */}
        <form
          data-testid="chat-input-bar"
          onSubmit={handleSubmit}
          className="shrink-0 px-3 sm:px-4 py-2.5 border-t border-[#232733] bg-[#0E1117] flex items-center gap-2"
        >
          <label htmlFor="romanfx-chat-input" className="sr-only">
            Ask ROMANFX market analysis desk
          </label>
          <input
            ref={inputRef}
            id="romanfx-chat-input"
            data-testid="chat-message-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => {
              window.setTimeout(() => {
                inputRef.current?.scrollIntoView({ block: 'nearest' });
              }, 150);
            }}
            placeholder={`Ask about ${selectedSymbol} EMA 200, RSI, MACD, S&R...`}
            autoComplete="off"
            className="flex-1 min-w-0 bg-[#111318] border border-[#2E3342] rounded-xl px-3.5 py-2.5 text-[16px] sm:text-sm text-[#F1F2F6] placeholder:text-[#6E7689] focus:outline-none focus:border-[#D4AF37]/70"
          />
          <button
            type="submit"
            data-testid="chat-send-btn"
            disabled={draft.trim().length === 0}
            aria-label="Send analysis message"
            className="h-[44px] sm:h-[40px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0A0A0A] font-semibold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-[#E6C55A] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </>
  );
};
