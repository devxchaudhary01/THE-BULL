import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { Check, Pencil, X } from "lucide-react";
import { usePortfolio } from "../context/PortfolioContext";
import { fmt, ltpOf, signed, ticker, toneClass } from "../lib/market";

const STATUS_TONE = { COMPLETE: "text-up", CANCELLED: "text-mute", REJECTED: "text-down" };

/**
 * Positions · Open orders · Order history. Works for stocks, indices, crypto and options.
 * `filter` optionally limits rows (e.g. options only on the option-chain page).
 */
export default function PositionsPanel({ quotes, onSelect, filter, className = "max-h-[300px]" }) {
  const { pf, placeOrder, cancelOrder, modifyOrder } = usePortfolio();
  const navigate = useNavigate();
  const [tab, setTab] = useState("positions");
  const keep = (k) => (filter ? filter(k) : true);
  const positions = Object.entries(pf.holdings).filter(([k]) => keep(k));
  const pending = pf.pending.filter((o) => keep(o.symbol));
  const orders = pf.orders.filter((o) => keep(o.symbol));

  const open = (s) => (onSelect ? onSelect(s) : navigate(`/?s=${encodeURIComponent(s)}`));

  const exit = async (s, h) => {
    const r = await placeOrder({ symbol: s, side: "SELL", qty: h.qty, type: "MARKET" });
    r.error ? toast.error(r.error) : toast.success(`Exited ${ticker(s)} @ ₹${fmt(r.price)}`);
  };

  const totalPnl = positions.reduce((a, [s, h]) => {
    const l = ltpOf(s, h, quotes);
    return a + (l != null ? (l - h.avg) * h.qty : 0);
  }, 0);

  return (
    <div className={`panel flex min-h-[180px] flex-col overflow-hidden ${className}`}>
      <div className="flex items-center gap-5 border-b border-white/[0.06] px-4">
        {[
          ["positions", `Positions (${positions.length})`],
          ["open", `Open orders (${pending.length})`],
          ["history", `History (${orders.length})`],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 py-2.5 text-sm font-medium ${
              tab === id ? "border-brand text-white" : "border-transparent text-mute hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
        {tab === "positions" && positions.length > 0 && (
          <span className={`num ml-auto text-sm font-semibold ${toneClass(totalPnl)}`}>P&L {signed(totalPnl)}</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "positions" &&
          (positions.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <Th left>Instrument</Th>
                  <Th>Qty</Th>
                  <Th>Avg</Th>
                  <Th>LTP</Th>
                  <Th>SL / TGT</Th>
                  <Th>P&L</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="num">
                {positions.map(([s, h]) => {
                  const ltp = ltpOf(s, h, quotes);
                  const pnl = ltp != null ? (ltp - h.avg) * h.qty : null;
                  const expired = h.inst && Date.now() >= h.inst.expiry;
                  return (
                    <tr key={s} className="border-t border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-4 py-2">
                        <button onClick={() => open(s)} className="font-semibold text-white hover:text-brand">
                          {ticker(s)}
                        </button>
                        {h.inst && (
                          <span className="ml-2 rounded bg-white/5 px-1 text-[10px] text-mute">
                            {expired ? "EXPIRED" : `${h.qty / h.inst.lot} lot`}
                          </span>
                        )}
                      </td>
                      <Td>{h.qty}</Td>
                      <Td>{fmt(h.avg)}</Td>
                      <Td>{fmt(ltp)}</Td>
                      <Td>
                        <span className="text-down">{h.stoploss != null ? fmt(h.stoploss) : "—"}</span>
                        <span className="text-mute"> / </span>
                        <span className="text-up">{h.target != null ? fmt(h.target) : "—"}</span>
                      </Td>
                      <Td className={toneClass(pnl)}>
                        {signed(pnl)}
                        <span className="ml-1 text-[11px]">({pnl != null ? `${signed(((ltp - h.avg) / h.avg) * 100)}%` : "--"})</span>
                      </Td>
                      <Td>
                        <button
                          onClick={() => exit(s, h)}
                          className="rounded-md bg-white/[0.05] px-2 py-0.5 text-xs text-slate-300 hover:bg-down/20 hover:text-down"
                        >
                          Exit
                        </button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty text="No open positions." />
          ))}

        {tab === "open" &&
          (pending.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <Th left>Time</Th>
                  <Th left>Instrument</Th>
                  <Th>Type</Th>
                  <Th>Qty</Th>
                  <Th>Price / Trigger</Th>
                  <Th>LTP</Th>
                  <Th>SL / TGT</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="num">
                {pending.map((o) => (
                  <PendingRow key={o.id} o={o} ltp={quotes[o.symbol]?.price} onOpen={open} cancelOrder={cancelOrder} modifyOrder={modifyOrder} />
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text="No open orders. Use Limit or SL-M to place one." />
          ))}

        {tab === "history" &&
          (orders.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <Th left>Time</Th>
                  <Th left>Instrument</Th>
                  <Th>Side</Th>
                  <Th>Type</Th>
                  <Th>Qty</Th>
                  <Th>Price</Th>
                  <Th>Charges</Th>
                  <Th>Net P&L</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody className="num">
                {orders.map((o) => {
                  const done = (o.status || "COMPLETE") === "COMPLETE";
                  const net = done && o.side === "SELL" ? o.realized - (o.charges || 0) : null;
                  return (
                    <tr key={o.id} className="border-t border-white/[0.04]" title={o.note || ""}>
                      <td className="px-4 py-2 text-mute">
                        {new Date(o.time).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                      </td>
                      <td className="px-4 py-2 font-semibold text-white">{ticker(o.symbol)}</td>
                      <Td>
                        <span className={o.side === "BUY" ? "text-up" : "text-down"}>{o.side}</span>
                      </Td>
                      <Td className="text-mute">{o.type || "MARKET"}</Td>
                      <Td>{o.qty}</Td>
                      <Td>{fmt(o.price)}</Td>
                      <Td className="text-amber-300/90">{done ? fmt(o.charges || 0) : "—"}</Td>
                      <Td className={net == null ? "text-mute" : toneClass(net)}>{net == null ? "—" : signed(net)}</Td>
                      <Td className={STATUS_TONE[o.status || "COMPLETE"]}>
                        {o.status || "COMPLETE"}
                        {o.note && o.status !== "COMPLETE" && <div className="text-[10px] text-mute">{o.note}</div>}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty text="No orders yet." />
          ))}
      </div>
    </div>
  );
}

function PendingRow({ o, ltp, onOpen, cancelOrder, modifyOrder }) {
  const [edit, setEdit] = useState(false);
  const field = o.type === "LIMIT" ? "price" : "trigger";
  const [val, setVal] = useState(String(o[field] ?? ""));

  const save = async () => {
    const r = await modifyOrder(o.id, { [field]: Number(val) });
    if (r.error) return toast.error(r.error);
    toast.success("Order modified");
    setEdit(false);
  };
  const cancel = async () => {
    const r = await cancelOrder(o.id);
    r.error ? toast.error(r.error) : toast.info(`Cancelled ${o.type} ${o.side} ${ticker(o.symbol)}`);
  };

  return (
    <tr className="border-t border-white/[0.04]">
      <td className="px-4 py-2 text-mute">{new Date(o.time).toLocaleTimeString("en-IN", { timeStyle: "short" })}</td>
      <td className="px-4 py-2">
        <button onClick={() => onOpen(o.symbol)} className="font-semibold text-white hover:text-brand">
          {ticker(o.symbol)}
        </button>
      </td>
      <Td>
        <span className={o.side === "BUY" ? "text-up" : "text-down"}>{o.side}</span> <span className="text-mute">{o.type}</span>
      </Td>
      <Td>{o.qty}</Td>
      <Td>
        {edit ? (
          <span className="inline-flex items-center gap-1">
            <input
              autoFocus
              type="number"
              step="0.05"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && save()}
              className="num h-7 w-24 rounded border border-white/10 bg-ink-850 px-1.5 text-right text-white focus:outline-none"
            />
            <button onClick={save} className="text-up" title="Save"><Check size={14} /></button>
            <button onClick={() => setEdit(false)} className="text-mute" title="Cancel edit"><X size={14} /></button>
          </span>
        ) : (
          <button onClick={() => setEdit(true)} className="inline-flex items-center gap-1 hover:text-brand" title="Modify">
            {fmt(o[field])} <Pencil size={11} className="text-mute" />
          </button>
        )}
      </Td>
      <Td className="text-slate-300">{fmt(ltp)}</Td>
      <Td>
        <span className="text-down">{o.stoploss != null ? fmt(o.stoploss) : "—"}</span>
        <span className="text-mute"> / </span>
        <span className="text-up">{o.target != null ? fmt(o.target) : "—"}</span>
      </Td>
      <Td>
        <button onClick={cancel} className="rounded-md bg-white/[0.05] px-2 py-0.5 text-xs text-slate-300 hover:bg-down/20 hover:text-down">
          Cancel
        </button>
      </Td>
    </tr>
  );
}

const Th = ({ children, left }) => <th className={`px-4 py-2 font-medium ${left ? "text-left" : "text-right"}`}>{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-2 text-right ${className}`}>{children}</td>;
const Empty = ({ text }) => <div className="grid h-full min-h-[120px] place-items-center text-sm text-mute">{text}</div>;
