// Technical indicators. All take rows [{time, open, high, low, close, volume}]
// (time already in exchange-local seconds) and return arrays aligned to rows
// (null where not enough history yet).

export function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function emaSeries(values, period) {
  const out = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let prev = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null) continue;
    prev = prev == null ? v : v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function bollinger(values, period = 20, mult = 2) {
  const mid = sma(values, period);
  const upper = mid.map(() => null);
  const lower = mid.map(() => null);
  for (let i = period - 1; i < values.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += (values[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / period);
    upper[i] = mid[i] + mult * sd;
    lower[i] = mid[i] - mult * sd;
  }
  return { mid, upper, lower };
}

export function rsi(values, period = 14) {
  const out = new Array(values.length).fill(null);
  let gain = 0, loss = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    const g = Math.max(d, 0), l = Math.max(-d, 0);
    if (i <= period) {
      gain += g;
      loss += l;
      if (i === period) {
        gain /= period;
        loss /= period;
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
      }
    } else {
      gain = (gain * (period - 1) + g) / period;
      loss = (loss * (period - 1) + l) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}

export function macd(values, fast = 12, slow = 26, signal = 9) {
  const f = emaSeries(values, fast);
  const s = emaSeries(values, slow);
  const line = values.map((_, i) => (i >= slow - 1 ? f[i] - s[i] : null));
  const sig = emaSeries(line, signal).map((v, i) => (i >= slow + signal - 2 ? v : null));
  const hist = line.map((v, i) => (v != null && sig[i] != null ? v - sig[i] : null));
  return { line, signal: sig, hist };
}

/** VWAP, resetting every trading day. Needs real volume (indices report 0 -> typical-price average). */
export function vwap(rows) {
  let day = null, pv = 0, vol = 0, n = 0, tpSum = 0;
  return rows.map((r) => {
    const d = Math.floor(r.time / 86400);
    if (d !== day) {
      day = d;
      pv = vol = n = tpSum = 0;
    }
    const tp = (r.high + r.low + r.close) / 3;
    pv += tp * (r.volume || 0);
    vol += r.volume || 0;
    tpSum += tp;
    n += 1;
    return vol > 0 ? pv / vol : tpSum / n;
  });
}

/** Supertrend (ATR period, multiplier). Returns { value[], up[] } — up=true means bullish. */
export function supertrend(rows, period = 10, mult = 3) {
  const n = rows.length;
  const value = new Array(n).fill(null);
  const up = new Array(n).fill(true);
  let atr = null, trSum = 0;
  let finalUpper = null, finalLower = null, trendUp = true;

  for (let i = 0; i < n; i++) {
    const { high, low, close } = rows[i];
    const prevClose = i ? rows[i - 1].close : close;
    const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    if (i < period) {
      trSum += tr;
      if (i === period - 1) atr = trSum / period;
      else continue;
    } else {
      atr = (atr * (period - 1) + tr) / period;
    }
    const mid = (high + low) / 2;
    const bu = mid + mult * atr;
    const bl = mid - mult * atr;
    finalUpper = finalUpper == null || bu < finalUpper || prevClose > finalUpper ? bu : finalUpper;
    finalLower = finalLower == null || bl > finalLower || prevClose < finalLower ? bl : finalLower;
    if (trendUp && close < finalLower) trendUp = false;
    else if (!trendUp && close > finalUpper) trendUp = true;
    value[i] = trendUp ? finalLower : finalUpper;
    up[i] = trendUp;
  }
  return { value, up };
}

/* ---- Registry used by the chart UI ---- */

export const INDICATORS = [
  { id: "vol", label: "Volume", kind: "overlay" },
  { id: "ema9", label: "EMA 9", kind: "overlay", color: "#38bdf8" },
  { id: "ema21", label: "EMA 21", kind: "overlay", color: "#f5b301" },
  { id: "sma50", label: "SMA 50", kind: "overlay", color: "#a78bfa" },
  { id: "sma200", label: "SMA 200", kind: "overlay", color: "#f472b6" },
  { id: "bb", label: "Bollinger Bands (20, 2)", kind: "overlay", color: "#60a5fa" },
  { id: "vwap", label: "VWAP", kind: "overlay", color: "#e879f9", intradayOnly: true },
  { id: "st", label: "Supertrend (10, 3)", kind: "overlay", color: "#22c55e" },
  { id: "rsi", label: "RSI (14)", kind: "pane", color: "#a78bfa" },
  { id: "macd", label: "MACD (12, 26, 9)", kind: "pane", color: "#38bdf8" },
];

export const DEFAULT_INDICATORS = ["vol", "ema21"];
