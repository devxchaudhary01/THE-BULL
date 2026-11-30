import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { Crosshair, ShieldAlert, Target } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePortfolio } from "../context/PortfolioContext";
import { calcCharges } from "../lib/charges";
import { currencySymbol, fmt, isCrypto, isOption, ticker } from "../lib/market";
import { ChargesBreakdown } from "./Charges";
import { LivePrice } from "./ui";

const TYPES = [
  ["MARKET", "Market"],
  ["LIMIT", "Limit"],
  ["SL-M", "SL-M"],
];

const pct = (a, b) => (a && b ? ((a - b) / b) * 100 : null);

/**
 * Real-broker style order form. `prefill` = { side, type, price, nonce } (e.g. from a chart right-click).
 * Options are traded in lots; quantity sent to the server = lots × lot size.
 */
export default function OrderPanel({ symbol, quote, prefill, title }) {
  const { user } = useAuth();
  const { pf, placeOrder, setExits } = usePortfolio();
  const opt = isOption(symbol);
  const lot = opt ? quote?.lot || 1 : 1;
  const ltp = quote?.price;
  const cs = currencySymbol(quote?.currency || "INR");
  const held = pf.holdings[symbol];

  const [side, setSide] = useState("BUY");
  const [type, setType] = useState("MARKET");
  const [qty, setQty] = useState("1"); // lots for options, shares otherwise
  const [price, setPrice] = useState("");
  const [trigger, setTrigger] = useState("");
  const [bracket, setBracket] = useState(false);
  const [target, setTarget] = useState("");
  const [stoploss, setStoploss] = useState("");
  const [busy, setBusy] = useState(false);

  // Reset when the instrument changes.
  useEffect(() => {
    setType("MARKET");
    setQty("1");
    setPrice("");
    setTrigger("");
    setTarget("");
    setStoploss("");
    setBracket(false);
  }, [symbol]);

  // Apply chart right-click / chain click prefill.
  useEffect(() => {
    if (!prefill) return;
    if (prefill.side) setSide(prefill.side);
    if (prefill.type) setType(prefill.type);
    if (prefill.price != null) {
      const p = String(Math.round(prefill.price * 100) / 100);
      if (prefill.type === "SL-M") setTrigger(p);
      else setPrice(p);
    }
  }, [prefill]);

  const buy = side === "BUY";
  const units = Math.max(0, isCrypto(symbol) ? Number(qty) || 0 : Math.floor(Number(qty) || 0));
  const shares = opt ? units * lot : units;
  const estPrice = type === "LIMIT" ? Number(price) || 0 : type === "SL-M" ? Number(trigger) || 0 : ltp || 0;
  const value = shares * estPrice;
  const charges = calcCharges({ key: symbol, side, value });
  const total = buy ? value + charges.total : value - charges.total;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await placeOrder({
      symbol,
      side,
      qty: shares,
      type,
      price: type === "LIMIT" ? Number(price) : undefined,
      trigger: type === "SL-M" ? Number(trigger) : undefined,
      target: buy && bracket && target ? Number(target) : undefined,
      stoploss: buy && bracket && stoploss ? Number(stoploss) : undefined,
    });
    setBusy(false);
    if (r.error) return toast.error(r.error);
    const what = `${side} ${opt ? `${units} lot` : shares} ${ticker(symbol)}`;
    if (r.status === "OPEN") toast.info(`Order placed: ${what} ${type} @ ${cs}${fmt(type === "LIMIT" ? price : trigger)} — waiting to execute`);
    else toast.success(`Executed: ${what} @ ${cs}${fmt(r.price)}`);
  };

  return (
    <form onSubmit={submit} className="panel p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-mute">{title || "Place order"}</div>
          <div className="truncate text-sm font-bold text-white">{ticker(symbol)}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold text-white">
            {cs}
            <LivePrice value={ltp} />
          </div>
          {opt && <div className="text-[11px] text-mute">Lot size {lot}</div>}
        </div>
      </div>

      {/* BUY / SELL */}
      <div className="mb-3 grid grid-cols-2 rounded-lg bg-ink-850 p-1">
        {["BUY", "SELL"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSide(s)}
            className={`rounded-md py-1.5 text-sm font-bold transition-colors ${
              side === s ? (s === "BUY" ? "bg-up text-ink-950" : "bg-down text-white") : "text-mute hover:text-white"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Order type */}
      <div className="mb-3 flex gap-1">
        {TYPES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setType(id)}
            className={`flex-1 rounded-md border py-1 text-xs font-semibold transition-colors ${
              type === id ? "border-brand/60 bg-brand/10 text-brand" : "border-white/[0.08] text-mute hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label={opt ? `Lots (×${lot})` : "Qty"}>
          <input
            type="number"
            min="0"
            step={isCrypto(symbol) ? "0.0001" : "1"}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="num h-9 w-full bg-transparent px-2.5 text-sm text-white focus:outline-none"
          />
        </Field>
        {type === "MARKET" ? (
          <Field label="Price">
            <div className="num flex h-9 items-center px-2.5 text-sm text-mute">At market</div>
          </Field>
        ) : type === "LIMIT" ? (
          <Field label="Limit price">
            <PriceInput value={price} onChange={setPrice} placeholder={fmt(ltp)} />
          </Field>
        ) : (
          <Field label="Trigger price">
            <PriceInput value={trigger} onChange={setTrigger} placeholder={fmt(ltp)} />
          </Field>
        )}
      </div>
      {type === "SL-M" && (
        <p className="mt-1.5 text-[11px] text-mute">
          Executes at market when LTP {buy ? "rises to" : "falls to"} the trigger.
        </p>
      )}

      {/* Target / Stop-loss (bracket) */}
      {buy && (
        <div className="mt-3 rounded-lg border border-white/[0.06] p-2.5">
          <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-slate-200">
            <span className="flex items-center gap-1.5">
              <Crosshair size={13} className="text-brand" /> Add Target & Stop-loss
            </span>
            <input type="checkbox" checked={bracket} onChange={(e) => setBracket(e.target.checked)} className="accent-[#f5b301]" />
          </label>
          {bracket && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label={<span className="flex items-center gap-1 text-up"><Target size={11} /> Target</span>}>
                <PriceInput value={target} onChange={setTarget} placeholder={estPrice ? fmt(estPrice * 1.02) : ""} />
              </Field>
              <Field label={<span className="flex items-center gap-1 text-down"><ShieldAlert size={11} /> Stop-loss</span>}>
                <PriceInput value={stoploss} onChange={setStoploss} placeholder={estPrice ? fmt(estPrice * 0.99) : ""} />
              </Field>
              <RiskLine label="Reward" val={target ? (Number(target) - estPrice) * shares : null} pctv={pct(Number(target), estPrice)} />
              <RiskLine label="Risk" val={stoploss ? (Number(stoploss) - estPrice) * shares : null} pctv={pct(Number(stoploss), estPrice)} />
            </div>
          )}
        </div>
      )}

      <div className="mt-3 space-y-1.5 text-sm">
        <Row label={opt ? `Qty (${units} × ${lot})` : "Order value"} value={opt ? `${shares} · ${cs}${fmt(value)}` : `${cs}${fmt(value)}`} />
        <ChargesBreakdown charges={charges} />
        <Row label={buy ? "Total payable" : "Net receivable"} value={`${cs}${fmt(total)}`} strong />
        <Row label="Available cash" value={`₹${fmt(pf.cash)}`} />
      </div>

      {user ? (
        <button
          type="submit"
          disabled={busy || !units || (type === "MARKET" && !ltp)}
          className={`mt-3 h-11 w-full rounded-lg text-sm font-bold tracking-wide transition hover:brightness-110 disabled:opacity-40 ${
            buy ? "bg-up text-ink-950" : "bg-down text-white"
          }`}
        >
          {busy ? "Placing…" : `${side} ${type === "MARKET" ? "" : type + " "}${opt ? `${units} lot` : units}`}
        </button>
      ) : (
        <Link to="/login" className="mt-3 flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-bold text-ink-950 hover:brightness-110">
          Log in to trade
        </Link>
      )}

      {held && <PositionExits symbol={symbol} held={held} ltp={ltp} setExits={setExits} cs={cs} />}

      <p className="mt-2 text-center text-[11px] text-mute">
        Virtual money · not investment advice{quote && !quote.marketOpen ? " · market closed" : ""}
      </p>
    </form>
  );
}

/** Edit Target / Stop-loss on an open position. */
function PositionExits({ symbol, held, ltp, setExits, cs }) {
  const [t, setT] = useState(held.target ?? "");
  const [s, setS] = useState(held.stoploss ?? "");
  useEffect(() => {
    setT(held.target ?? "");
    setS(held.stoploss ?? "");
  }, [held.target, held.stoploss]);
  const pnl = ltp != null ? (ltp - held.avg) * held.qty : null;

  const save = async () => {
    const r = await setExits(symbol, { target: t === "" ? null : Number(t), stoploss: s === "" ? null : Number(s) });
    r.error ? toast.error(r.error) : toast.success("Position exits updated");
  };

  return (
    <div className="mt-3 rounded-lg bg-ink-850 p-2.5 text-xs">
      <div className="mb-2 flex justify-between">
        <span className="text-mute">
          Position <b className="text-slate-200">{held.qty}</b> @ {cs}
          {fmt(held.avg)}
        </span>
        <span className={pnl == null ? "text-mute" : pnl >= 0 ? "text-up" : "text-down"}>
          {pnl == null ? "--" : `${pnl >= 0 ? "+" : ""}${fmt(pnl)}`}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5">
        <Field label={<span className="text-up">Target</span>}>
          <PriceInput value={t} onChange={setT} placeholder="—" />
        </Field>
        <Field label={<span className="text-down">Stop-loss</span>}>
          <PriceInput value={s} onChange={setS} placeholder="—" />
        </Field>
        <button type="button" onClick={save} className="h-9 rounded-md bg-white/[0.07] px-2.5 font-semibold text-slate-200 hover:bg-white/[0.12]">
          Save
        </button>
      </div>
      <p className="mt-1.5 text-mute">Tip: drag the TGT / SL lines on the chart.</p>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-mute">{label}</span>
      <div className="rounded-md border border-white/[0.08] bg-ink-850 focus-within:border-brand/50">{children}</div>
    </label>
  );
}

function PriceInput({ value, onChange, placeholder }) {
  return (
    <input
      type="number"
      step="0.05"
      min="0"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="num h-9 w-full bg-transparent px-2.5 text-sm text-white placeholder:text-mute/50 focus:outline-none"
    />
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

function RiskLine({ label, val, pctv }) {
  return (
    <div className="text-[11px] text-mute">
      {label}:{" "}
      <span className={`num ${val == null ? "" : val >= 0 ? "text-up" : "text-down"}`}>
        {val == null ? "—" : `${val >= 0 ? "+" : ""}${fmt(val)} (${fmt(pctv, 1)}%)`}
      </span>
    </div>
  );
}
