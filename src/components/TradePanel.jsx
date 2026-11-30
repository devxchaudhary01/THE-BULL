import { Link } from "react-router-dom";
import { Wallet } from "lucide-react";
import { usePortfolio } from "../context/PortfolioContext";
import { useAuth } from "../context/AuthContext";
import { fmt, ltpOf, signed, toneClass } from "../lib/market";
import OrderPanel from "./OrderPanel";

export default function TradePanel({ symbol, quote, quotes, prefill }) {
  const { user } = useAuth();
  const { pf } = usePortfolio();

  const invested = Object.values(pf.holdings).reduce((a, h) => a + h.qty * h.avg, 0);
  const current = Object.entries(pf.holdings).reduce((a, [s, h]) => a + h.qty * (ltpOf(s, h, quotes) ?? h.avg), 0);
  const unrealized = current - invested;
  const total = pf.cash + current;
  const net = total - (pf.capital || 0);

  return (
    <aside className="flex min-h-0 flex-col gap-3">
      <OrderPanel symbol={symbol} quote={quote} prefill={prefill} />

      {user && (
        <div className="panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Wallet size={15} className="text-brand" /> Portfolio
            </h2>
            <Link to="/profile" className="text-xs text-mute hover:text-brand">
              Funds & reports →
            </Link>
          </div>
          <div className="num text-2xl font-semibold text-white">₹{fmt(total)}</div>
          <div className={`num mb-3 text-xs ${toneClass(net)}`}>
            {signed(net)} ({signed(pf.capital ? (net / pf.capital) * 100 : 0)}%) overall
          </div>
          <div className="space-y-1.5 text-sm">
            <Row label="Available cash" value={`₹${fmt(pf.cash)}`} />
            <Row label="Invested" value={`₹${fmt(invested)}`} />
            <Row label="Unrealised P&L" value={`₹${signed(unrealized)}`} tone={unrealized} />
            <Row label="Realised P&L (gross)" value={`₹${signed(pf.realized)}`} tone={pf.realized} />
            <Row label="Charges paid" value={`₹${fmt(pf.charges || 0)}`} />
          </div>
        </div>
      )}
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
