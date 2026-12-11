import { AlertCircle, AlertTriangle, Clock, Radio, WifiOff } from 'lucide-react';
import type { FeedStatus } from '../types/market';

interface FeedStatusLabelProps {
  status: FeedStatus;
  delayMinutes?: number;
  provider?: string;
  updatedAt?: string;
  compact?: boolean;
  isLoading?: boolean;
  allowWrap?: boolean;
}

function formatUtcClock(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} UTC`;
}

export function FeedStatusLabel({
  status,
  delayMinutes = 0,
  provider,
  updatedAt,
  compact = false,
  isLoading = false,
  allowWrap = false,
}: FeedStatusLabelProps) {
  const utcClock = !compact ? formatUtcClock(updatedAt) : null;
  const wrapClass = allowWrap
    ? 'whitespace-normal sm:whitespace-nowrap min-w-0 max-w-full leading-snug'
    : 'whitespace-nowrap shrink-0';

  if (isLoading) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#8E96A8] ${wrapClass}`}>
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Connecting...</span>
      </span>
    );
  }

  if (status === 'live') {
    return (
      <span
        data-testid="feed-status-badge"
        className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981] ${wrapClass}`}
      >
        <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          LIVE
          {!compact && provider ? ` · ${provider}` : ''}
          {utcClock ? ` · ${utcClock}` : ''}
        </span>
      </span>
    );
  }

  if (status === 'stale') {
    return (
      <span
        data-testid="feed-status-badge"
        className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] ${wrapClass}`}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          STALE
          {!compact && provider ? ` · ${provider}` : ''}
          {utcClock ? ` · ${utcClock}` : ''}
        </span>
      </span>
    );
  }

  if (status === 'delayed') {
    const delayText = delayMinutes > 0 ? `DELAYED (${delayMinutes}m)` : 'DELAYED';
    return (
      <span
        data-testid="feed-status-badge"
        className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF37] ${wrapClass}`}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {delayText}
          {!compact && provider ? ` · ${provider}` : ''}
          {utcClock ? ` · ${utcClock}` : ''}
        </span>
      </span>
    );
  }

  if (status === 'sample') {
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] ${wrapClass}`}>
        <AlertTriangle className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
        <span>SCHEDULED REFERENCE</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        data-testid="feed-status-badge"
        className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] ${wrapClass}`}
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>ERROR</span>
      </span>
    );
  }

  return (
    <span
      data-testid="feed-status-badge"
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] ${wrapClass}`}
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status === 'disconnected' ? 'DISCONNECTED' : 'UNAVAILABLE'}</span>
    </span>
  );
}
