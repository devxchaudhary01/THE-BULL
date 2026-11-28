import { useEffect, useRef, useState } from "react";
import { fmt } from "../lib/market";

/** Price that flashes green/red when it ticks. */
export function LivePrice({ value, digits = 2, className = "" }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState("");
  const [n, setN] = useState(0);

  useEffect(() => {
    if (prev.current != null && value != null && value !== prev.current) {
      setFlash(value > prev.current ? "flash-up" : "flash-down");
      setN((x) => x + 1);
    }
    prev.current = value;
  }, [value]);

  return (
    <span key={n} className={`num rounded px-0.5 -mx-0.5 ${flash} ${className}`}>
      {fmt(value, digits)}
    </span>
  );
}

/** Tiny SVG trend line. */
export function Sparkline({ data, up, width = 72, height = 26 }) {
  if (!data || data.length < 2) return <div style={{ width, height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data
    .map((v, i) => `${((i / (data.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`)
    .join(" ");
  const color = up ? "var(--color-up)" : "var(--color-down)";
  return (
    <svg width={width} height={height} className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function ChangePill({ change, pct, className = "" }) {
  const up = (change ?? 0) >= 0;
  return (
    <span
      className={`num inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${
        change == null ? "bg-white/5 text-mute" : up ? "bg-up/10 text-up" : "bg-down/10 text-down"
      } ${className}`}
    >
      {change == null ? "--" : `${up ? "▲" : "▼"} ${fmt(Math.abs(change))} (${fmt(Math.abs(pct))}%)`}
    </span>
  );
}

export function Stat({ label, value, className = "" }) {
  return (
    <div className={className}>
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className="num text-sm font-medium text-slate-200">{value}</div>
    </div>
  );
}
