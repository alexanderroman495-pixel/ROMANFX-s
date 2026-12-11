import { useId } from 'react';

export function BrandMark({ size = 32 }: { size?: number }) {
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="8"
        fill={`url(#${gradId})`}
        stroke="#E6C55A"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <path
        d="M11 26V10H19.2C22.4 10 24.5 11.7 24.5 14.5C24.5 16.7 23.2 18.2 21.1 18.7L25.2 26H21.3L17.6 19.2H14.4V26H11ZM14.4 16.3H18.8C20.2 16.3 21.1 15.6 21.1 14.5C21.1 13.4 20.2 12.8 18.8 12.8H14.4V16.3Z"
        fill="#0A0B0E"
      />
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0D278" />
          <stop offset="0.52" stopColor="#D4AF37" />
          <stop offset="1" stopColor="#9A7B22" />
        </linearGradient>
      </defs>
    </svg>
  );
}
