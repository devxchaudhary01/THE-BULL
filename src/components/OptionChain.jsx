import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CandlestickChart, ChevronDown, Info, Loader2, Search } from "lucide-react";
import { useQuotes } from "../hooks/useMarket";
import { api, fmt, fmtCompact, quoteSymbolsFor, signed, ticker, toneClass } from "../lib/market";
import { usePortfolio } from "../context/PortfolioContext";
import PositionsPanel from "./PositionsPanel";
import OrderPanel from "./OrderPanel";
import { LivePrice, Stat } from "./ui";

const fmtExp = (ms) =>
  new Date(ms).toLocaleDateString("en-IN", { day: "2-digit", month: "short", weekday: "short", timeZone: "Asia/Kolkata" });

/** Poll the server-built chain (real expiries/strikes/lots; live data via Angel One when configured). */
function useChain(u, expiry) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ data: s.data?.underlying?.id === u ? s.data : null, error: null }));
    const load = () =>
      api(`/options/chain?u=${encodeURIComponent(u)}&expiry=${expiry || 0}&width=20`)
        .then((d) => alive && setState({ data: d, error: null }))
        .catch((e) => alive && setState((s) => ({ ...s, error: e.message })));
    load();
    const id = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [u, expiry]);
  return state;
}

export default function OptionChain() {
  const [params, setParams] = useSearchParams();
  const uid = (params.get("u") || "NIFTY").toUpperCase();
  const [expiry, setExpiry] = useState(0);
  const [view, setView] = useState("oi"); // oi | greeks
  const [ticket, setTicket] = useState(null); // { key, side, nonce }
  const [unders, setUnders] = useState([]);
  const { data: chain, error } = useChain(uid, expiry);
  const { pf } = usePortfolio();

  useEffect(() => {
    api("/options/underlyings").then((r) => setUnders(r.underlyings)).catch(() => {});
  }, []);
  useEffect(() => {
    setExpiry(0);
    setTicket(null);
  }, [uid]);

  const isOpt = (k) => k.startsWith("OPT:");
  const optHoldings = Object.fromEntries(Object.entries(pf.holdings).filter(([k]) => isOpt(k)));
  const { quotes } = useQuotes(quoteSymbolsFor(optHoldings, pf.pending.filter((o) => isOpt(o.symbol))), 4000);

  const maxOI = useMemo(() => {
    let m = 0;
    chain?.rows.forEach((r) => (m = Math.max(m, r.ce?.oi || 0, r.pe?.oi || 0)));
    return m;
  }, [chain]);

  // Scroll ATM into view on first load of each underlying / expiry.
  const atmRef = useRef(null);
  const scrolledFor = useRef(null);
  useEffect(() => {
    const k = `${chain?.underlying.id}|${chain?.expiry}`;
    if (chain && atmRef.current && scrolledFor.current !== k) {
      atmRef.current.scrollIntoView({ block: "center" });
      scrolledFor.current = k;
    }
  }, [chain]);

  // Live quote for the ticket, from the chain row (refreshes every 3 s).
  const ticketLeg = useMemo(() => {
    if (!ticket || !chain) return null;
    for (const r of chain.rows) for (const leg of [r.ce, r.pe]) if (leg?.key === ticket.key) return leg;
    return null;
  }, [ticket, chain]);
  const ticketQuote = ticket && chain
    ? { price: ticketLeg?.ltp ?? quotes[ticket.key]?.price, lot: chain.underlying.lot, currency: "INR", marketOpen: chain.marketOpen }
    : null;
  const prefill = useMemo(() => (ticket ? { side: ticket.side, type: "MARKET", nonce: ticket.nonce } : null), [ticket]);

  const dte = chain ? (chain.expiry - Date.now()) / 86400000 : null;
  const spotChg = chain?.prevClose ? chain.spot - chain.prevClose : null;
  const live = chain?.source === "angel";

  return (
    <main className="mx-auto grid w-full max-w-[1800px] flex-1 grid-cols-1 gap-3 p-3 xl:h-[calc(100vh-56px)] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-h-0 flex-col gap-3">
        {/* Underlying picker */}
        <UnderlyingPicker unders={unders} uid={uid} onPick={(id) => setParams({ u: id })} />

        {/* Summary */}
        <div className="panel flex flex-wrap items-end justify-between gap-4 p-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-mute">{chain?.underlying.label || uid}</span>
              {chain && (
                <span className={`rounded px-1.5 py-px text-[10px] font-bold ${live ? "bg-up/15 text-up" : "bg-amber-400/15 text-amber-300"}`}>
                  {live ? "LIVE · ANGEL ONE" : "CALCULATED"}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-3">
              <span className="text-3xl font-semibold text-white">
                <span className="text-xl text-mute">₹</span>
                <LivePrice value={chain?.spot} />
              </span>
              {spotChg != null && (
                <span className={`num text-sm font-medium ${toneClass(spotChg)}`}>
                  {signed(spotChg)} ({signed((spotChg / chain.prevClose) * 100)}%)
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-x-7 gap-y-2 sm:grid-cols-7">
            <Stat label="Lot size" value={chain?.underlying.lot ?? "--"} />
            <Stat label="Days left" value={dte != null ? fmt(dte, 1) : "--"} />
            <Stat label="ATM" value={chain ? fmt(chain.atm, 0) : "--"} />
            <Stat label="ATM IV" value={chain?.atmIV ? `${fmt(chain.atmIV * 100)}%` : "--"} />
            <Stat label="Straddle" value={fmt(chain?.straddle)} />
            <Stat label="PCR" value={chain?.pcr != null ? fmt(chain.pcr) : "—"} />
            <Stat label="Max pain" value={chain?.maxPain != null ? fmt(chain.maxPain, 0) : "—"} />
          </div>
        </div>

        {/* Expiries + view */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-ink-900 p-1">
            {(chain?.expiries || []).slice(0, 12).map((t) => (
              <button
                key={t}
                onClick={() => setExpiry(t)}
                className={`shrink-0 rounded-md px-3 py-1 text-xs font-semibold ${
                  t === chain.expiry ? "bg-brand text-ink-950" : "text-mute hover:text-white"
                }`}
              >
                {fmtExp(t)}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-lg bg-ink-900 p-1">
            {[
              ["oi", "LTP & OI"],
              ["greeks", "Greeks"],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${view === id ? "bg-ink-600 text-white" : "text-mute hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {!live && chain && (
          <div className="flex items-center gap-1.5 text-[11px] text-amber-300/90">
            <Info size={13} />
            Expiries, strikes & lot sizes are real (exchange master). Premiums are calculated until Angel One SmartAPI
            credentials are set in backend/.env — then LTP, OI, volume & Greeks are live.
          </div>
        )}

        {/* Chain table */}
        <div className="panel min-h-[360px] flex-1 overflow-auto">
          {!chain ? (
            <div className="grid h-full min-h-[300px] place-items-center text-mute">
              {error ? <span className="text-down">{error}</span> : <Loader2 className="animate-spin" />}
            </div>
          ) : (
            <ChainTable chain={chain} view={view} maxOI={maxOI} atmRef={atmRef} holdings={pf.holdings} ticket={ticket} onTrade={setTicket} />
          )}
        </div>

        <PositionsPanel quotes={quotes} filter={isOpt} className="max-h-[240px]" />
      </div>

      <div className="flex flex-col gap-3 xl:min-h-0 xl:overflow-y-auto">
        {ticket ? (
          <>
            <OrderPanel symbol={ticket.key} quote={ticketQuote} prefill={prefill} title="Option order" />
            <Link
              to={`/?s=${encodeURIComponent(ticket.key)}`}
              className="panel flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-slate-200 hover:text-brand"
            >
              <CandlestickChart size={15} /> Open {ticker(ticket.key)} chart
            </Link>
          </>
        ) : (
          <div className="panel p-6 text-center text-sm text-mute">
            <div className="mb-2 text-base font-semibold text-white">Trade options</div>
            Hover a strike and click <b className="text-up">B</b> / <b className="text-down">S</b>, or click any LTP. Use{" "}
            <CandlestickChart size={13} className="inline text-brand" /> to open that option's chart.
            <div className="mt-3 text-xs">
              Market, Limit & SL-M orders with Target / Stop-loss. Charges: ₹20 brokerage, STT 0.15% on sell, exchange txn,
              SEBI, stamp duty, 18% GST.
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function UnderlyingPicker({ unders, uid, onPick }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const indices = unders.filter((u) => u.kind === "INDEX");
  const stocks = unders.filter((u) => u.kind === "STOCK" && u.id.includes(q.toUpperCase()));
  const isStock = unders.find((u) => u.id === uid)?.kind === "STOCK";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(indices.length ? indices : [{ id: "NIFTY" }, { id: "BANKNIFTY" }, { id: "SENSEX" }]).map((x) => (
        <button
          key={x.id}
          onClick={() => onPick(x.id)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            x.id === uid ? "bg-brand text-ink-950" : "bg-ink-900 text-mute hover:text-white"
          }`}
        >
          {x.id}
        </button>
      ))}
      <div ref={ref} className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
            isStock ? "bg-brand text-ink-950" : "bg-ink-900 text-mute hover:text-white"
          }`}
        >
          {isStock ? uid : `Stocks (${unders.filter((u) => u.kind === "STOCK").length})`} <ChevronDown size={13} />
        </button>
        {open && (
          <div className="absolute left-0 top-9 z-30 w-64 rounded-xl border border-white/10 bg-ink-800 p-2 shadow-2xl shadow-black/50">
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-ink-850 px-2.5">
              <Search size={13} className="text-mute" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search F&O stock"
                className="h-8 flex-1 bg-transparent text-sm text-white focus:outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto">
              {stocks.slice(0, 200).map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    onPick(u.id);
                    setOpen(false);
                  }}
                  className="flex w-full justify-between rounded-md px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-white/5"
                >
                  {u.id} <span className="text-xs text-mute">lot {u.lot}</span>
                </button>
              ))}
              {!stocks.length && <div className="p-3 text-center text-xs text-mute">No match</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ChainTable({ chain, view, maxOI, atmRef, holdings, ticket, onTrade }) {
  const cols =
    view === "oi"
      ? [
          ["oi", "OI"],
          ["vol", "Volume"],
          ["iv", "IV"],
          ["chgPct", "Chg %"],
        ]
      : [
          ["vega", "Vega"],
          ["gamma", "Gamma"],
          ["theta", "Theta"],
          ["delta", "Delta"],
        ];
  const cell = (leg, k) => {
    if (!leg) return "—";
    const v = leg[k];
    if (v == null) return "—";
    if (k === "oi" || k === "vol") return fmtCompact(v);
    if (k === "iv") return fmt(v * 100, 1);
    if (k === "chgPct") return <span className={toneClass(v)}>{signed(v)}%</span>;
    if (k === "gamma") return v.toFixed(4);
    return fmt(v);
  };

  return (
    <table className="w-full min-w-[860px] text-[13px] num">
      <thead className="sticky top-0 z-10 bg-ink-900 text-[10px] uppercase tracking-wider text-mute">
        <tr className="border-b border-white/[0.06]">
          <th colSpan={cols.length + 1} className="py-1.5 text-center text-xs font-bold text-up">CALLS</th>
          <th className="bg-ink-850" />
          <th colSpan={cols.length + 1} className="py-1.5 text-center text-xs font-bold text-down">PUTS</th>
        </tr>
        <tr className="border-b border-white/[0.06]">
          {cols.map(([k, l]) => (
            <th key={`c${k}`} className="px-2 py-2 text-right font-medium">{l}</th>
          ))}
          <th className="px-2 py-2 text-right font-semibold text-slate-300">LTP</th>
          <th className="bg-ink-850 px-3 py-2 text-center font-semibold text-slate-300">Strike</th>
          <th className="px-2 py-2 text-left font-semibold text-slate-300">LTP</th>
          {[...cols].reverse().map(([k, l]) => (
            <th key={`p${k}`} className="px-2 py-2 text-left font-medium">{l}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {chain.rows.map((r, i) => {
          const callITM = r.strike < chain.spot;
          const putITM = r.strike > chain.spot;
          const isAtm = r.strike === chain.atm;
          const next = chain.rows[i + 1];
          const spotHere = next && r.strike <= chain.spot && next.strike > chain.spot;
          return [
            <tr key={r.strike} ref={isAtm ? atmRef : null} className={`group border-b border-white/[0.03] hover:bg-white/[0.035] ${isAtm ? "bg-brand/[0.05]" : ""}`}>
              {cols.map(([k], ci) => (
                <td key={k} className={`relative px-2 py-1.5 text-right ${callITM ? "bg-amber-300/[0.045]" : ""}`}>
                  {ci === 0 && view === "oi" && maxOI > 0 && r.ce?.oi ? (
                    <span className="absolute inset-y-1 right-0 rounded-l bg-up/15" style={{ width: `${(r.ce.oi / maxOI) * 100}%` }} />
                  ) : null}
                  <span className="relative text-slate-300">{cell(r.ce, k)}</span>
                </td>
              ))}
              <LegCell leg={r.ce} itm={callITM} side="right" held={r.ce && holdings[r.ce.key]} active={ticket?.key === r.ce?.key} onTrade={onTrade} />
              <td className={`bg-ink-850 px-3 py-1.5 text-center font-semibold ${isAtm ? "text-brand" : "text-slate-200"}`}>
                {fmt(r.strike, r.strike % 1 ? 1 : 0)}
              </td>
              <LegCell leg={r.pe} itm={putITM} side="left" held={r.pe && holdings[r.pe.key]} active={ticket?.key === r.pe?.key} onTrade={onTrade} />
              {[...cols].reverse().map(([k], ci) => (
                <td key={k} className={`relative px-2 py-1.5 text-left ${putITM ? "bg-amber-300/[0.045]" : ""}`}>
                  {ci === cols.length - 1 && view === "oi" && maxOI > 0 && r.pe?.oi ? (
                    <span className="absolute inset-y-1 left-0 rounded-r bg-down/15" style={{ width: `${(r.pe.oi / maxOI) * 100}%` }} />
                  ) : null}
                  <span className="relative text-slate-300">{cell(r.pe, k)}</span>
                </td>
              ))}
            </tr>,
            spotHere && (
              <tr key={`spot-${r.strike}`}>
                <td colSpan={cols.length * 2 + 3} className="relative h-0 p-0">
                  <div className="absolute inset-x-0 -top-px border-t border-brand/70" />
                  <span className="absolute left-1/2 -top-2.5 -translate-x-1/2 rounded bg-brand px-2 text-[10px] font-bold text-ink-950">
                    SPOT {fmt(chain.spot)}
                  </span>
                </td>
              </tr>
            ),
          ];
        })}
      </tbody>
    </table>
  );
}

function LegCell({ leg, itm, side, held, active, onTrade }) {
  if (!leg) return <td className="px-2 py-1.5 text-center text-mute">—</td>;
  const trade = (s) => onTrade({ key: leg.key, side: s, nonce: Date.now() });
  const buttons = (
    <span className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
      <button onClick={() => trade("BUY")} className="rounded bg-up px-1.5 text-[10px] font-bold text-ink-950" title="Buy">B</button>
      <button onClick={() => trade("SELL")} className="rounded bg-down px-1.5 text-[10px] font-bold text-white" title="Sell (exit)">S</button>
      <Link to={`/?s=${encodeURIComponent(leg.key)}`} className="grid place-items-center rounded bg-white/10 px-1 text-white" title="Chart">
        <CandlestickChart size={11} />
      </Link>
    </span>
  );
  return (
    <td className={`px-1.5 py-1 ${side === "right" ? "text-right" : "text-left"} ${itm ? "bg-amber-300/[0.045]" : ""}`}>
      <div className={`flex items-center gap-1 ${side === "right" ? "flex-row-reverse" : ""}`}>
        <button
          onClick={() => trade("BUY")}
          className={`rounded-md px-1.5 py-0.5 font-semibold text-white ${active ? "bg-brand/20 ring-1 ring-brand/60" : "hover:bg-white/[0.07]"}`}
        >
          {fmt(leg.ltp)}
        </button>
        {buttons}
        {held && <span className="rounded bg-brand/15 px-1 text-[10px] font-semibold text-brand">{held.qty / (held.inst?.lot || 1)}L</span>}
      </div>
    </td>
  );
}
