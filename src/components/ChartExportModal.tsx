import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Check, CheckCircle2, Copy, Download, ShieldAlert, X } from 'lucide-react';
import type {
  Candle,
  ChartType,
  FeedStatus,
  IndicatorToggles,
  MarketQuote,
  TechnicalSummary,
  Timeframe,
} from '../types/market';
import type { MultiIndicatorAnalysis } from '../utils/analysisEngine';
import {
  buildSnapshotChecklist,
  copyChartSnapshotToClipboard,
  generateChartSnapshotPreview,
  triggerSnapshotDownload,
  type ChartSnapshotPreview,
  type ExportLayout,
  type ExportResolution,
} from '../utils/chartExport';

interface ChartExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceCanvas: HTMLCanvasElement | null;
  symbol: string;
  instrumentName: string;
  exchange: string;
  timeframe: Timeframe;
  chartType: ChartType;
  decimals: number;
  quote: MarketQuote | null;
  candles: Candle[];
  indicators: IndicatorToggles;
  summary: TechnicalSummary;
  analysis: MultiIndicatorAnalysis;
  feedStatus: FeedStatus;
  delayMinutes: number;
  provider: string;
  dataTimestamp?: string;
}

export const ChartExportModal: React.FC<ChartExportModalProps> = ({
  isOpen,
  onClose,
  sourceCanvas,
  symbol,
  instrumentName,
  exchange,
  timeframe,
  chartType,
  decimals,
  quote,
  candles,
  indicators,
  summary,
  analysis,
  feedStatus,
  delayMinutes,
  provider,
  dataTimestamp,
}) => {
  const [resolution, setResolution] = useState<ExportResolution>(2);
  const [layout, setLayout] = useState<ExportLayout>('full-report');
  const [preview, setPreview] = useState<ChartSnapshotPreview | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'saved'>('idle');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'unsupported'>('idle');

  const checklist = useMemo(
    () =>
      buildSnapshotChecklist({
        candleCount: candles.length,
        indicators,
        summary,
        decimals,
        marketBias: analysis.marketBias,
      }),
    [candles.length, indicators, summary, decimals, analysis.marketBias],
  );

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Render live high-resolution preview whenever modal opens or export options change
  useEffect(() => {
    if (!isOpen || !sourceCanvas || candles.length === 0) return;

    let cancelled = false;
    setIsRendering(true);
    setErrorMessage(null);
    setDownloadState('idle');
    setCopyState('idle');

    generateChartSnapshotPreview({
      sourceCanvas,
      symbol,
      instrumentName,
      exchange,
      timeframe,
      chartType,
      decimals,
      quote,
      latestCandle: candles[candles.length - 1] ?? null,
      indicators,
      summary,
      analysis,
      feedStatus,
      delayMinutes,
      provider,
      dataTimestamp,
      resolution,
      layout,
    })
      .then((result) => {
        if (!cancelled) {
          setPreview(result);
          setIsRendering(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to render chart snapshot.');
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    sourceCanvas,
    symbol,
    instrumentName,
    exchange,
    timeframe,
    chartType,
    decimals,
    quote,
    candles,
    indicators,
    summary,
    analysis,
    feedStatus,
    delayMinutes,
    provider,
    dataTimestamp,
    resolution,
    layout,
  ]);

  if (!isOpen) return null;

  const handleDownload = () => {
    if (!preview) return;
    triggerSnapshotDownload(preview.blob, preview.dataUrl, preview.filename);
    setDownloadState('saved');
    window.setTimeout(() => setDownloadState('idle'), 2400);
  };

  const handleCopy = async () => {
    if (!preview) return;
    const copied = await copyChartSnapshotToClipboard(preview.blob);
    setCopyState(copied ? 'copied' : 'unsupported');
    window.setTimeout(() => setCopyState('idle'), 2600);
  };

  return (
    <div
      data-testid="chart-export-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chart-export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#0D1016] border border-[#2E3342] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#232733] bg-[#0A0A0A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4 text-[#E6C55A]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="chart-export-modal-title"
                className="text-sm sm:text-base font-semibold text-[#F1F2F6] truncate"
              >
                High-Resolution Chart Export
              </h2>
              <p className="text-[11px] text-[#8E96A8] font-mono truncate">
                {symbol} · {timeframe}
                {preview ? ` · ${preview.width} × ${preview.height} px (${preview.scale}× PNG)` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-export-modal-btn"
            aria-label="Close export preview"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#232733] bg-[#111318] text-[#A1A8B8] hover:text-[#F1F2F6] hover:border-[#3A4052] inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Options & Capture Checklist Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#232733] bg-[#111318] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Resolution Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8E96A8]">
                Resolution
              </span>
              <div
                className="inline-flex items-center bg-[#0A0A0A] p-0.5 rounded-lg border border-[#232733]"
                role="group"
                aria-label="Export resolution"
              >
                <button
                  type="button"
                  data-testid="export-res-2x"
                  aria-pressed={resolution === 2}
                  onClick={() => setResolution(2)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                    resolution === 2
                      ? 'bg-[#D4AF37] text-[#0A0A0A] font-semibold'
                      : 'text-[#A1A8B8] hover:text-[#F1F2F6]'
                  }`}
                >
                  2× Retina HD
                </button>
                <button
                  type="button"
                  data-testid="export-res-3x"
                  aria-pressed={resolution === 3}
                  onClick={() => setResolution(3)}
                  className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                    resolution === 3
                      ? 'bg-[#D4AF37] text-[#0A0A0A] font-semibold'
                      : 'text-[#A1A8B8] hover:text-[#F1F2F6]'
                  }`}
                >
                  3× Ultra-HD
                </button>
              </div>
            </div>

            {/* Layout Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8E96A8]">
                Layout
              </span>
              <div
                className="inline-flex items-center bg-[#0A0A0A] p-0.5 rounded-lg border border-[#232733]"
                role="group"
                aria-label="Export layout"
              >
                <button
                  type="button"
                  data-testid="export-layout-full"
                  aria-pressed={layout === 'full-report'}
                  onClick={() => setLayout('full-report')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                    layout === 'full-report'
                      ? 'bg-[#D4AF37]/20 text-[#E6C55A] border border-[#D4AF37]/50 font-medium'
                      : 'text-[#A1A8B8] hover:text-[#F1F2F6]'
                  }`}
                >
                  Full Analysis Report
                </button>
                <button
                  type="button"
                  data-testid="export-layout-compact"
                  aria-pressed={layout === 'compact-chart'}
                  onClick={() => setLayout('compact-chart')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                    layout === 'compact-chart'
                      ? 'bg-[#D4AF37]/20 text-[#E6C55A] border border-[#D4AF37]/50 font-medium'
                      : 'text-[#A1A8B8] hover:text-[#F1F2F6]'
                  }`}
                >
                  Compact + Bias Strip
                </button>
              </div>
            </div>
          </div>

          {/* Verified Capture Checklist */}
          <div
            data-testid="export-capture-checklist"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#C8CEDB]"
          >
            {checklist.map((item) => (
              <div key={item.id} className="inline-flex items-center gap-1.5">
                {item.id === 'disclaimer' ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.included ? 'text-[#10B981]' : 'text-[#8E96A8]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span className="text-[#8E96A8]">{item.label}:</span>
                <span
                  className={`font-mono font-medium ${
                    item.id === 'disclaimer'
                      ? 'text-[#E6C55A]'
                      : item.id === 'ema200'
                        ? 'text-[#D4AF37]'
                        : 'text-[#F1F2F6]'
                  }`}
                >
                  {item.detail}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Live High-Res PNG Preview Area */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#06070A] flex items-start justify-center">
          {errorMessage ? (
            <div className="my-12 px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#F87171]">
              {errorMessage}
            </div>
          ) : isRendering || !preview ? (
            <div className="my-16 text-xs font-mono text-[#8E96A8]">
              Rendering high-resolution PNG snapshot...
            </div>
          ) : (
            <div className="w-full flex flex-col items-center gap-2">
              <img
                data-testid="export-preview-image"
                src={preview.dataUrl}
                alt={`High-resolution ROMANFX ${symbol} ${timeframe} chart analysis snapshot`}
                className="w-full h-auto rounded-lg border border-[#232733] shadow-2xl"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[#232733] bg-[#0A0A0A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-[#8E96A8] truncate">
            {preview ? (
              <>
                <span className="text-[#C8CEDB]">{preview.filename}</span>
                <span className="mx-2 text-[#3A4052]">·</span>
                <span data-testid="export-dimensions-label">
                  {preview.width} × {preview.height} px
                </span>
                <span className="mx-2 text-[#3A4052]">·</span>
                <span>~{preview.sizeKb} KB</span>
              </>
            ) : (
              'Preparing high-resolution PNG...'
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              data-testid="modal-copy-png-btn"
              disabled={!preview || isRendering}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#2E3342] bg-[#111318] text-[#E5E7EB] hover:border-[#D4AF37]/50 hover:text-[#E6C55A] disabled:opacity-50 transition-colors"
            >
              {copyState === 'copied' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copyState === 'copied'
                ? 'Copied PNG'
                : copyState === 'unsupported'
                  ? 'Use Download'
                  : 'Copy Image'}
            </button>

            <button
              type="button"
              data-testid="modal-download-png-btn"
              disabled={!preview || isRendering}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#0A0A0A] hover:bg-[#E6C55A] disabled:opacity-50 transition-colors"
            >
              {downloadState === 'saved' ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {downloadState === 'saved' ? 'Saved High-Res PNG' : 'Download High-Res PNG'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
