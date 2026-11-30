// Option chain, option quotes and option candles.
// Source: Angel One SmartAPI when configured (real LTP / OI / volume / Greeks),
// otherwise Black-Scholes on live spot — always with REAL expiries, strikes and
// lot sizes from the exchange instrument master.
import { blackScholes, historicalVol, parseOptionKey, smileIV } from "../../src/lib/options.js";
import * as angel from "./angel.js";
import { instruments, msToExpiry } from "./instruments.js";
import { cached, getCandles, getQuote } from "./yahoo.js";

const YEAR_MS = 365 * 86400000;

export async function getUnderlying(id) {
  const db = await instruments();
  const u = db.underlying(id);
  if (!u) throw new Error("Unknown underlying");
  return { db, u };
}

/** Live spot { price, prevClose, marketOpen }. Angel LTP if available, else Yahoo. */
async function spotOf(u) {
  const y = await getQuote(u.spotSymbol).catch(() => null);
  if (angel.angelEnabled() && u.spotToken) {
    try {
      const q = (await cached(`aq:${u.spotToken}`, 2000, () => angel.quotes({ [u.spotExch]: [u.spotToken] }))).get(String(u.spotToken));
      if (q?.ltp) return { price: q.ltp, prevClose: q.close, marketOpen: y?.marketOpen ?? true, source: "angel" };
    } catch (e) {
      console.error("Angel spot:", e.message);
    }
  }
  if (!y?.price) throw new Error("Spot price unavailable");
  return { price: y.price, prevClose: y.prevClose, marketOpen: y.marketOpen, source: "yahoo" };
}

/** Volatility for calculated mode: India VIX for NIFTY, 30-day historical vol otherwise. */
async function baseIV(u) {
  return cached(`iv:${u.id}`, 60000, async () => {
    const vix = (await getQuote("^INDIAVIX").catch(() => null))?.price;
    // Index IVs track India VIX closely (typical ratios); stocks use clipped 30-day historical vol.
    const INDEX_RATIO = { NIFTY: 1, BANKNIFTY: 0.95, FINNIFTY: 0.95, MIDCPNIFTY: 1.15, SENSEX: 0.95 };
    if (INDEX_RATIO[u.id] && vix) return (vix * INDEX_RATIO[u.id]) / 100;
    const daily = await getCandles(u.spotSymbol, "1d", "3mo").catch(() => null);
    const hv = historicalVol((daily?.candles || []).map((c) => c.close));
    const floor = vix ? (vix * 1.1) / 100 : 0.15;
    return hv ? Math.min(Math.max(hv, floor), 0.8) : floor * 1.3;
  });
}

function theo(spot, strike, expiry, iv, right, now = Date.now()) {
  if (now >= expiry) return right === "CE" ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
  const g = blackScholes(spot, strike, (expiry - now) / YEAR_MS, iv);
  const leg = right === "CE" ? g.call : g.put;
  return { price: Math.max(leg.price, 0.05), delta: leg.delta, theta: leg.theta, gamma: g.gamma, vega: g.vega };
}

/** Pick `width` strikes either side of spot. */
function nearStrikes(all, spot, width) {
  if (!all.length) return [];
  let i = all.findIndex((k) => k >= spot);
  if (i < 0) i = all.length - 1;
  return all.slice(Math.max(0, i - width), i + width);
}

/* ------------------------------ chain ------------------------------ */

