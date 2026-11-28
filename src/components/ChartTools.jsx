import { useEffect, useRef, useState } from "react";
import { Activity, Check, Maximize2, Minimize2 } from "lucide-react";
import { INDICATORS } from "../lib/indicators";

export function IndicatorMenu({ selected, onChange, intraday }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const count = selected.filter((id) => id !== "vol").length;

  const group = (kind, title) => (
    <>
      <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-mute">{title}</div>
      {INDICATORS.filter((d) => d.kind === kind).map((d) => {
        const on = selected.includes(d.id);
        const disabled = d.intradayOnly && !intraday;
        return (
          <button
            key={d.id}
            onClick={() => toggle(d.id)}
            disabled={disabled}
            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-slate-200 hover:bg-white/5 disabled:opacity-40"
            title={disabled ? "Only on intraday timeframes" : undefined}
          >
            <span
              className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${
                on ? "border-brand bg-brand text-ink-950" : "border-white/20"
              }`}
            >
              {on && <Check size={11} strokeWidth={3} />}
            </span>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: d.color || "#8391a7" }} />
            <span className="flex-1">{d.label}</span>
          </button>
        );
      })}
    </>
  );

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
          open ? "bg-white/10 text-white" : "bg-ink-850 text-slate-300 hover:text-white"
        }`}
      >
        <Activity size={14} />
        Indicators
        {count > 0 && <span className="rounded bg-brand/20 px-1 text-[10px] text-brand">{count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-64 overflow-hidden rounded-xl border border-white/10 bg-ink-800 pb-2 shadow-2xl shadow-black/50">
          {group("overlay", "On price")}
          {group("pane", "Below chart")}
          {selected.length > 0 && (
            <button
              onClick={() => onChange([])}
              className="mx-3 mt-2 text-xs text-mute hover:text-down"
            >
              Remove all
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Toggles browser full-screen on the given element. */
export function useFullscreen(ref) {
  const [isFull, setIsFull] = useState(false);
  useEffect(() => {
    const onChange = () => setIsFull(document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [ref]);
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else ref.current?.requestFullscreen?.();
  };
  return [isFull, toggle];
}

export function FullscreenButton({ isFull, onClick }) {
  return (
    <button
      onClick={onClick}
      title={isFull ? "Exit full screen (Esc)" : "Full screen chart"}
      className="grid h-8 w-8 place-items-center rounded-lg bg-ink-850 text-slate-300 hover:text-white"
    >
      {isFull ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
    </button>
  );
}
