import type { MarketQuote } from '../types/market';

interface SparklineProps {
  quote: MarketQuote;
  width?: number;
  height?: number;
}

export function Sparkline({ quote, width = 64, height = 24 }: SparklineProps) {
  if (quote.price === null || quote.open === null || quote.dayHigh === null || quote.dayLow === null) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line
          x1="2"
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="#323746"
          strokeWidth="1.25"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const prev = quote.previousClose ?? quote.open;
  const low = Math.min(quote.dayLow, prev, quote.open, quote.price);
  const high = Math.max(quote.dayHigh, prev, quote.open, quote.price);
  const mid1 = (prev + quote.open) / 2;
  const mid2 = quote.change !== null && quote.change >= 0 ? (quote.open + high) / 2 : (quote.open + low) / 2;
  const mid3 = quote.change !== null && quote.change >= 0 ? (low + quote.price) / 2 : (high + quote.price) / 2;

  const points = [prev, mid1, quote.open, mid2, mid3, quote.price];
  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const span = maxVal - minVal || 1;
  const padY = 3;

  const path = points
    .map((val, idx) => {
      const x = (idx / (points.length - 1)) * (width - 4) + 2;
      const y = height - padY - ((val - minVal) / span) * (height - padY * 2);
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const isUp = (quote.change ?? 0) >= 0;
  const stroke = isUp ? '#10B981' : '#EF4444';

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <path d={path} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
