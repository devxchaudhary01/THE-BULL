const express = require("express");
const axios = require("axios");

const router = express.Router();

/*
 * Real-time market data via Yahoo Finance's public v8 chart endpoint.
 * (The old v7/quote endpoint now returns 401 without a crumb/cookie.)
 * Responses are cached briefly so many browser polls don't hammer Yahoo.
 */

const yahoo = axios.create({
  baseURL: "https://query1.finance.yahoo.com/v8/finance/chart/",
  timeout: 8000,
  headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
});

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}

async function fetchChart(symbol, interval, range) {
  const { data } = await yahoo.get(encodeURIComponent(symbol), {
    params: { interval, range, includePrePost: false },
  });
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(data?.chart?.error?.description || "No data");
  return result;
}

function toQuote(result) {
  const m = result.meta;
  const prev = m.chartPreviousClose ?? m.previousClose;
  const price = m.regularMarketPrice;
  const now = Math.floor(Date.now() / 1000);
  const reg = m.currentTradingPeriod?.regular;
  const closes = (result.indicators?.quote?.[0]?.close || []).filter((v) => v != null);
  return {
    symbol: m.symbol,
    name: m.shortName || m.longName || m.symbol,
    exchange: m.fullExchangeName,
    currency: m.currency,
    price,
    prevClose: prev,
    change: price - prev,
    changePercent: prev ? ((price - prev) / prev) * 100 : 0,
    dayHigh: m.regularMarketDayHigh,
    dayLow: m.regularMarketDayLow,
    volume: m.regularMarketVolume,
    high52: m.fiftyTwoWeekHigh,
    low52: m.fiftyTwoWeekLow,
    time: m.regularMarketTime,
    marketOpen: reg ? now >= reg.start && now < reg.end : false,
    spark: closes.slice(-60),
  };
}

// GET /api/market/quotes?symbols=^NSEI,RELIANCE.NS
router.get("/quotes", async (req, res) => {
  const symbols = String(req.query.symbols || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  if (!symbols.length) return res.status(400).json({ message: "symbols required" });

  const results = await Promise.allSettled(
    symbols.map((s) => cached(`q:${s}`, 4000, async () => toQuote(await fetchChart(s, "5m", "1d"))))
  );
  res.json(
    results.map((r, i) =>
      r.status === "fulfilled" ? { ...r.value, symbol: symbols[i] } : { symbol: symbols[i], error: r.reason?.message || "error" }
    )
  );
});

// GET /api/market/candles?symbol=^NSEI&interval=5m&range=5d
const ALLOWED_INTERVALS = new Set(["1m", "2m", "5m", "15m", "30m", "60m", "1d", "1wk", "1mo"]);
const ALLOWED_RANGES = new Set(["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "max"]);

/*
 * Merge `agg` consecutive candles into one (for 3m, 10m, 4H which Yahoo doesn't serve).
 * Buckets restart each trading day so they stay aligned to the session open (09:15 IST).
 */
function aggregate(candles, agg, intervalSec, gmtoffset) {
  if (agg <= 1) return candles;
  const period = agg * intervalSec;
  const out = [];
  let dayFirst = null, day = null, cur = null, curKey = null;
  for (const c of candles) {
    const d = Math.floor((c.time + gmtoffset) / 86400);
    if (d !== day) { day = d; dayFirst = c.time; }
    const key = `${d}:${Math.floor((c.time - dayFirst) / period)}`;
    if (key !== curKey) {
      if (cur) out.push(cur);
      curKey = key;
      cur = { ...c };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const INTERVAL_SEC = { "1m": 60, "2m": 120, "5m": 300, "15m": 900, "30m": 1800, "60m": 3600 };

router.get("/candles", async (req, res) => {
  const symbol = String(req.query.symbol || "^NSEI");
  const interval = ALLOWED_INTERVALS.has(req.query.interval) ? req.query.interval : "5m";
  const range = ALLOWED_RANGES.has(req.query.range) ? req.query.range : "1d";
  const agg = INTERVAL_SEC[interval] ? Math.min(Math.max(parseInt(req.query.agg, 10) || 1, 1), 12) : 1;
  try {
    const out = await cached(`c:${symbol}:${interval}:${range}:${agg}`, 5000, async () => {
      const r = await fetchChart(symbol, interval, range);
      const q = r.indicators?.quote?.[0] || {};
      const candles = [];
      (r.timestamp || []).forEach((t, i) => {
        const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
        if ([o, h, l, c].some((v) => v == null)) return;
        candles.push({ time: t, open: o, high: h, low: l, close: c, volume: q.volume?.[i] || 0 });
      });
      const gmtoffset = r.meta.gmtoffset || 0;
      return {
        quote: toQuote(r),
        candles: aggregate(candles, agg, INTERVAL_SEC[interval], gmtoffset),
        gmtoffset,
      };
    });
    res.json(out);
  } catch (error) {
    console.error("Yahoo candles error:", symbol, error.message);
    res.status(502).json({ message: "Market data error" });
  }
});

// Backwards-compatible: GET /api/market/indices
router.get("/indices", async (req, res) => {
  try {
    const [n, b] = await Promise.all(
      ["^NSEI", "^NSEBANK"].map((s) => cached(`q:${s}`, 4000, async () => toQuote(await fetchChart(s, "5m", "1d"))))
    );
    res.json({ nifty: n.price, bankNifty: b.price });
  } catch (error) {
    console.error("Yahoo API Error:", error.message);
    res.status(500).json({ message: "Market data error" });
  }
});

module.exports = router;
