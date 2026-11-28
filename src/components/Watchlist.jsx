import { useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { fmt, ticker, toneClass } from "../lib/market";
import { LivePrice, Sparkline } from "./ui";

export default function Watchlist({ symbols, quotes, selected, onSelect, onAdd, onRemove }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    setBusy(true);
    const ok = await onAdd(input);
    setBusy(false);
    if (ok) setInput("");
  };

  return (
    <aside className="panel flex min-h-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-2 pt-3.5">
        <h2 className="text-sm font-semibold text-white">Watchlist</h2>
        <span className="text-xs text-mute">{symbols.length} symbols</span>
      </div>

      <form onSubmit={submit} className="px-3 pb-2">
        <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-ink-850 px-2.5 focus-within:border-brand/50">
          <Search size={14} className="text-mute" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Add symbol e.g. WIPRO, TATASTEEL"
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-mute/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md p-1 text-mute hover:bg-white/5 hover:text-brand disabled:opacity-40"
            title="Add"
          >
            <Plus size={16} />
          </button>
        </div>
      </form>

      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {symbols.map((s) => {
          const q = quotes[s];
          const active = s === selected;
          return (
            <li key={s}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelect(s)}
                onKeyDown={(e) => e.key === "Enter" && onSelect(s)}
                className={`group relative flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors ${
                  active ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                }`}
              >
                {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-brand" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-white">{ticker(s)}</div>
                  <div className="truncate text-[11px] text-mute">{q?.exchange || "…"}</div>
                </div>
                <Sparkline data={q?.spark} up={(q?.change ?? 0) >= 0} width={56} height={24} />
                <div className="w-[92px] text-right">
                  <LivePrice value={q?.price} className="text-[13px] font-medium text-white" />
                  <div className={`num text-[11px] ${toneClass(q?.change)}`}>
                    {q ? `${q.change >= 0 ? "+" : ""}${fmt(q.changePercent)}%` : "--"}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(s);
                  }}
                  className="absolute -right-0.5 top-1 hidden rounded p-0.5 text-mute hover:text-down group-hover:block"
                  title="Remove"
                >
                  <X size={12} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
