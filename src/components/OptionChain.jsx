import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Info, Loader2 } from "lucide-react";
import { useCandles, useQuotes } from "../hooks/useMarket";
import { fmt, quoteSymbolsFor } from "../lib/market";
import { usePortfolio } from "../context/PortfolioContext";
import PositionsPanel from "./PositionsPanel";
import OptionTicket from "./OptionTicket";
import { UNDERLYINGS, buildChain, expiries, historicalVol, optionKey, strikeStep } from "../lib/options";
import { ChangePill, LivePrice, Stat } from "./ui";

const DAILY_3M = { interval: "1d", range: "3mo" };

export default function OptionChain() {
  const [params, setParams] = useSearchParams();
  const u = UNDERLYINGS.find((x) => x.id === params.get("u")) || UNDERLYINGS[0];
  const { pf } = usePortfolio();
  const isOpt = (k) => k.startsWith("OPT:");
  const optHoldings = Object.fromEntries(Object.entries(pf.holdings).filter(([k]) => isOpt(k)));
  const { quotes, updatedAt } = useQuotes([u.symbol, "^INDIAVIX", ...quoteSymbolsFor(optHoldings)], 5000);
  const [ticket, setTicket] = useState(null); // { strike, right, side }
  const { data: daily } = useCandles(u.symbol, DAILY_3M);

  const spotQ = quotes[u.symbol];
  const spot = spotQ?.price;
  const vix = quotes["^INDIAVIX"]?.price;

  const hv = useMemo(() => historicalVol((daily?.candles || []).map((c) => c.close)), [daily]);
  const baseIV = u.id === "NIFTY" && vix ? vix / 100 : hv || (vix ? (vix * 1.2) / 100 : null);
  const ivSource = u.id === "NIFTY" && vix ? "India VIX" : hv ? "30-day historical vol" : "India VIX × 1.2";

  const exps = useMemo(() => expiries(u), [u]);
  const [expIdx, setExpIdx] = useState(0);
  useEffect(() => {
    setExpIdx(0);
    setTicket(null);
  }, [u.id]);
  const expiry = exps[Math.min(expIdx, exps.length - 1)];

  const chain = useMemo(() => {
    if (!spot || !baseIV || !expiry) return null;
    return buildChain({ spot, baseIV, expiry, step: strikeStep(u, spot), width: 15 });
  }, [spot, baseIV, expiry, u]);

  // Scroll ATM into view when underlying/expiry changes.
  const atmRef = useRef(null);
  const scrolledFor = useRef(null);
  useEffect(() => {
    const k = `${u.id}|${expiry}`;
    if (chain && atmRef.current && scrolledFor.current !== k) {
      atmRef.current.scrollIntoView({ block: "center" });
      scrolledFor.current = k;
    }
  }, [chain, u.id, expiry]);

  const atmRow = chain?.rows.find((r) => r.strike === chain.atm);
  const straddle = atmRow ? atmRow.call.price + atmRow.put.price : null;
  const expMove = chain ? spot * baseIV * Math.sqrt(chain.T) : null;
  const dte = expiry ? (expiry - Date.now()) / 86400000 : null;

  return (
    <main className="mx-auto grid w-full max-w-[1800px] flex-1 grid-cols-1 gap-3 p-3 xl:h-[calc(100vh-56px)] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-h-0 flex-col gap-3">
      {/* Underlying picker */}
      <div className="flex gap-1.5 overflow-x-auto">
        {UNDERLYINGS.map((x) => (
          <button
            key={x.id}
            onClick={() => setParams({ u: x.id })}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              x.id === u.id ? "bg-brand text-ink-950" : "bg-ink-900 text-mute hover:text-white"
            }`}
          >
            {x.id}
          </button>
        ))}
      </div>

      <div className="panel flex flex-wrap items-end justify-between gap-4 p-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-mute">{u.id} spot</div>
          <div className="mt-1 flex items-center gap-3">
            <span className="text-3xl font-semibold text-white">
              <span className="text-xl text-mute">₹</span>
              <LivePrice value={spot} />
            </span>
            <ChangePill change={spotQ?.change} pct={spotQ?.changePercent} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-5">
          <Stat label="ATM strike" value={chain ? fmt(chain.atm, 0) : "--"} />
          <Stat label="Days to expiry" value={dte != null ? fmt(dte, 1) : "--"} />
          <Stat label={`IV (${ivSource})`} value={baseIV ? `${fmt(baseIV * 100)}%` : "--"} />
          <Stat label="ATM straddle" value={fmt(straddle)} />
          <Stat label="Expected move" value={expMove ? `± ${fmt(expMove)}` : "--"} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-ink-900 p-1">
          {exps.map((t, i) => (
            <button
              key={t}
              onClick={() => setExpIdx(i)}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                i === expIdx ? "bg-ink-600 text-white" : "text-mute hover:text-white"
              }`}
            >
              {new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" })}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-amber-300/90">
          <Info size={13} />
          Calculated prices (Black-Scholes, spot live) — not exchange quotes. Real LTP/OI needs a broker API.
        </div>
      </div>

      <div className="panel min-h-[360px] flex-1 overflow-auto">
        {!chain ? (
          <div className="grid h-full min-h-[300px] place-items-center text-mute">
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <table className="w-full min-w-[760px] text-sm num">
            <thead className="sticky top-0 z-10 bg-ink-900 text-[11px] uppercase tracking-wider text-mute">
              <tr className="border-b border-white/[0.06]">
                <th colSpan={4} className="py-2 text-center font-semibold text-up">Calls</th>
                <th className="py-2" />
                <th colSpan={4} className="py-2 text-center font-semibold text-down">Puts</th>
              </tr>
              <tr className="border-b border-white/[0.06]">
                {["Theta", "Delta", "IV", "LTP"].map((h) => (
                  <th key={`c${h}`} className="px-3 py-2 text-right font-medium">{h}</th>
                ))}
                <th className="bg-ink-850 px-3 py-2 text-center font-semibold text-slate-300">Strike</th>
                {["LTP", "IV", "Delta", "Theta"].map((h) => (
                  <th key={`p${h}`} className="px-3 py-2 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chain.rows.map((r, i) => {
                const callITM = r.strike < spot;
                const putITM = r.strike > spot;
                const isAtm = r.strike === chain.atm;
                const next = chain.rows[i + 1];
                const spotBelow = next && r.strike <= spot && next.strike > spot;
                return [
                  <tr
                    key={r.strike}
                    ref={isAtm ? atmRef : null}
                    className={`border-b border-white/[0.03] hover:bg-white/[0.03] ${isAtm ? "bg-brand/[0.06]" : ""}`}
                  >
                    <Cell itm={callITM} className="text-mute">{fmt(r.call.theta)}</Cell>
                    <Cell itm={callITM} className="text-slate-300">{fmt(r.call.delta)}</Cell>
                    <Cell itm={callITM} className="text-mute">{fmt(r.iv * 100, 1)}</Cell>
                    <TradeCell
                      itm={callITM}
                      price={r.call.price}
                      held={pf.holdings[optionKey(u.id, expiry, r.strike, "CE")]}
                      active={ticket?.strike === r.strike && ticket?.right === "CE"}
                      onTrade={(side) => setTicket({ strike: r.strike, right: "CE", side })}
                    />
                    <td className={`bg-ink-850 px-3 py-1.5 text-center font-semibold ${isAtm ? "text-brand" : "text-slate-200"}`}>
                      {fmt(r.strike, r.strike % 1 ? 1 : 0)}
                    </td>
                    <TradeCell
                      left
                      itm={putITM}
                      price={r.put.price}
                      held={pf.holdings[optionKey(u.id, expiry, r.strike, "PE")]}
                      active={ticket?.strike === r.strike && ticket?.right === "PE"}
                      onTrade={(side) => setTicket({ strike: r.strike, right: "PE", side })}
                    />
                    <Cell itm={putITM} left className="text-mute">{fmt(r.iv * 100, 1)}</Cell>
                    <Cell itm={putITM} left className="text-slate-300">{fmt(r.put.delta)}</Cell>
                    <Cell itm={putITM} left className="text-mute">{fmt(r.put.theta)}</Cell>
                  </tr>,
                  spotBelow && (
                    <tr key={`spot-${r.strike}`}>
                      <td colSpan={9} className="relative h-0 p-0">
                        <div className="absolute inset-x-0 -top-px border-t border-brand/70" />
                        <span className="absolute left-1/2 -top-2.5 -translate-x-1/2 rounded bg-brand px-2 text-[10px] font-bold text-ink-950">
                          SPOT {fmt(spot)}
                        </span>
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        )}
      </div>
      {updatedAt && (
        <div className="text-right text-[11px] text-mute">
          Spot updated {updatedAt.toLocaleTimeString("en-IN")} · click an LTP to trade · ITM side shaded · r = 6.5% · exchange holidays not adjusted
        </div>
      )}
      <PositionsPanel quotes={quotes} filter={isOpt} className="max-h-[260px]" />
      </div>

      <div className="xl:min-h-0 xl:overflow-y-auto">
        <OptionTicket
          key={ticket ? `${u.id}|${expiry}|${ticket.strike}|${ticket.right}` : "none"}
          underlying={u}
          expiry={expiry}
          spot={spot}
          baseIV={baseIV}
          ticket={ticket}
          onSide={(side) => setTicket((t) => (t ? { ...t, side } : t))}
          onClose={() => setTicket(null)}
          marketOpen={spotQ?.marketOpen}
        />
      </div>
    </main>
  );
}

function Cell({ children, itm, left, className = "" }) {
  return (
    <td className={`px-3 py-1.5 ${left ? "text-left" : "text-right"} ${itm ? "bg-brand/[0.04]" : ""} ${className}`}>
      {children}
    </td>
  );
}

function TradeCell({ price, itm, left, held, active, onTrade }) {
  return (
    <td className={`group px-2 py-1 ${left ? "text-left" : "text-right"} ${itm ? "bg-brand/[0.04]" : ""}`}>
      <div className={`flex items-center gap-1 ${left ? "" : "flex-row-reverse"}`}>
        <button
          onClick={() => onTrade("BUY")}
          title="Buy"
          className={`rounded-md px-1.5 py-0.5 font-semibold text-white transition-colors ${
            active ? "bg-brand/20 ring-1 ring-brand/60" : "hover:bg-white/[0.07]"
          }`}
        >
          {fmt(price)}
        </button>
        <span className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button onClick={() => onTrade("BUY")} className="rounded bg-up px-1.5 text-[10px] font-bold text-ink-950">
            B
          </button>
          {held && (
            <button onClick={() => onTrade("SELL")} className="rounded bg-down px-1.5 text-[10px] font-bold text-white">
              S
            </button>
          )}
        </span>
        {held && <span className="rounded bg-brand/15 px-1 text-[10px] font-semibold text-brand">{held.qty / held.inst.lot}L</span>}
      </div>
    </td>
  );
}