export async function getChain(id, expiryMs, width = 20) {
  const { db, u } = await getUnderlying(id);
  const expiries = db.expiries(u.id);
  if (!expiries.length) throw new Error("No expiries");
  const expiry = expiries.includes(expiryMs) ? expiryMs : expiries[0];

  return cached(`chain:${u.id}:${expiry}:${width}`, 3000, async () => {
    const spot = await spotOf(u);
    const strikes = nearStrikes(db.strikes(u.id, expiry), spot.price, width);
    const step = strikes.length > 1 ? strikes[1] - strikes[0] : 0;
    const atm = strikes.reduce((b, k) => (Math.abs(k - spot.price) < Math.abs(b - spot.price) ? k : b), strikes[0]);
    const iv0 = await baseIV(u);
    const T = (expiry - Date.now()) / YEAR_MS;

    const legs = [];
    strikes.forEach((k) =>
      ["CE", "PE"].forEach((r) => {
        const c = db.contract(u.id, expiry, k, r);
        if (c) legs.push({ strike: k, right: r, ...c });
      })
    );

    let source = "calculated";
    let live = new Map();
    let greeks = new Map();
    if (angel.angelEnabled()) {
      try {
        const byEx = {};
        legs.forEach((l) => (byEx[l.exch] ||= []).push(l.token));
        live = await angel.quotes(byEx);
        source = "angel";
        const g = await angel.optionGreeks(u.id, msToExpiry(expiry)).catch(() => []);
        g.forEach((x) => greeks.set(`${Number(x.strikePrice)}|${x.optionType}`, x));
      } catch (e) {
        console.error("Angel chain:", e.message);
      }
    }

    const leg = (k, r) => {
      const c = db.contract(u.id, expiry, k, r);
      if (!c) return null;
      const key = `OPT:${u.id}:${expiry}:${k}:${r}`;
      const iv = smileIV(iv0, spot.price, k);
      const t = theo(spot.price, k, expiry, iv, r);
      const q = live.get(String(c.token));
      const g = greeks.get(`${k}|${r}`);
      if (q) {
        const bid = q.depth?.buy?.[0]?.price, ask = q.depth?.sell?.[0]?.price;
        return {
          key,
          ltp: q.ltp,
          chg: q.netChange,
          chgPct: q.percentChange,
          oi: q.opnInterest,
          vol: q.tradeVolume,
          bid: bid || null,
          ask: ask || null,
          iv: g ? Number(g.impliedVolatility) / 100 : null,
          delta: g ? Number(g.delta) : t.delta,
          theta: g ? Number(g.theta) : t.theta,
          gamma: g ? Number(g.gamma) : t.gamma,
          vega: g ? Number(g.vega) : t.vega,
        };
      }
      const prevT = theo(spot.prevClose || spot.price, k, expiry + 86400000, iv, r);
      return {
        key,
        ltp: t.price,
        chg: t.price - prevT.price,
        chgPct: prevT.price ? ((t.price - prevT.price) / prevT.price) * 100 : 0,
        oi: null,
        vol: null,
        bid: null,
        ask: null,
        iv,
        delta: t.delta,
        theta: t.theta,
        gamma: t.gamma,
        vega: t.vega,
      };
    };

    const rows = strikes.map((k) => ({ strike: k, ce: leg(k, "CE"), pe: leg(k, "PE") }));

    // PCR + max pain need open interest (real data only).
    let pcr = null, maxPain = null;
    const ceOI = rows.reduce((a, r) => a + (r.ce?.oi || 0), 0);
    const peOI = rows.reduce((a, r) => a + (r.pe?.oi || 0), 0);
    if (ceOI > 0) {
      pcr = peOI / ceOI;
      let best = Infinity;
      for (const s of strikes) {
        const pain = rows.reduce(
          (a, r) => a + (r.ce?.oi || 0) * Math.max(s - r.strike, 0) + (r.pe?.oi || 0) * Math.max(r.strike - s, 0),
          0
        );
        if (pain < best) (best = pain), (maxPain = s);
      }
    }

    const atmRow = rows.find((r) => r.strike === atm);
    const atmIV = atmRow?.ce?.iv ?? iv0;
    return {
      underlying: { id: u.id, label: u.label, lot: u.lot, kind: u.kind, spotSymbol: u.spotSymbol, exch: u.exch },
      spot: spot.price,
      prevClose: spot.prevClose,
      marketOpen: spot.marketOpen,
      expiry,
      expiries,
      step,
      atm,
      T,
      source,
      pcr,
      maxPain,
      atmIV,
      straddle: atmRow ? (atmRow.ce?.ltp || 0) + (atmRow.pe?.ltp || 0) : null,
      rows,
      time: Date.now(),
    };
  });
}

/* --------------------------- single option --------------------------- */

/** Resolve "OPT:NIFTY:ms:strike:CE" to its contract + underlying. Throws if not listed. */
export async function resolveContract(key) {
  const { u: uid, expiry, strike, right } = parseOptionKey(key);
  const { db, u } = await getUnderlying(uid);
  const c = db.contract(u.id, expiry, strike, right);
  return { u, c, expiry, strike, right, inst: { type: "OPT", u: u.id, spotSymbol: u.spotSymbol, expiry, strike, right, lot: c?.lot || u.lot } };
}

