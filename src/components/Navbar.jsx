import { Link, NavLink, useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useQuotes } from "../hooks/useMarket";
import { INDICES, fmt, ticker, toneClass } from "../lib/market";
import { useAuth } from "../context/AuthContext";
import { LivePrice } from "./ui";

export function BullLogo({ className = "h-8 w-8" }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id="bullg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd34d" />
          <stop offset="1" stopColor="#f08c00" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="10" fill="url(#bullg)" />
      <path
        d="M8 11c2 4 5 6 8 6h8c3 0 6-2 8-6-.3 5-3 8.5-6.5 9.6L24 29h-8l-1.5-8.4C11 19.5 8.3 16 8 11z"
        fill="#0a0f19"
      />
      <circle cx="17" cy="22" r="1.3" fill="#ffd34d" />
      <circle cx="23" cy="22" r="1.3" fill="#ffd34d" />
    </svg>
  );
}

const Navbar = () => {
  const { quotes } = useQuotes(INDICES, 5000);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const nifty = quotes["^NSEI"];
  const open = nifty?.marketOpen;

  return (
    <nav className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1800px] items-center gap-6 px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <BullLogo />
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-wide text-white">THE BULL</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-mute">Live markets</div>
          </div>
        </Link>

        <div className="flex shrink-0 gap-1">
          {[
            ["/", "Chart"],
            ["/options", "Option Chain"],
            ["/leaderboard", "Leaderboard"],
          ].map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-white/[0.07] text-white" : "text-mute hover:text-white"}`
              }
            >
              {label}
            </NavLink>
          ))}
        </div>

        {/* Index ticker */}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {INDICES.map((s) => {
            const q = quotes[s];
            return (
              <Link
                key={s}
                to={`/?s=${encodeURIComponent(s)}`}
                className="flex shrink-0 items-baseline gap-2 rounded-lg px-3 py-1.5 hover:bg-white/5"
              >
                <span className="text-[11px] font-semibold text-mute">{ticker(s)}</span>
                <LivePrice value={q?.price} className="text-sm font-semibold text-white" />
                <span className={`num text-xs ${toneClass(q?.change)}`}>
                  {q ? `${q.change >= 0 ? "+" : ""}${fmt(q.changePercent)}%` : ""}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span
            className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${
              open ? "bg-up/10 text-up" : "bg-white/5 text-mute"
            }`}
            title="NSE market status"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${open ? "live-dot bg-up" : "bg-mute"}`} />
            {nifty ? (open ? "NSE Open" : "NSE Closed") : "…"}
          </span>

          {user ? (
            <div className="flex items-center gap-2">
              <Link to="/profile" className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/5" title="Profile">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-600 text-[11px] font-black text-ink-950">
                  {user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                </span>
                <span className="hidden text-sm text-slate-300 md:inline">{user.name.split(" ")[0]}</span>
              </Link>
              <button
                onClick={() => {
                  logout();
                  navigate("/");
                }}
                className="rounded-lg p-2 text-mute hover:bg-white/5 hover:text-white"
                title="Log out"
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login" className="rounded-lg px-3 py-1.5 text-sm text-slate-300 hover:bg-white/5">
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-ink-950 hover:brightness-110"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
