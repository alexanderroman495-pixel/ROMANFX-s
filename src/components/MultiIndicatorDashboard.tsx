import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Info, ShieldCheck } from 'lucide-react';
import type { Timeframe } from '../types/market';
import type { IndicatorCondition, MultiIndicatorAnalysis } from '../utils/analysisEngine';
import { formatPrice } from '../utils/formatters';

interface MultiIndicatorDashboardProps {
  analysis: MultiIndicatorAnalysis;
  timeframe: Timeframe;
  decimals: number;
}

function conditionBadgeClass(condition: IndicatorCondition): string {
  switch (condition) {
    case 'Bullish':
      return 'bg-[#10B981]/15 border-[#10B981]/45 text-[#34D399]';
    case 'Bearish':
      return 'bg-[#EF4444]/15 border-[#EF4444]/45 text-[#F87171]';
    case 'Neutral':
      return 'bg-[#D4AF37]/15 border-[#D4AF37]/45 text-[#E6C55A]';
    case 'Non-Directional':
      return 'bg-[#60A5FA]/12 border-[#60A5FA]/35 text-[#93C5FD]';
    case 'Insufficient Data':
    default:
      return 'bg-[#F59E0B]/12 border-[#F59E0B]/40 text-[#FBBF24]';
  }
}

export function MultiIndicatorDashboard({
  analysis,
  timeframe,
  decimals,
}: MultiIndicatorDashboardProps) {
  const [expandedInfoIds, setExpandedInfoIds] = useState<Record<string, boolean>>({});
  const [showConfidenceMethodology, setShowConfidenceMethodology] = useState(false);
  const [showAllIndicators, setShowAllIndicators] = useState(true);

  const toggleInfo = (id: string) => {
    setExpandedInfoIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const {
    summary,
    marketBias,
    trendStrength,
    momentumStatus,
    volatilityStatus,
    indicatorAgreement,
    indicatorAgreementDetail,
    conflictingIndicators,
    marketCondition,
    analysisConfidence,
    dataQuality,
    nearestSupport,
    nearestResistance,
    orderBlocks,
    wickRejections,
    powerOfThree,
    marketStructure,
    liquidityLevels,
    indicators,
  } = analysis;

  return (
    <div data-testid="multi-indicator-dashboard" className="space-y-4">
      {/* 1. Multi-Indicator Executive Matrix */}
      <section
        data-testid="market-bias-card"
        className="bg-[#111318] border border-[#232733] rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-semibold tracking-wide text-[#F1F2F6]">
              MULTI-INDICATOR MARKET ANALYSIS ({timeframe})
            </h2>
            <p className="text-xs text-[#8E96A8] mt-0.5">
              Educational analytical dashboard evaluating trend, momentum, trend strength, volatility, structure, and signal alignment.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="market-bias-value"
              className={`px-3 py-1 rounded-md text-xs font-mono font-bold tracking-wide border ${
                marketBias === 'BIAS: UP'
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                  : marketBias === 'BIAS: DOWN'
                    ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#F87171]'
                    : 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E6C55A]'
              }`}
            >
              {marketBias}
            </span>
            <span
              data-testid="indicator-agreement-badge"
              className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border ${
                indicatorAgreement === 'ALIGNED UP'
                  ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#34D399]'
                  : indicatorAgreement === 'ALIGNED DOWN'
                    ? 'bg-[#EF4444]/12 border-[#EF4444]/40 text-[#F87171]'
                    : 'bg-[#F59E0B]/15 border-[#F59E0B]/45 text-[#FBBF24]'
              }`}
            >
              {indicatorAgreement}
            </span>
          </div>
        </div>

        {/* 8 Core Analytical Dimensions Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Trend Direction (Price vs EMA 200) */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">TREND DIRECTION</div>
            <div className="text-sm font-semibold text-[#F1F2F6]">{marketBias}</div>
            <div className="font-mono tabular-nums text-[11px] text-[#D4AF37]">
              Price{' '}
              <span data-testid="bias-current-price" className="text-[#F1F2F6]">
                {summary.currentPrice !== null ? formatPrice(summary.currentPrice, decimals) : '—'}
              </span>{' '}
              · EMA200{' '}
              <span data-testid="bias-ema200-value">
                {summary.ema200 !== null ? formatPrice(summary.ema200, decimals) : '—'}
              </span>
            </div>
          </div>

          {/* Trend Strength (ADX 14) */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">TREND STRENGTH</div>
            <div className="text-sm font-semibold text-[#F1F2F6]">{trendStrength}</div>
            <div className="font-mono tabular-nums text-[11px] text-[#A1A8B8]">
              ADX (14): {summary.adx14 !== null ? summary.adx14.toFixed(1) : '—'} (non-directional)
            </div>
          </div>

          {/* Momentum Status */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">MOMENTUM STATUS</div>
            <div className="text-sm font-semibold text-[#F1F2F6]">{momentumStatus}</div>
            <div className="font-mono tabular-nums text-[11px] text-[#A1A8B8]">
              RSI {summary.rsi14 !== null ? summary.rsi14.toFixed(1) : '—'} · MACD {summary.macdBias}
            </div>
          </div>

          {/* Volatility Status */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">VOLATILITY STATUS</div>
            <div className="text-sm font-semibold text-[#F1F2F6]">{volatilityStatus}</div>
            <div className="font-mono tabular-nums text-[11px] text-[#A1A8B8]">
              ATR {summary.atr14 !== null ? formatPrice(summary.atr14, decimals) : '—'}
              {summary.bollingerBandwidthPct !== null
                ? ` · BBW ${summary.bollingerBandwidthPct.toFixed(2)}%`
                : ''}
            </div>
          </div>

          {/* Indicator Agreement */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">INDICATOR AGREEMENT</div>
            <div
              className={`text-sm font-semibold ${
                indicatorAgreement === 'ALIGNED UP'
                  ? 'text-[#34D399]'
                  : indicatorAgreement === 'ALIGNED DOWN'
                    ? 'text-[#F87171]'
                    : 'text-[#FBBF24]'
              }`}
            >
              {indicatorAgreement}
            </div>
            <div className="text-[11px] text-[#A1A8B8]">{indicatorAgreementDetail}</div>
          </div>

          {/* Market Condition */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">MARKET CONDITION</div>
            <div className="text-sm font-semibold text-[#F1F2F6]">{marketCondition}</div>
            <div className="text-[11px] text-[#A1A8B8]">{marketStructure.structureTrend}</div>
          </div>

          {/* Analysis Confidence (Validated & Documented) */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[#8E96A8]">ANALYSIS CONFIDENCE</span>
              <button
                type="button"
                aria-label="Explain Analysis Confidence methodology"
                aria-expanded={showConfidenceMethodology}
                onClick={() => setShowConfidenceMethodology((v) => !v)}
                className="text-[#8E96A8] hover:text-[#D4AF37] transition-colors"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div
              data-testid="analysis-confidence-status"
              className={`text-sm font-semibold ${
                analysisConfidence.status === 'CONFIRMED ALIGNMENT'
                  ? 'text-[#34D399]'
                  : analysisConfidence.status === 'MODERATE ALIGNMENT'
                    ? 'text-[#E6C55A]'
                    : 'text-[#FBBF24]'
              }`}
            >
              {analysisConfidence.status}
              {analysisConfidence.agreementRatioPercent !== null &&
              analysisConfidence.status !== 'NOT CONFIRMED'
                ? ` (${analysisConfidence.agreementRatioPercent}% agree)`
                : ''}
            </div>
            <div className="text-[11px] text-[#7E8699]">
              Agreement ratio only — not outcome probability
            </div>
          </div>

          {/* Data Quality */}
          <div className="bg-[#0A0A0A] border border-[#1E222E] rounded-lg p-3 space-y-1">
            <div className="text-[11px] font-medium text-[#8E96A8]">DATA QUALITY</div>
            <div
              className={`text-sm font-semibold ${
                dataQuality.status === 'Verified Live'
                  ? 'text-[#34D399]'
                  : dataQuality.status === 'Disconnected'
                    ? 'text-[#F87171]'
                    : 'text-[#FBBF24]'
              }`}
            >
              {dataQuality.status}
            </div>
            <div className="text-[11px] text-[#A1A8B8] truncate">
              {dataQuality.candleCount} bars · {dataQuality.provider}
            </div>
          </div>
        </div>

        {/* Expandable Confidence Methodology Disclosure */}
        {showConfidenceMethodology && (
          <div className="p-3 rounded-lg bg-[#0D1017] border border-[#D4AF37]/35 text-xs text-[#C8CEDB] leading-relaxed">
            <span className="font-semibold text-[#E6C55A]">Validated Calculation Method: </span>
            {analysisConfidence.methodology}
          </div>
        )}

        {/* Conflicting Indicators Panel */}
        <div
          data-testid="conflicting-signals-panel"
          className={`rounded-lg border p-3 text-xs ${
            conflictingIndicators.length > 0
              ? 'bg-[#F59E0B]/8 border-[#F59E0B]/35 text-[#FDE68A]'
              : 'bg-[#10B981]/8 border-[#10B981]/30 text-[#A7F3D0]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold mb-1">
            {conflictingIndicators.length > 0 ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden="true" />
                <span>CONFLICTING INDICATORS ({conflictingIndicators.length})</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                <span>CONFLICTING INDICATORS: NONE DETECTED</span>
              </>
            )}
          </div>
          {conflictingIndicators.length > 0 ? (
            <ul className="space-y-1 pl-5 list-disc text-[#E5E7EB]">
              {conflictingIndicators.map((conflict, idx) => (
                <li key={idx}>{conflict}</li>
              ))}
            </ul>
          ) : (
            <p className="text-[#C8CEDB]">
              Active directional and strength readings do not conflict on this timeframe. No indicator guarantees future price movements.
            </p>
          )}
        </div>
      </section>

      {/* 2. Expandable All-Indicator Breakdown Cards with Educational Info Buttons */}
      <section className="bg-[#111318] border border-[#232733] rounded-xl overflow-hidden">
        <button
          type="button"
          aria-expanded={showAllIndicators}
          onClick={() => setShowAllIndicators((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 border-b border-[#232733] hover:bg-[#151822] transition-colors text-left"
        >
          <div>
            <h3 className="text-sm font-semibold text-[#F1F2F6]">
              Indicator Breakdown & Plain-English Guides (8 Indicators)
            </h3>
            <p className="text-xs text-[#8E96A8] mt-0.5">
              Click the info icon beside any indicator to read what it measures and how to interpret it.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] shrink-0">
            {showAllIndicators ? 'Collapse' : 'Expand'}
            {showAllIndicators ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {showAllIndicators && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {indicators.map((ind) => {
              const infoOpen = Boolean(expandedInfoIds[ind.id]);
              return (
                <div
                  key={ind.id}
                  data-testid={`indicator-card-${ind.id}`}
                  className="bg-[#0A0A0A] border border-[#232733] rounded-lg p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#F1F2F6] truncate">
                          {ind.name}
                        </span>
                        <button
                          type="button"
                          data-testid={`info-btn-${ind.id}`}
                          aria-label={`Explain ${ind.name}`}
                          aria-expanded={infoOpen}
                          onClick={() => toggleInfo(ind.id)}
                          className={`p-0.5 rounded transition-colors shrink-0 ${
                            infoOpen
                              ? 'text-[#D4AF37] bg-[#D4AF37]/15'
                              : 'text-[#8E96A8] hover:text-[#D4AF37]'
                          }`}
                        >
                          <Info className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap shrink-0 ${conditionBadgeClass(ind.condition)}`}
                      >
                        {ind.condition}
                      </span>
                    </div>

                    <div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#E6C55A]">
                        {ind.valueText}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-[#8E96A8] mt-0.5">
                        {ind.secondaryText}
                      </div>
                    </div>

                    <p className="text-xs text-[#C8CEDB] leading-relaxed">{ind.interpretation}</p>

                    {ind.warning && (
                      <div className="flex items-start gap-1.5 text-[11px] text-[#FBBF24] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded px-2 py-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{ind.warning}</span>
                      </div>
                    )}

                    {infoOpen && (
                      <div
                        data-testid={`info-panel-${ind.id}`}
                        className="mt-1 p-2.5 rounded-md bg-[#131722] border border-[#D4AF37]/40 text-[11px] space-y-1.5 text-[#D4D8E2] leading-relaxed"
                      >
                        <div>
                          <span className="font-semibold text-[#E6C55A]">What it measures: </span>
                          {ind.measures}
                        </div>
                        <div>
                          <span className="font-semibold text-[#E6C55A]">Simple guide: </span>
                          {ind.education}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Market Structure, Support & Resistance, Liquidity, Smart Money & Pivots */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-[#111318] border border-[#232733] rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#F1F2F6]">
            Price Action, Market Structure & Smart Money ({timeframe})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">Support / Resistance</div>
              <div className="font-mono tabular-nums text-[#34D399] font-semibold mt-0.5">
                S: {nearestSupport !== null ? formatPrice(nearestSupport, decimals) : '—'}
              </div>
              <div className="font-mono tabular-nums text-[#F87171] font-semibold">
                R: {nearestResistance !== null ? formatPrice(nearestResistance, decimals) : '—'}
              </div>
            </div>

            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">BOS / CHoCH</div>
              <div className="font-semibold text-[#F1F2F6] mt-0.5">
                {marketStructure.latestEvent
                  ? `${marketStructure.latestEvent.kind} (${marketStructure.latestEvent.direction === 'bullish' ? 'UP' : 'DOWN'})`
                  : 'No Break'}
              </div>
              <div className="text-[#A1A8B8]">{marketStructure.structureTrend}</div>
            </div>

            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">Order Blocks</div>
              <div className="font-mono font-semibold text-[#F1F2F6] mt-0.5">
                {orderBlocks.length} active zones
              </div>
              <div className="text-[#A1A8B8]">
                {orderBlocks.filter((o) => o.type === 'bullish').length} Bull ·{' '}
                {orderBlocks.filter((o) => o.type === 'bearish').length} Bear
              </div>
            </div>

            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">Liquidity Analysis</div>
              <div className="font-mono font-semibold text-[#C084FC] mt-0.5">
                {liquidityLevels.length} pools mapped
              </div>
              <div className="text-[#A1A8B8] truncate">
                {liquidityLevels.map((l) => l.label).join(' · ') || 'None'}
              </div>
            </div>

            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">Wick Analysis</div>
              <div className="font-mono font-semibold text-[#D4AF37] mt-0.5">
                {wickRejections.length} sweeps
              </div>
              <div className="text-[#A1A8B8]">Liquidity rejection wicks</div>
            </div>

            <div className="border-t border-[#232733] pt-2">
              <div className="text-[#8E96A8]">Power of Three</div>
              <div className="font-semibold text-[#E6C55A] mt-0.5">
                {powerOfThree.activePhase ?? 'Waiting'}
              </div>
              <div className="text-[#A1A8B8]">Session Bias: {powerOfThree.sessionBias}</div>
            </div>
          </div>
        </section>

        <section className="bg-[#111318] border border-[#232733] rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#F1F2F6]">Classic Pivot Levels</h3>
              <span className="text-xs text-[#8E96A8]">Calculated from live candles</span>
            </div>
            <div className="grid grid-cols-5 gap-2 text-xs">
              {(
                [
                  ['S2', summary.pivots?.s2, 'text-[#EF4444]'],
                  ['S1', summary.pivots?.s1, 'text-[#EF4444]'],
                  ['Pivot', summary.pivots?.pivot, 'text-[#D4AF37]'],
                  ['R1', summary.pivots?.r1, 'text-[#10B981]'],
                  ['R2', summary.pivots?.r2, 'text-[#10B981]'],
                ] as const
              ).map(([label, val, cls]) => (
                <div key={label} className="border-t border-[#232733] pt-2.5">
                  <div className={`font-medium ${cls}`}>{label}</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#F1F2F6] mt-1">
                    {formatPrice(val, decimals)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-2.5 border-t border-[#1D212C] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7E8699]">
            <span>ROMANFX · PROFESSIONAL MARKET ANALYSIS · Educational insights only.</span>
            <span className="text-[#D4AF37] font-semibold">ANALYSIS ONLY — NO TRADING</span>
          </div>
        </section>
      </div>
    </div>
  );
}
