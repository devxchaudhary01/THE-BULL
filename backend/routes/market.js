import express from "express";
import { ALLOWED_INTERVALS, ALLOWED_RANGES, INTERVAL_SEC, getCandles, getQuote } from "../lib/yahoo.js";
import { optionCandles, optionQuote } from "../lib/optionsData.js";

const router = express.Router();
const SYMBOL_RE = /^(OPT:[A-Z0-9&-]{2,20}:\d{13}:\d+(\.\d+)?:(CE|PE)|[A-Z0-9^._&=-]{1,32})$/i;
const isOpt = (s) => s.startsWith("OPT:");
/** Quote for any symbol, including option keys. */
export const anyQuote = (s) => (isOpt(s) ? optionQuote(s) : getQuote(s));

// GET /api/market/quotes?symbols=^NSEI,RELIANCE.NS
router.get("/quotes", async (req, res) => {
  const symbols = String(req.query.symbols || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => SYMBOL_RE.test(s))
    .slice(0, 30);
  if (!symbols.length) return res.status(400).json({ message: "symbols required" });

  const results = await Promise.allSettled(symbols.map(anyQuote));
  res.json(
    results.map((r, i) =>
      r.status === "fulfilled" ? r.value : { symbol: symbols[i], error: r.reason?.message || "error" }
    )
  );
});

// GET /api/market/candles?symbol=^NSEI&interval=5m&range=5d&agg=1
router.get("/candles", async (req, res) => {
  const symbol = String(req.query.symbol || "^NSEI");
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ message: "invalid symbol" });
  const interval = ALLOWED_INTERVALS.has(req.query.interval) ? req.query.interval : "5m";
  const range = ALLOWED_RANGES.has(req.query.range) ? req.query.range : "1d";
  const agg = INTERVAL_SEC[interval] ? Math.min(Math.max(parseInt(req.query.agg, 10) || 1, 1), 12) : 1;
  try {
    res.json(await (isOpt(symbol) ? optionCandles(symbol, interval, range, agg) : getCandles(symbol, interval, range, agg)));
  } catch (error) {
    console.error("Yahoo candles error:", symbol, error.message);
    res.status(502).json({ message: "Market data error" });
  }
});

// Backwards-compatible: GET /api/market/indices
router.get("/indices", async (req, res) => {
  try {
    const [n, b] = await Promise.all(["^NSEI", "^NSEBANK"].map(getQuote));
    res.json({ nifty: n.price, bankNifty: b.price });
  } catch (error) {
    console.error("Yahoo API Error:", error.message);
    res.status(500).json({ message: "Market data error" });
  }
});

export default router;
