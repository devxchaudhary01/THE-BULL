import axios from "axios";

/*
 * Market data via Yahoo Finance's public v8 chart endpoint.
 * NOTE: Yahoo's terms don't allow commercial redistribution. Before a paid/public
 * launch, swap this module for a licensed feed (NSE-authorised vendor or broker API) —
 * everything else talks to it only through getQuote() / getCandles().
 */

const yahoo = axios.create({
  baseURL: "https://query1.finance.yahoo.com/v8/finance/chart/",
  timeout: 8000,
  headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
});

const cache = new Map();
const MAX_CACHE = 2000;

export async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  const v = await fn();
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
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

export const getQuote = (symbol) =>
  cached(`q:${symbol}`, 4000, async () => ({ ...toQuote(await fetchChart(symbol, "5m", "1d")), symbol }));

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

export const INTERVAL_SEC = { "1m": 60, "2m": 120, "5m": 300, "15m": 900, "30m": 1800, "60m": 3600 };
export const ALLOWED_INTERVALS = new Set(["1m", "2m", "5m", "15m", "30m", "60m", "1d", "1wk", "1mo"]);
export const ALLOWED_RANGES = new Set(["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "max"]);

export function getCandles(symbol, interval, range, agg = 1) {
  return cached(`c:${symbol}:${interval}:${range}:${agg}`, 5000, async () => {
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
      quote: { ...toQuote(r), symbol },
      candles: aggregate(candles, agg, INTERVAL_SEC[interval], gmtoffset),
      gmtoffset,
    };
  });
}
