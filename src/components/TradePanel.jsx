import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { RotateCcw, Wallet } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePortfolio } from "../context/PortfolioContext";
import { currencySymbol, fmt, isCrypto, ltpOf, signed, ticker, toneClass } from "../lib/market";
import { calcCharges } from "../lib/charges";
import { ChargesBreakdown } from "./Charges";

export default function TradePanel({ symbol, quote, quotes }) {
  const { user } = useAuth();
  const { pf, placeOrder, reset } = usePortfolio();
  const [side, setSide] = useState("BUY");
  const [qty, setQty] = useState("1");

  const price = quote?.price;
  const cs = currencySymbol(quote?.currency || "INR");
  const value = (Number(qty) || 0) * (price || 0);
  const held = pf.holdings[symbol];
  const crypto = isCrypto(symbol);

  const invested = Object.values(pf.holdings).reduce((a, h) => a + h.qty * h.avg, 0);
  const current = Object.entries(pf.holdings).reduce((a, [s, h]) => a + h.qty * (ltpOf(s, h, quotes) ?? h.avg), 0);
  const unrealized = current - invested;
  const charges = calcCharges({ key: symbol, side, value });
  const totalCharges = pf.charges || 0;

  // Leave a little headroom for charges when buying MAX.
  const maxQty = price ? (side === "BUY" ? (pf.cash * 0.998) / price : held?.qty || 0) : 0;

  const submit = (e) => {
    e.preventDefault();
    const err = placeOrder({ symbol, side, qty, price });
    if (err) return toast.error(err);
    toast.success(`${side === "BUY" ? "Bought" : "Sold"} ${qty} ${ticker(symbol)} @ ${cs}${fmt(price)}`);
  };

  const buy = side === "BUY";

  return (
    <aside className="flex min-h-0 flex-col gap-3">
      <form onSubmit={submit} className="panel p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Place order</h2>
          <span className="text-xs text-mute">Paper trading</span>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-lg bg-ink-850 p-1">
          {["BUY", "SELL"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSide(s)}
              className={`rounded-md py-1.5 text-sm font-semibold transition-colors ${
                side === s ? (s === "BUY" ? "bg-up text-ink-950" : "bg-down text-white") : "text-mute hover:text-white"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-white">{ticker(symbol)}</span>
          <span className="num text-sm text-slate-300">
            {cs}
            {fmt(price)} <span className="text-xs text-mute">market</span>
          </span>
        </div>

        <label className="mt-3 block text-[11px] uppercase tracking-wider text-mute">Quantity</label>
        <div className="mt-1 flex items-center rounded-lg border border-white/[0.08] bg-ink-850 focus-within:border-brand/50">
          <input
            type="number"
            min="0"
            step={crypto ? "0.0001" : "1"}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="num h-10 min-w-0 flex-1 bg-transparent px-3 text-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQty(String(crypto ? Math.floor(maxQty * 10000) / 10000 : Math.floor(maxQty)))}
            className="mr-1.5 rounded-md px-2 py-1 text-xs font-semibold text-brand hover:bg-brand/10"
          >
            MAX
          </button>
        </div>
        <div className="mt-2 flex gap-1.5">
          {(crypto ? ["0.001", "0.01", "0.05", "0.1"] : ["1", "5", "10", "25"]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setQty(v)}
              className="num flex-1 rounded-md bg-white/[0.04] py-1 text-xs text-slate-300 hover:bg-white/[0.08]"
            >
              {v}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-1.5 text-sm">
          <Row label="Order value" value={`${cs}${fmt(value)}`} />
          <ChargesBreakdown charges={charges} />
          <Row
            label={side === "BUY" ? "Total payable" : "Net receivable"}
            value={`${cs}${fmt(side === "BUY" ? value + charges.total : value - charges.total)}`}
          />
          <Row label="Available cash" value={`₹${fmt(pf.cash)}`} />
          {held && <Row label="You hold" value={`${held.qty} @ ${fmt(held.avg)}`} />}
        </div>

        {user ? (
          <button
            type="submit"
            disabled={!price}
            className={`mt-4 h-11 w-full rounded-lg text-sm font-bold tracking-wide transition hover:brightness-110 disabled:opacity-40 ${
              buy ? "bg-up text-ink-950" : "bg-down text-white"
            }`}
          >
            {buy ? "BUY" : "SELL"} {ticker(symbol)}
          </button>
        ) : (
          <Link
            to="/login"
            className="mt-4 flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-bold text-ink-950 hover:brightness-110"
          >
            Log in to trade
          </Link>
        )}
        {quote && !quote.marketOpen && (
          <p className="mt-2 text-center text-[11px] text-mute">Market closed — orders fill at last traded price.</p>
        )}
      </form>

      <div className="panel p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Wallet size={15} className="text-brand" /> Portfolio
          </h2>
          <button
            onClick={() => window.confirm("Reset paper portfolio to starting cash?") && reset()}
            className="rounded p-1 text-mute hover:bg-white/5 hover:text-white"
            title="Reset portfolio"
          >
            <RotateCcw size={13} />
          </button>
        </div>
        <div className="num text-2xl font-semibold text-white">₹{fmt(pf.cash + current)}</div>
        <div className="mb-3 text-xs text-mute">Total account value</div>
        <div className="space-y-1.5 text-sm">
          <Row label="Invested" value={`₹${fmt(invested)}`} />
          <Row label="Current" value={`₹${fmt(current)}`} />
          <Row label="Unrealised P&L" value={`₹${signed(unrealized)}`} tone={unrealized} />
          <Row label="Realised P&L (gross)" value={`₹${signed(pf.realized)}`} tone={pf.realized} />
          <Row label="Charges paid" value={`₹${fmt(totalCharges)}`} />
          <div className="border-t border-white/[0.06] pt-1.5">
            <Row
              label="Net P&L"
              value={`₹${signed(unrealized + pf.realized - totalCharges)}`}
              tone={unrealized + pf.realized - totalCharges}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}

function Row({ label, value, tone }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-mute">{label}</span>
      <span className={`num font-medium ${tone === undefined ? "text-slate-200" : toneClass(tone)}`}>{value}</span>
    </div>
  );
}
