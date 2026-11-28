// Indian brokerage & statutory charges (discount-broker model, e.g. Zerodha/Groww style).
// Rates change with SEBI circulars / Union Budget — verify and update RATES when they do.

export const RATES = {
  EQ: {
    // Equity delivery
    brokerage: () => 0,
    sttBuy: 0.001, // 0.1% on buy
    sttSell: 0.001, // 0.1% on sell
    txn: { NSE: 0.0000297, BSE: 0.0000375 }, // exchange transaction charge
    stampBuy: 0.00015, // 0.015% on buy
    dpSell: 15.93, // DP charge per scrip on sell (₹13.5 + GST)
  },
  OPT: {
    // Index / stock options (on premium)
    brokerage: () => 20, // flat ₹20 per executed order
    sttBuy: 0,
    sttSell: 0.0015, // 0.15% on sell premium (Budget 2026)
    txn: { NSE: 0.0003503, BSE: 0.000325 },
    stampBuy: 0.00003, // 0.003% on buy
    dpSell: 0,
  },
  SEBI: 10 / 1e7, // ₹10 per crore
  GST: 0.18, // on brokerage + exchange txn + SEBI fee
};

/** Which charge table applies to a holding key. */
export function segmentOf(key) {
  if (key.startsWith("OPT:")) return "OPT";
  if (/\.(NS|BO)$/.test(key)) return "EQ";
  return "NONE"; // indices, crypto: simulated, no charges
}

export const exchangeOf = (key) => (key.endsWith(".BO") || key.startsWith("OPT:SENSEX:") ? "BSE" : "NSE");

/** Charges for one order. value = qty × price (premium for options). */
export function calcCharges({ key, side, value }) {
  const seg = segmentOf(key);
  const zero = { brokerage: 0, stt: 0, txn: 0, sebi: 0, stamp: 0, gst: 0, dp: 0, total: 0 };
  if (seg === "NONE" || !(value > 0)) return zero;
  const r = RATES[seg];
  const buy = side === "BUY";

  const brokerage = r.brokerage(value);
  const stt = value * (buy ? r.sttBuy : r.sttSell);
  const txn = value * r.txn[exchangeOf(key)];
  const sebi = value * RATES.SEBI;
  const stamp = buy ? value * r.stampBuy : 0;
  const gst = (brokerage + txn + sebi) * RATES.GST;
  const dp = buy ? 0 : r.dpSell;

  const round = (n) => Math.round(n * 100) / 100;
  const out = { brokerage, stt, txn, sebi, stamp, gst, dp };
  Object.keys(out).forEach((k) => (out[k] = round(out[k])));
  out.total = round(Object.values(out).reduce((a, b) => a + b, 0));
  return out;
}

export const CHARGE_LABELS = [
  ["brokerage", "Brokerage"],
  ["stt", "STT"],
  ["txn", "Exchange txn"],
  ["sebi", "SEBI fee"],
  ["stamp", "Stamp duty"],
  ["gst", "GST (18%)"],
  ["dp", "DP charges"],
];
