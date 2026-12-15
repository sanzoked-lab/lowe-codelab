'use client';

import { useId } from 'react';

interface ProgressRingProps {
  value: number;
  size?: number;
  label?: string;
  caption?: string;
}

export function ProgressRing({ value, size = 116, label, caption }: ProgressRingProps) {
  const id = useId().replace(/:/g, '');
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, value)) / 100);

  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e8625b" />
            <stop offset="0.6" stopColor="#d93649" />
            <stop offset="1" stopColor="#efbd89" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx="60" cy="60" r={radius} fill="none" strokeWidth="9" />
        <circle
          className="ring-fill"
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="9"
          stroke={`url(#ring-${id})`}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="ring-label">
        <b>{label ?? `${Math.round(value)}%`}</b>
        {caption ? <span>{caption}</span> : null}
      </div>
    </div>
  );
}

