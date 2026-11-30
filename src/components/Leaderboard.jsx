import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Crown, Loader2, Trophy } from "lucide-react";
import { api, fmt, signed, toneClass } from "../lib/market";
import { useAuth } from "../context/AuthContext";

const MEDAL = ["from-amber-300 to-amber-600", "from-slate-200 to-slate-400", "from-orange-300 to-orange-700"];

export default function Leaderboard() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api("/portfolio/leaderboard")
        .then((r) => alive && setRows(r))
        .catch((e) => alive && setError(e.message));
    load();
    const id = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const podium = rows?.slice(0, 3) || [];
  const rest = rows?.slice(3) || [];

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand/15 text-brand">
          <Trophy />
        </div>
        <h1 className="text-3xl font-bold text-white">Leaderboard</h1>
        <p className="mt-1 text-sm text-mute">
          Top paper traders by net P&L on ₹1,00,000 starting capital · live prices · refreshes every minute
        </p>
      </div>

      {!rows && !error && (
        <div className="grid place-items-center py-20 text-mute">
          <Loader2 className="animate-spin" />
        </div>
      )}
      {error && <div className="panel p-6 text-center text-down">{error}</div>}
      {rows && rows.length === 0 && (
        <div className="panel p-10 text-center text-mute">
          No trades yet — be the first on the board.{" "}
          <Link to={user ? "/" : "/signup"} className="font-semibold text-brand hover:underline">
            {user ? "Start trading" : "Create an account"}
          </Link>
        </div>
      )}

      {podium.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {podium.map((r, i) => (
            <div
              key={r.rank}
              className={`panel relative overflow-hidden p-5 text-center ${i === 0 ? "sm:-translate-y-2 ring-1 ring-brand/40" : ""}`}
            >
              <div
                className={`mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br ${MEDAL[i]} text-lg font-black text-ink-950`}
              >
                {i === 0 ? <Crown size={20} /> : r.rank}
              </div>
              <div className="truncate text-base font-semibold text-white">{r.name}</div>
              <div className={`num mt-1 text-2xl font-bold ${toneClass(r.pnl)}`}>{signed(r.returnPct)}%</div>
              <div className={`num text-sm ${toneClass(r.pnl)}`}>₹{signed(r.pnl)}</div>
              <div className="mt-2 text-xs text-mute">{r.trades} trades</div>
            </div>
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <div className="panel overflow-hidden">
          <table className="w-full text-sm num">
            <thead className="bg-ink-850 text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Rank</th>
                <th className="px-4 py-2.5 text-left font-medium">Trader</th>
                <th className="px-4 py-2.5 text-right font-medium">Account value</th>
                <th className="px-4 py-2.5 text-right font-medium">Net P&L</th>
                <th className="px-4 py-2.5 text-right font-medium">Return</th>
                <th className="px-4 py-2.5 text-right font-medium">Trades</th>
              </tr>
            </thead>
            <tbody>
              {rest.map((r) => (
                <tr key={r.rank} className="border-t border-white/[0.04]">
                  <td className="px-4 py-2.5 text-mute">#{r.rank}</td>
                  <td className="px-4 py-2.5 font-medium text-white">{r.name}</td>
                  <td className="px-4 py-2.5 text-right text-slate-300">₹{fmt(r.value)}</td>
                  <td className={`px-4 py-2.5 text-right ${toneClass(r.pnl)}`}>₹{signed(r.pnl)}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${toneClass(r.pnl)}`}>{signed(r.returnPct)}%</td>
                  <td className="px-4 py-2.5 text-right text-mute">{r.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-6 text-center text-[11px] text-mute">
        Virtual money only. Rankings are for fun and learning — not investment advice.
      </p>
    </main>
  );
}
