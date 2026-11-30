import { optionPrice } from "./options";

// Shared API + formatting helpers.

export async function api(path, opts = {}) {
  const token = localStorage.getItem("token");
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) window.dispatchEvent(new Event("bull:unauthorized"));
  if (!res.ok) {
    throw new Error(data.msg || data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const INDICES = ["^NSEI", "^NSEBANK", "^BSESN", "^CNXIT", "^INDIAVIX"];

export const DEFAULT_WATCHLIST = [
  "^NSEI",
  "^NSEBANK",
  "RELIANCE.NS",
  "HDFCBANK.NS",
  "TCS.NS",
  "INFY.NS",
  "ICICIBANK.NS",
  "SBIN.NS",
  "BHARTIARTL.NS",
  "ITC.NS",
  "LT.NS",
  "BTC-INR",
  "ETH-INR",
];

const NAMES = {
  "^NSEI": "NIFTY 50",
  "^NSEBANK": "BANK NIFTY",
  "^BSESN": "SENSEX",
  "^CNXIT": "NIFTY IT",
  "^INDIAVIX": "INDIA VIX",
  "BTC-INR": "BITCOIN",
  "ETH-INR": "ETHEREUM",
};

// Candle size. `agg` = how many base candles the backend merges (Yahoo has no 3m/10m/4h).
// Ranges stay within Yahoo's limits (1m ≤ 7d, 5m–30m ≤ 60d, 60m ≤ 730d).
export const TIMEFRAMES = [
  { id: "1m", group: "Minutes", interval: "1m", range: "5d" },
  { id: "3m", group: "Minutes", interval: "1m", range: "5d", agg: 3 },
  { id: "5m", group: "Minutes", interval: "5m", range: "1mo" },
  { id: "10m", group: "Minutes", interval: "5m", range: "1mo", agg: 2 },
  { id: "15m", group: "Minutes", interval: "15m", range: "1mo" },
  { id: "30m", group: "Minutes", interval: "30m", range: "1mo" },
  { id: "1H", group: "Hours", interval: "60m", range: "6mo" },
  { id: "4H", group: "Hours", interval: "60m", range: "2y", agg: 4 },
  { id: "1D", group: "Days", interval: "1d", range: "2y" },
  { id: "1W", group: "Days", interval: "1wk", range: "10y" },
  { id: "1M", group: "Days", interval: "1mo", range: "max" },
];
export const DEFAULT_TF = "5m";

export const isIntraday = (interval) => !["1d", "1wk", "1mo"].includes(interval);
export const isIndex = (s) => s.startsWith("^");
export const isCrypto = (s) => /-(INR|USD)$/.test(s);

/** "RELIANCE.NS" -> "RELIANCE", "^NSEI" -> "NIFTY 50" */
export function ticker(symbol) {
  if (symbol.startsWith("OPT:")) {
    const [, u, expiry, strike, right] = symbol.split(":");
    const d = new Date(Number(expiry))
      .toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" })
      .toUpperCase();
    return `${u} ${d} ${strike} ${right}`;
  }
  return NAMES[symbol] || symbol.replace(/\.(NS|BO)$/, "");
}

/** User input -> Yahoo symbol. Plain names default to NSE. */
export function normalizeSymbol(input) {
  const s = input.trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return "";
  const byName = Object.entries(NAMES).find(([, n]) => n.replace(/\s/g, "") === s);
  if (byName) return byName[0];
  if (/[.^=-]/.test(s)) return s;
  return `${s}.NS`;
}

const nf = new Map();
export function fmt(n, digits = 2) {
  if (n == null || Number.isNaN(Number(n))) return "--";
  if (!nf.has(digits)) {
    nf.set(digits, new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  }
  return nf.get(digits).format(n);
}

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 2 });
export const fmtCompact = (n) => (n == null || !n ? "--" : compact.format(n));

export const signed = (n, digits = 2) => (n == null ? "--" : `${n >= 0 ? "+" : ""}${fmt(n, digits)}`);

export const currencySymbol = (c) => (c === "INR" ? "₹" : c === "USD" ? "$" : "");

export const toneClass = (n) => (n == null ? "text-mute" : n >= 0 ? "text-up" : "text-down");

export function ema(values, period) {
  const k = 2 / (period + 1);
  let prev;
  return values.map((v, i) => (prev = i === 0 ? v : v * k + prev * (1 - k)));
}

/** Last price for any holding key (stock/index/crypto from quotes, options repriced from spot). */
export function ltpOf(key, holding, quotes) {
  if (quotes[key]?.price != null) return quotes[key].price; // server quotes options too
  if (key.startsWith("OPT:")) {
    const inst = holding?.inst;
    return inst?.iv ? optionPrice(inst, quotes[inst.spotSymbol]?.price) : null;
  }
  return null;
}

/** Symbols to poll for a set of holdings (options -> their underlying). */
export const quoteSymbolsFor = (holdings, pending = []) => [
  ...Object.keys(holdings),
  ...pending.map((p) => p.symbol),
];

export const isOption = (s) => s.startsWith("OPT:");
