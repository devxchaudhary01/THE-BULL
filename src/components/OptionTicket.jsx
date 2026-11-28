import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { MousePointerClick, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePortfolio } from "../context/PortfolioContext";
import { calcCharges } from "../lib/charges";
import { fmt, ticker } from "../lib/market";
import { optionKey, optionPrice, smileIV } from "../lib/options";
import { ChargesBreakdown } from "./Charges";
import { LivePrice } from "./ui";

/** Order ticket for one option contract (long-only: BUY to open, SELL to close). */
export default function OptionTicket({ underlying: u, expiry, spot, baseIV, ticket, onSide, onClose, marketOpen }) {
  const { user } = useAuth();
  const { pf, placeOrder } = usePortfolio();
  const [lots, setLots] = useState("1");

  if (!ticket) {
    return (
      <aside className="panel flex flex-col items-center gap-3 p-6 text-center">
        <MousePointerClick className="text-brand" />
        <h2 className="text-sm font-semibold text-white">Trade options</h2>
        <p className="text-sm text-mute">
          Click any <b className="text-slate-300">CE / PE LTP</b> in the chain to open an order ticket. Lot size for {u.id}
          : <b className="text-slate-300">{u.lot}</b>.
        </p>
        <p className="text-xs text-mute">
          Charges per order: ₹20 brokerage, STT 0.15% on sell premium, exchange txn, SEBI fee, stamp duty and 18% GST.
        </p>
      </aside>
    );
  }

  const { strike, right, side } = ticket;
  const key = optionKey(u.id, expiry, strike, right);
  const held = pf.holdings[key];
  const iv = baseIV && spot ? smileIV(baseIV, spot, strike) : null;
  const inst = { type: "OPT", u: u.id, spotSymbol: u.symbol, expiry, strike, right, lot: u.lot, iv };
  const premium = iv ? optionPrice(inst, spot) : null;

  const nLots = Math.max(0, Math.floor(Number(lots) || 0));
  const qty = nLots * u.lot;
  const value = qty * (premium || 0);
  const charges = calcCharges({ key, side, value });
  const buy = side === "BUY";
  const heldLots = held ? held.qty / u.lot : 0;
  const breakeven = premium != null ? (right === "CE" ? strike + premium : strike - premium) : null;

  const submit = (e) => {
    e.preventDefault();
    const err = placeOrder({ symbol: key, side, qty, price: premium, inst });
    if (err) return toast.error(err);
    toast.success(`${buy ? "Bought" : "Sold"} ${nLots} lot ${ticker(key)} @ ₹${fmt(premium)} · charges ₹${fmt(charges.total)}`);
  };

  return (
    <form onSubmit={submit} className="panel p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-mute">Option order</div>
          <h2 className="text-base font-bold text-white">{ticker(key)}</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-mute hover:bg-white/5 hover:text-white">
          <X size={16} />
        </button>
      </div>

      <div className="mb-4 grid grid-cols-2 rounded-lg bg-ink-850 p-1">
        {["BUY", "SELL"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onSide(s)}
            disabled={s === "SELL" && !held}
            title={s === "SELL" && !held ? "Option writing not supported — buy first" : undefined}
            className={`rounded-md py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
              side === s ? (s === "BUY" ? "bg-up text-ink-950" : "bg-down text-white") : "text-mute hover:text-white"
            }`}
          >
            {s === "SELL" ? "SELL (exit)" : s}
          </button>
        ))}
      </div>

      <div className="flex items-baseline justify-between">
        <span className="text-sm text-mute">Premium</span>
        <span className="text-xl font-semibold text-white">
          ₹<LivePrice value={premium} />
        </span>
      </div>

      <label className="mt-3 block text-[11px] uppercase tracking-wider text-mute">
        Lots <span className="normal-case text-mute/80">(1 lot = {u.lot} qty)</span>
      </label>
      <div className="mt-1 flex items-center rounded-lg border border-white/[0.08] bg-ink-850 focus-within:border-brand/50">
        <button type="button" onClick={() => setLots(String(Math.max(1, nLots - 1)))} className="px-3 text-lg text-mute hover:text-white">
          −
        </button>
        <input
          type="number"
          min="1"
          step="1"
          value={lots}
          onChange={(e) => setLots(e.target.value)}
          className="num h-10 min-w-0 flex-1 bg-transparent text-center text-white focus:outline-none"
        />
        <button type="button" onClick={() => setLots(String(nLots + 1))} className="px-3 text-lg text-mute hover:text-white">
          +
        </button>
      </div>
      {!buy && heldLots > 0 && (
        <button type="button" onClick={() => setLots(String(heldLots))} className="mt-1 text-xs text-brand hover:underline">
          Exit all {heldLots} lot
        </button>
      )}

      <div className="mt-4 space-y-1.5 text-sm">
        <Row label="Quantity" value={qty} />
        <Row label="Premium value" value={`₹${fmt(value)}`} />
        <ChargesBreakdown charges={charges} defaultOpen />
        <div className="border-t border-white/[0.06] pt-1.5">
          <Row
            label={buy ? "Total payable" : "Net receivable"}
            value={`₹${fmt(buy ? value + charges.total : value - charges.total)}`}
            strong
          />
        </div>
        <Row label="Available cash" value={`₹${fmt(pf.cash)}`} />
        {buy && <Row label="Breakeven (at expiry)" value={fmt(breakeven)} />}
        {buy && <Row label="Max loss" value={`₹${fmt(value + charges.total)}`} />}
        {held && <Row label="You hold" value={`${heldLots} lot @ ₹${fmt(held.avg)}`} />}
      </div>

      {user ? (
        <button
          type="submit"
          disabled={!premium || !qty}
          className={`mt-4 h-11 w-full rounded-lg text-sm font-bold tracking-wide transition hover:brightness-110 disabled:opacity-40 ${
            buy ? "bg-up text-ink-950" : "bg-down text-white"
          }`}
        >
          {buy ? "BUY" : "SELL"} {nLots} lot
        </button>
      ) : (
        <Link
          to="/login"
          className="mt-4 flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-bold text-ink-950 hover:brightness-110"
        >
          Log in to trade
        </Link>
      )}
      <p className="mt-2 text-center text-[11px] text-mute">
        Paper trade at calculated premium{marketOpen ? "" : " · market closed"}. P&L follows live spot.
      </p>
    </form>
  );
}

function Row({ label, value, strong }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-mute">{label}</span>
      <span className={`num ${strong ? "font-semibold text-white" : "font-medium text-slate-200"}`}>{value}</span>
    </div>
  );
}
