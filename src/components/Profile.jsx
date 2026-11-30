import { useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { BarChart3, Copy, Download, FileText, Lock, LogOut, Settings, User, Wallet } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePortfolio } from "../context/PortfolioContext";
import { useQuotes } from "../hooks/useMarket";
import { api, fmt, isOption, ltpOf, quoteSymbolsFor, signed, ticker, toneClass } from "../lib/market";

const TABS = [
  ["overview", "Profile", User],
  ["funds", "Funds", Wallet],
  ["reports", "Reports", BarChart3],
  ["settings", "Settings", Settings],
];

/** Per-trade stats from completed SELL orders (each SELL closes part of a position). */
function tradeStats(orders) {
  const done = orders.filter((o) => (o.status || "COMPLETE") === "COMPLETE");
  const closes = done.filter((o) => o.side === "SELL").map((o) => ({ ...o, net: o.realized - (o.charges || 0) }));
  const wins = closes.filter((c) => c.net > 0), losses = closes.filter((c) => c.net <= 0);
  const bySymbol = {};
  done.forEach((o) => {
    const s = (bySymbol[o.symbol] ||= { symbol: o.symbol, buys: 0, sells: 0, buyQty: 0, sellQty: 0, realized: 0, charges: 0 });
    if (o.side === "BUY") (s.buys += o.qty * o.price), (s.buyQty += o.qty);
    else (s.sells += o.qty * o.price), (s.sellQty += o.qty), (s.realized += o.realized || 0);
    s.charges += o.charges || 0;
  });
  return {
    orders: done.length,
    closed: closes.length,
    winRate: closes.length ? (wins.length / closes.length) * 100 : null,
    avgWin: wins.length ? wins.reduce((a, c) => a + c.net, 0) / wins.length : null,
    avgLoss: losses.length ? losses.reduce((a, c) => a + c.net, 0) / losses.length : null,
    best: closes.reduce((b, c) => (!b || c.net > b.net ? c : b), null),
    worst: closes.reduce((b, c) => (!b || c.net < b.net ? c : b), null),
    bySymbol: Object.values(bySymbol).sort((a, b) => b.realized - b.charges - (a.realized - a.charges)),
  };
}

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const { pf, loaded, moveFunds, reset } = usePortfolio();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "overview";
  const navigate = useNavigate();
  const { quotes } = useQuotes(quoteSymbolsFor(pf.holdings), 5000);

  const invested = Object.values(pf.holdings).reduce((a, h) => a + h.qty * h.avg, 0);
  const current = Object.entries(pf.holdings).reduce((a, [s, h]) => a + h.qty * (ltpOf(s, h, quotes) ?? h.avg), 0);
  const value = pf.cash + current;
  const net = value - (pf.capital || 0);
  const stats = useMemo(() => tradeStats(pf.orders), [pf.orders]);

  if (!user) return <Navigate to="/login" replace />;
  const initials = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const segments = new Set(Object.keys(pf.holdings).concat(pf.orders.map((o) => o.symbol)).map((s) => (isOption(s) ? "F&O" : "Equity")));

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-4 px-4 py-6 md:grid-cols-[240px_minmax(0,1fr)]">
      {/* Sidebar */}
      <aside className="flex flex-col gap-3">
        <div className="panel flex flex-col items-center p-5 text-center">
          <div className="mb-3 grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-600 text-xl font-black text-ink-950">
            {initials}
          </div>
          <div className="text-base font-semibold text-white">{user.name}</div>
          <button
            onClick={() => navigator.clipboard?.writeText(user.clientId).then(() => toast.success("Client ID copied"))}
            className="mt-1 inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-0.5 text-xs text-mute hover:text-white"
          >
            {user.clientId || "—"} <Copy size={11} />
          </button>
        </div>
        <nav className="panel p-1.5">
          {TABS.map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setParams({ tab: id })}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                tab === id ? "bg-white/[0.07] text-white" : "text-mute hover:text-white"
              }`}
            >
              <Icon size={15} className={tab === id ? "text-brand" : ""} /> {label}
            </button>
          ))}
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-down hover:bg-down/10"
          >
            <LogOut size={15} /> Log out
          </button>
        </nav>
      </aside>

      <section className="flex min-w-0 flex-col gap-4">
        {tab === "overview" && (
          <>
            <div className="panel p-5">
              <h2 className="mb-4 text-lg font-semibold text-white">Profile details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Detail label="Full name" value={user.name} />
                <Detail label="Client ID" value={user.clientId} />
                <Detail label="Email" value={user.email} />
                <Detail label="Member since" value={user.createdAt ? new Date(user.createdAt).toLocaleDateString("en-IN", { dateStyle: "long" }) : "—"} />
                <Detail label="Account type" value="Paper trading (virtual money)" />
                <Detail
                  label="Segments"
                  value={
                    <span className="flex gap-1.5">
                      {["Equity", "F&O"].map((s) => (
                        <span key={s} className={`rounded px-2 py-0.5 text-xs font-semibold ${segments.has(s) ? "bg-up/15 text-up" : "bg-white/5 text-mute"}`}>
                          {s} {segments.has(s) ? "· Active" : ""}
                        </span>
                      ))}
                    </span>
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="Account value" value={`₹${fmt(value)}`} />
              <Kpi label="Net P&L" value={`₹${signed(net)}`} tone={net} />
              <Kpi label="Return" value={`${signed(pf.capital ? (net / pf.capital) * 100 : 0)}%`} tone={net} />
              <Kpi label="Charges paid" value={`₹${fmt(pf.charges || 0)}`} />
            </div>

            <div className="panel p-5">
              <h2 className="mb-4 text-lg font-semibold text-white">Trading stats</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Detail label="Orders executed" value={stats.orders} />
                <Detail label="Closed trades" value={stats.closed} />
                <Detail label="Win rate" value={stats.winRate != null ? `${fmt(stats.winRate, 1)}%` : "—"} />
                <Detail label="Open positions" value={Object.keys(pf.holdings).length} />
                <Detail label="Avg win" value={stats.avgWin != null ? <span className="text-up">₹{fmt(stats.avgWin)}</span> : "—"} />
                <Detail label="Avg loss" value={stats.avgLoss != null ? <span className="text-down">₹{fmt(stats.avgLoss)}</span> : "—"} />
                <Detail label="Best trade" value={stats.best ? <span className="text-up">{ticker(stats.best.symbol)} ₹{signed(stats.best.net)}</span> : "—"} />
                <Detail label="Worst trade" value={stats.worst ? <span className="text-down">{ticker(stats.worst.symbol)} ₹{signed(stats.worst.net)}</span> : "—"} />
              </div>
            </div>
          </>
        )}

        {tab === "funds" && <Funds pf={pf} invested={invested} current={current} moveFunds={moveFunds} loaded={loaded} />}
        {tab === "reports" && <Reports pf={pf} stats={stats} quotes={quotes} />}
        {tab === "settings" && <SettingsTab user={user} setUser={setUser} reset={reset} />}
      </section>
    </main>
  );
}

function Funds({ pf, invested, current, moveFunds }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (type) => {
    setBusy(true);
    const r = await moveFunds(type, Number(amount));
    setBusy(false);
    if (r.error) return toast.error(r.error);
    toast.success(type === "ADD" ? `₹${fmt(Number(amount))} added` : `₹${fmt(Number(amount))} withdrawn`);
    setAmount("");
  };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Available to trade" value={`₹${fmt(pf.cash)}`} big />
        <Kpi label="Used in positions" value={`₹${fmt(invested)}`} sub={`Current ₹${fmt(current)}`} />
        <Kpi label="Opening capital" value={`₹${fmt(pf.capital)}`} sub={`₹1,00,000 + ₹${fmt(pf.deposited || 0)} added`} />
      </div>
      <div className="panel p-5">
        <h2 className="mb-1 text-lg font-semibold text-white">Add or withdraw funds</h2>
        <p className="mb-4 text-xs text-mute">Virtual money for practice. Up to ₹9,00,000 can be added; leaderboard returns are measured on your total capital.</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-ink-850 px-3 focus-within:border-brand/50">
            <span className="text-mute">₹</span>
            <input
              type="number"
              min="100"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount"
              className="num w-36 bg-transparent px-2 text-white focus:outline-none"
            />
          </div>
          {[10000, 50000, 100000].map((v) => (
            <button key={v} onClick={() => setAmount(String(v))} className="num rounded-lg bg-white/[0.05] px-3 py-2 text-sm text-slate-300 hover:bg-white/10">
              +{fmt(v, 0)}
            </button>
          ))}
          <div className="ml-auto flex gap-2">
            <button disabled={busy || !amount} onClick={() => go("ADD")} className="h-11 rounded-lg bg-up px-5 text-sm font-bold text-ink-950 hover:brightness-110 disabled:opacity-40">
              Add funds
            </button>
            <button disabled={busy || !amount} onClick={() => go("WITHDRAW")} className="h-11 rounded-lg bg-white/[0.07] px-5 text-sm font-bold text-white hover:bg-white/[0.12] disabled:opacity-40">
              Withdraw
            </button>
          </div>
        </div>
      </div>
      <div className="panel overflow-hidden">
        <h2 className="px-5 pt-4 text-lg font-semibold text-white">Ledger</h2>
        {pf.ledger?.length ? (
          <table className="mt-2 w-full text-sm num">
            <thead className="bg-ink-850 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-5 py-2 text-left font-medium">Date</th>
                <th className="px-5 py-2 text-left font-medium">Description</th>
                <th className="px-5 py-2 text-right font-medium">Amount</th>
                <th className="px-5 py-2 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {pf.ledger.map((l, i) => (
                <tr key={i} className="border-t border-white/[0.04]">
                  <td className="px-5 py-2 text-mute">{new Date(l.time).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="px-5 py-2 text-slate-200">{l.note}</td>
                  <td className={`px-5 py-2 text-right font-semibold ${l.type === "ADD" ? "text-up" : "text-down"}`}>
                    {l.type === "ADD" ? "+" : "−"}₹{fmt(l.amount)}
                  </td>
                  <td className="px-5 py-2 text-right text-slate-300">₹{fmt(l.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 pb-5 pt-2 text-sm text-mute">No fund transactions yet.</p>
        )}
      </div>
    </>
  );
}

function toCSV(rows) {
  const head = ["Time", "Instrument", "Side", "Type", "Qty", "Price", "Charges", "Realised P&L", "Status", "Note"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [head, ...rows.map((o) => [new Date(o.time).toISOString(), ticker(o.symbol), o.side, o.type || "MARKET", o.qty, o.price, o.charges || 0, o.side === "SELL" ? o.realized : "", o.status || "COMPLETE", o.note || ""])]
    .map((r) => r.map(esc).join(","))
    .join("\n");
}

function Reports({ pf, stats, quotes }) {
  const [view, setView] = useState("pnl");
  const download = () => {
    const blob = new Blob([toCSV(pf.orders)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `thebull-tradebook-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const totals = stats.bySymbol.reduce((a, s) => ({ realized: a.realized + s.realized, charges: a.charges + s.charges }), { realized: 0, charges: 0 });

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-3">
        <div className="flex gap-1 rounded-lg bg-ink-850 p-1">
          {[
            ["pnl", "P&L statement"],
            ["trades", "Tradebook"],
          ].map(([id, label]) => (
            <button key={id} onClick={() => setView(id)} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === id ? "bg-ink-600 text-white" : "text-mute hover:text-white"}`}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={download} disabled={!pf.orders.length} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40">
          <Download size={13} /> Download CSV
        </button>
      </div>

      {view === "pnl" ? (
        stats.bySymbol.length ? (
          <table className="w-full text-sm num">
            <thead className="bg-ink-850 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-5 py-2 text-left font-medium">Instrument</th>
                <th className="px-5 py-2 text-right font-medium">Buy value</th>
                <th className="px-5 py-2 text-right font-medium">Sell value</th>
                <th className="px-5 py-2 text-right font-medium">Realised</th>
                <th className="px-5 py-2 text-right font-medium">Charges</th>
                <th className="px-5 py-2 text-right font-medium">Net</th>
                <th className="px-5 py-2 text-right font-medium">Unrealised</th>
              </tr>
            </thead>
            <tbody>
              {stats.bySymbol.map((s) => {
                const h = pf.holdings[s.symbol];
                const l = h ? ltpOf(s.symbol, h, quotes) : null;
                const unreal = h && l != null ? (l - h.avg) * h.qty : null;
                const netv = s.realized - s.charges;
                return (
                  <tr key={s.symbol} className="border-t border-white/[0.04]">
                    <td className="px-5 py-2 font-semibold text-white">{ticker(s.symbol)}</td>
                    <td className="px-5 py-2 text-right text-slate-300">₹{fmt(s.buys)}</td>
                    <td className="px-5 py-2 text-right text-slate-300">₹{fmt(s.sells)}</td>
                    <td className={`px-5 py-2 text-right ${toneClass(s.realized)}`}>{signed(s.realized)}</td>
                    <td className="px-5 py-2 text-right text-amber-300/90">{fmt(s.charges)}</td>
                    <td className={`px-5 py-2 text-right font-semibold ${toneClass(netv)}`}>{signed(netv)}</td>
                    <td className={`px-5 py-2 text-right ${unreal == null ? "text-mute" : toneClass(unreal)}`}>{unreal == null ? "—" : signed(unreal)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-white/10 bg-ink-850 font-semibold">
                <td className="px-5 py-2 text-white">Total</td>
                <td colSpan={2} />
                <td className={`px-5 py-2 text-right ${toneClass(totals.realized)}`}>{signed(totals.realized)}</td>
                <td className="px-5 py-2 text-right text-amber-300">{fmt(totals.charges)}</td>
                <td className={`px-5 py-2 text-right ${toneClass(totals.realized - totals.charges)}`}>{signed(totals.realized - totals.charges)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        ) : (
          <Empty />
        )
      ) : pf.orders.length ? (
        <table className="w-full text-sm num">
          <thead className="bg-ink-850 text-[11px] uppercase tracking-wider text-mute">
            <tr>
              <th className="px-5 py-2 text-left font-medium">Time</th>
              <th className="px-5 py-2 text-left font-medium">Instrument</th>
              <th className="px-5 py-2 text-right font-medium">Side</th>
              <th className="px-5 py-2 text-right font-medium">Type</th>
              <th className="px-5 py-2 text-right font-medium">Qty</th>
              <th className="px-5 py-2 text-right font-medium">Price</th>
              <th className="px-5 py-2 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {pf.orders.map((o) => (
              <tr key={o.id} className="border-t border-white/[0.04]" title={o.note || ""}>
                <td className="px-5 py-2 text-mute">{new Date(o.time).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="px-5 py-2 font-semibold text-white">{ticker(o.symbol)}</td>
                <td className={`px-5 py-2 text-right ${o.side === "BUY" ? "text-up" : "text-down"}`}>{o.side}</td>
                <td className="px-5 py-2 text-right text-mute">{o.type || "MARKET"}</td>
                <td className="px-5 py-2 text-right">{o.qty}</td>
                <td className="px-5 py-2 text-right">{fmt(o.price)}</td>
                <td className="px-5 py-2 text-right text-mute">{o.status || "COMPLETE"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty />
      )}
    </div>
  );
}

function SettingsTab({ user, setUser, reset }) {
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const saveName = async (e) => {
    e.preventDefault();
    try {
      const { user: u } = await api("/auth/me", { method: "PATCH", body: JSON.stringify({ name }) });
      localStorage.setItem("userdata", JSON.stringify(u));
      setUser(u);
      toast.success("Name updated");
    } catch (err) {
      toast.error(err.message);
    }
  };
  const savePw = async (e) => {
    e.preventDefault();
    try {
      await api("/auth/password", { method: "POST", body: JSON.stringify(pw) });
      setPw({ current: "", next: "" });
      toast.success("Password changed");
    } catch (err) {
      toast.error(err.message);
    }
  };
  const input = "h-10 w-full rounded-lg border border-white/[0.08] bg-ink-850 px-3 text-sm text-white focus:border-brand/50 focus:outline-none";

  return (
    <>
      <form onSubmit={saveName} className="panel p-5">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-white"><User size={17} className="text-brand" /> Personal details</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[240px] flex-1">
            <span className="mb-1 block text-xs text-mute">Full name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={input} />
          </label>
          <button disabled={!name.trim() || name === user.name} className="h-10 rounded-lg bg-brand px-5 text-sm font-bold text-ink-950 disabled:opacity-40">Save</button>
        </div>
        <p className="mt-2 text-xs text-mute">Email ({user.email}) can't be changed.</p>
      </form>

      <form onSubmit={savePw} className="panel p-5">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-white"><Lock size={17} className="text-brand" /> Change password</h2>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label>
            <span className="mb-1 block text-xs text-mute">Current password</span>
            <input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={input} />
          </label>
          <label>
            <span className="mb-1 block text-xs text-mute">New password (min 6)</span>
            <input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={input} />
          </label>
          <button disabled={!pw.current || pw.next.length < 6} className="h-10 rounded-lg bg-brand px-5 text-sm font-bold text-ink-950 disabled:opacity-40">Update</button>
        </div>
      </form>

      <div className="panel border-down/30 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-white"><FileText size={17} className="text-down" /> Reset paper account</h2>
        <p className="mb-3 text-sm text-mute">Closes everything and restarts with ₹1,00,000. Positions, open orders, history and ledger are cleared.</p>
        <button
          onClick={async () => {
            if (!window.confirm("Reset your paper account? This can't be undone.")) return;
            const r = await reset();
            r.error ? toast.error(r.error) : toast.success("Account reset to ₹1,00,000");
          }}
          className="h-10 rounded-lg bg-down/15 px-5 text-sm font-bold text-down hover:bg-down/25"
        >
          Reset account
        </button>
      </div>
    </>
  );
}

const Detail = ({ label, value }) => (
  <div>
    <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
    <div className="mt-0.5 text-sm font-medium text-slate-100">{value}</div>
  </div>
);
const Kpi = ({ label, value, tone, sub, big }) => (
  <div className="panel p-4">
    <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
    <div className={`num mt-1 font-semibold ${big ? "text-2xl" : "text-xl"} ${tone === undefined ? "text-white" : toneClass(tone)}`}>{value}</div>
    {sub && <div className="num mt-0.5 text-xs text-mute">{sub}</div>}
  </div>
);
const Empty = () => <div className="p-10 text-center text-sm text-mute">No trades yet. Your P&L statement and tradebook will appear here.</div>;
