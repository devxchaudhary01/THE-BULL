import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { usePortfolio } from "../context/PortfolioContext";
import { fmt, ltpOf, signed, ticker, toneClass } from "../lib/market";
import { parseOptionKey } from "../lib/options";

/**
 * Open positions + order history. Works for stocks, indices, crypto and options.
 * `filter` optionally limits rows (e.g. options only on the option-chain page).
 */
export default function PositionsPanel({ quotes, onSelect, filter, className = "max-h-[300px]" }) {
  const { pf, placeOrder } = usePortfolio();
  const navigate = useNavigate();
  const [tab, setTab] = useState("positions");
  const keep = (k) => (filter ? filter(k) : true);
  const positions = Object.entries(pf.holdings).filter(([k]) => keep(k));
  const orders = pf.orders.filter((o) => keep(o.symbol));

  const open = (s) => {
    if (s.startsWith("OPT:")) navigate(`/options?u=${parseOptionKey(s).u}`);
    else onSelect?.(s);
  };

  const exit = (s, h) => {
    const err = placeOrder({ symbol: s, side: "SELL", qty: h.qty, price: ltpOf(s, h, quotes) });
    err ? toast.error(err) : toast.success(`Exited ${ticker(s)}`);
  };

  return (
    <div className={`panel flex min-h-[180px] flex-col overflow-hidden ${className}`}>
      <div className="flex gap-5 border-b border-white/[0.06] px-4">
        {[
          ["positions", `Positions (${positions.length})`],
          ["orders", `Orders (${orders.length})`],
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
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "positions" ? (
          positions.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
                <tr>
                  <Th left>Instrument</Th>
                  <Th>Qty</Th>
                  <Th>Avg</Th>
                  <Th>LTP</Th>
                  <Th>Value</Th>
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
                      <Td>{fmt(ltp != null ? ltp * h.qty : null)}</Td>
                      <Td className={toneClass(pnl)}>
                        {signed(pnl)}
                        <span className="ml-1 text-[11px]">
                          ({pnl != null ? `${signed(((ltp - h.avg) / h.avg) * 100)}%` : "--"})
                        </span>
                      </Td>
                      <Td>
                        <button
                          onClick={() => exit(s, h)}
                          className="rounded-md bg-white/[0.05] px-2 py-0.5 text-xs text-slate-300 hover:bg-down/20 hover:text-down"
                        >
                          {expired ? "Settle" : "Exit"}
                        </button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty text="No open positions." />
          )
        ) : orders.length ? (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <Th left>Time</Th>
                <Th left>Instrument</Th>
                <Th>Side</Th>
                <Th>Qty</Th>
                <Th>Price</Th>
                <Th>Charges</Th>
                <Th>Net P&L</Th>
              </tr>
            </thead>
            <tbody className="num">
              {orders.map((o) => {
                const net = o.side === "SELL" ? o.realized - (o.charges || 0) : null;
                return (
                  <tr key={o.id} className="border-t border-white/[0.04]">
                    <td className="px-4 py-2 text-mute">
                      {new Date(o.time).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                    </td>
                    <td className="px-4 py-2 font-semibold text-white">{ticker(o.symbol)}</td>
                    <Td>
                      <span className={o.side === "BUY" ? "text-up" : "text-down"}>{o.side}</span>
                    </Td>
                    <Td>{o.qty}</Td>
                    <Td>{fmt(o.price)}</Td>
                    <Td className="text-amber-300/90">{fmt(o.charges || 0)}</Td>
                    <Td className={net == null ? "text-mute" : toneClass(net)}>{net == null ? "—" : signed(net)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty text="No orders yet." />
        )}
      </div>
    </div>
  );
}

const Th = ({ children, left }) => (
  <th className={`px-4 py-2 font-medium ${left ? "text-left" : "text-right"}`}>{children}</th>
);
const Td = ({ children, className = "" }) => <td className={`px-4 py-2 text-right ${className}`}>{children}</td>;
const Empty = ({ text }) => <div className="grid h-full min-h-[120px] place-items-center text-sm text-mute">{text}</div>;