/** Quote for an option key, in the same shape as stock quotes. */
export async function optionQuote(key) {
  return cached(`oq:${key}`, 2500, async () => {
    const { u, c, expiry, strike, right, inst } = await resolveContract(key);
    const spot = await spotOf(u);
    const base = {
      symbol: key,
      name: `${u.label} ${right === "CE" ? "Call" : "Put"} · lot ${inst.lot}`,
      exchange: c?.exch || u.exch,
      currency: "INR",
      marketOpen: spot.marketOpen,
      lot: inst.lot,
      inst,
      spot: spot.price,
      expired: Date.now() >= expiry,
    };

    if (Date.now() >= expiry) {
      const intrinsic = right === "CE" ? Math.max(spot.price - strike, 0) : Math.max(strike - spot.price, 0);
      return { ...base, price: intrinsic, prevClose: intrinsic, change: 0, changePercent: 0, source: "settlement" };
    }

    if (c && angel.angelEnabled()) {
      try {
        const q = (await angel.quotes({ [c.exch]: [c.token] })).get(String(c.token));
        if (q?.ltp != null)
          return {
            ...base,
            price: q.ltp,
            prevClose: q.close,
            change: q.netChange,
            changePercent: q.percentChange,
            dayHigh: q.high,
            dayLow: q.low,
            volume: q.tradeVolume,
            oi: q.opnInterest,
            source: "angel",
          };
      } catch (e) {
        console.error("Angel option quote:", e.message);
      }
    }

    if (!c) throw new Error("Contract not listed");
    const iv = smileIV(await baseIV(u), spot.price, strike);
    const t = theo(spot.price, strike, expiry, iv, right);
    const p = theo(spot.prevClose || spot.price, strike, expiry + 86400000, iv, right);
    return {
      ...base,
      price: t.price,
      prevClose: p.price,
      change: t.price - p.price,
      changePercent: p.price ? ((t.price - p.price) / p.price) * 100 : 0,
      source: "calculated",
    };
  });
}

/* ------------------------------ candles ------------------------------ */

const ANGEL_INTERVAL = {
  "1m:1": ["ONE_MINUTE", 7],
  "1m:3": ["THREE_MINUTE", 15],
  "5m:1": ["FIVE_MINUTE", 30],
  "5m:2": ["TEN_MINUTE", 30],
  "15m:1": ["FIFTEEN_MINUTE", 60],
  "30m:1": ["THIRTY_MINUTE", 90],
  "60m:1": ["ONE_HOUR", 180],
  "60m:4": ["ONE_HOUR", 365],
  "1d:1": ["ONE_DAY", 730],
  "1wk:1": ["ONE_DAY", 1500],
  "1mo:1": ["ONE_DAY", 1500],
};

function merge(candles, n) {
  if (n <= 1) return candles;
  const out = [];
  for (let i = 0; i < candles.length; i += n) {
    const g = candles.slice(i, i + n);
    out.push({
      time: g[0].time,
      open: g[0].open,
      high: Math.max(...g.map((c) => c.high)),
      low: Math.min(...g.map((c) => c.low)),
      close: g.at(-1).close,
      volume: g.reduce((a, c) => a + c.volume, 0),
    });
  }
  return out;
}

/** Candles for an option. Real (Angel) when possible, else premium re-priced from the underlying's candles. */
export async function optionCandles(key, interval, range, agg = 1) {
  return cached(`oc:${key}:${interval}:${range}:${agg}`, 5000, async () => {
    const { u, c, expiry, strike, right } = await resolveContract(key);
    const quote = await optionQuote(key);

    if (c && angel.angelEnabled()) {
      const spec = ANGEL_INTERVAL[`${interval}:${agg}`] || ANGEL_INTERVAL["5m:1"];
      try {
        let rows = await angel.candles(c.exch, c.token, spec[0], Date.now() - spec[1] * 86400000);
        if (interval === "60m" && agg === 4) rows = merge(rows, 4);
        if (rows.length) return { quote, candles: rows, gmtoffset: 19800, source: "angel" };
      } catch (e) {
        console.error("Angel candles:", e.message);
      }
    }

    // Calculated: map each underlying candle through Black-Scholes at that moment.
    const base = await getCandles(u.spotSymbol, interval, range, agg);
    const iv = smileIV(await baseIV(u), base.quote.price, strike);
    const px = (s, tSec) => {
      const v = theo(s, strike, expiry, iv, right, tSec * 1000);
      return typeof v === "number" ? v : v.price;
    };
    const candles = base.candles
      .filter((k) => k.time * 1000 < expiry)
      .map((k) => {
        const a = px(k.open, k.time), b = px(k.high, k.time), l = px(k.low, k.time), z = px(k.close, k.time);
        return { time: k.time, open: a, high: Math.max(a, b, l, z), low: Math.min(a, b, l, z), close: z, volume: 0 };
      });
    return { quote, candles, gmtoffset: base.gmtoffset, source: "calculated" };
  });
}
