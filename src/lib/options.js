// Theoretical option chain (Black-Scholes). No free public source serves real NSE
// option quotes/OI, so premiums & Greeks are CALCULATED from the live spot price
// and a volatility estimate (India VIX for NIFTY, 30-day historical vol otherwise).

// Lot sizes per NSE/BSE contract specs — update when the exchange revises them.
export const UNDERLYINGS = [
  { id: "NIFTY", symbol: "^NSEI", step: 50, lot: 65, expiry: "weekly", weekday: 2 }, // Tue
  { id: "BANKNIFTY", symbol: "^NSEBANK", step: 100, lot: 30, expiry: "monthly", weekday: 2 },
  { id: "FINNIFTY", symbol: "NIFTY_FIN_SERVICE.NS", step: 50, lot: 60, expiry: "monthly", weekday: 2 },
  { id: "SENSEX", symbol: "^BSESN", step: 100, lot: 20, expiry: "weekly", weekday: 4 }, // Thu (BSE)
  { id: "RELIANCE", symbol: "RELIANCE.NS", lot: 500, expiry: "monthly", weekday: 2 },
  { id: "HDFCBANK", symbol: "HDFCBANK.NS", lot: 550, expiry: "monthly", weekday: 2 },
  { id: "ICICIBANK", symbol: "ICICIBANK.NS", lot: 700, expiry: "monthly", weekday: 2 },
  { id: "INFY", symbol: "INFY.NS", lot: 400, expiry: "monthly", weekday: 2 },
  { id: "TCS", symbol: "TCS.NS", lot: 175, expiry: "monthly", weekday: 2 },
  { id: "SBIN", symbol: "SBIN.NS", lot: 750, expiry: "monthly", weekday: 2 },
];

const RISK_FREE = 0.065;
const IST_OFFSET = 5.5 * 3600 * 1000;

export function strikeStep(u, spot) {
  if (u.step) return u.step;
  if (spot < 250) return 2.5;
  if (spot < 500) return 5;
  if (spot < 1000) return 10;
  if (spot < 2500) return 20;
  if (spot < 5000) return 50;
  return 100;
}

/** Upcoming expiry dates (15:30 IST) — weekly, or last <weekday> of each month. Exchange holidays ignored. */
export function expiries(u, count = 4, now = Date.now()) {
  const out = [];
  const ist = new Date(now + IST_OFFSET); // read with getUTC* = IST wall clock
  const at1530 = (y, m, d) => Date.UTC(y, m, d, 15, 30) - IST_OFFSET;

  if (u.expiry === "weekly") {
    let d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
    while (out.length < count) {
      if (d.getUTCDay() === u.weekday) {
        const t = at1530(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
        if (t > now) out.push(t);
      }
      d = new Date(d.getTime() + 86400000);
    }
  } else {
    let y = ist.getUTCFullYear(), m = ist.getUTCMonth();
    while (out.length < Math.min(count, 3)) {
      const last = new Date(Date.UTC(y, m + 1, 0));
      while (last.getUTCDay() !== u.weekday) last.setUTCDate(last.getUTCDate() - 1);
      const t = at1530(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate());
      if (t > now) out.push(t);
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
  }
  return out;
}

// Standard normal CDF/PDF
const pdf = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
function cdf(x) {
  const k = 1 / (1 + 0.2316419 * Math.abs(x));
  const p = k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  const v = 1 - pdf(x) * p;
  return x >= 0 ? v : 1 - v;
}

/** Black-Scholes price + Greeks. T in years, sigma annualised (0.15 = 15%). Theta per day. */
export function blackScholes(S, K, T, sigma, r = RISK_FREE) {
  T = Math.max(T, 1 / (365 * 24 * 12)); // floor at ~5 minutes
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + (sigma * sigma) / 2) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-r * T);
  const gamma = pdf(d1) / (S * sigma * sqrtT);
  const vega = (S * pdf(d1) * sqrtT) / 100;
  const decay = -(S * pdf(d1) * sigma) / (2 * sqrtT);
  return {
    call: {
      price: S * cdf(d1) - K * disc * cdf(d2),
      delta: cdf(d1),
      theta: (decay - r * K * disc * cdf(d2)) / 365,
    },
    put: {
      price: K * disc * cdf(-d2) - S * cdf(-d1),
      delta: cdf(d1) - 1,
      theta: (decay + r * K * disc * cdf(-d2)) / 365,
    },
    gamma,
    vega,
  };
}

/** Mild volatility smile: OTM strikes get a higher IV. */
export const smileIV = (baseIV, S, K) => baseIV * (1 + 0.9 * Math.abs(Math.log(K / S)) * 10 * 0.25);

/** Annualised close-to-close volatility from daily closes. */
export function historicalVol(closes, days = 30) {
  const c = closes.slice(-(days + 1));
  if (c.length < 10) return null;
  const rets = [];
  // Clip outliers (gaps from corporate actions / one-off news) so they don't dominate.
  for (let i = 1; i < c.length; i++) rets.push(Math.max(-0.04, Math.min(0.04, Math.log(c[i] / c[i - 1]))));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance * 252);
}

export function buildChain({ spot, baseIV, expiry, step, width = 15, now = Date.now() }) {
  const T = (expiry - now) / (365 * 86400000);
  const atm = Math.round(spot / step) * step;
  const rows = [];
  for (let i = -width; i <= width; i++) {
    const K = +(atm + i * step).toFixed(2);
    if (K <= 0) continue;
    const iv = smileIV(baseIV, spot, K);
    const g = blackScholes(spot, K, T, iv);
    rows.push({ strike: K, iv, ...g });
  }
  return { rows, atm, T };
}

/* ---- Option instruments held in the paper portfolio ---- */

/** Holding key, e.g. "OPT:NIFTY:1796117400000:25600:CE" */
export const optionKey = (u, expiry, strike, right) => `OPT:${u}:${expiry}:${strike}:${right}`;

export function parseOptionKey(key) {
  const [, u, expiry, strike, right] = key.split(":");
  return { u, expiry: Number(expiry), strike: Number(strike), right };
}

export function optionLabel(key) {
  const { u, expiry, strike, right } = parseOptionKey(key);
  const d = new Date(expiry)
    .toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" })
    .toUpperCase();
  return `${u} ${d} ${strike} ${right}`;
}

/**
 * Live theoretical premium for a held option: live spot + IV captured at entry.
 * After expiry it settles at intrinsic value.
 */
export function optionPrice(inst, spot, now = Date.now()) {
  if (!spot) return null;
  const intrinsic = inst.right === "CE" ? Math.max(spot - inst.strike, 0) : Math.max(inst.strike - spot, 0);
  if (now >= inst.expiry) return intrinsic;
  const g = blackScholes(spot, inst.strike, (inst.expiry - now) / (365 * 86400000), inst.iv);
  return Math.max(inst.right === "CE" ? g.call.price : g.put.price, 0.05);
}
