import axios from "axios";

/*
 * Angel One's public instrument master (no login needed): real F&O expiries
 * (holiday-adjusted), strikes, lot sizes and tokens. Refreshed every 6 hours.
 */

const MASTER_URL = "https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json";
const REFRESH_MS = 6 * 3600 * 1000;
const IST = 5.5 * 3600 * 1000;
const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

// Index underlyings: Angel name -> spot token + Yahoo symbol (charts) + strike step hint.
export const INDEX_INFO = {
  NIFTY: { label: "NIFTY 50", exch: "NSE", token: "99926000", yahoo: "^NSEI" },
  BANKNIFTY: { label: "BANK NIFTY", exch: "NSE", token: "99926009", yahoo: "^NSEBANK" },
  FINNIFTY: { label: "FIN NIFTY", exch: "NSE", token: "99926037", yahoo: "NIFTY_FIN_SERVICE.NS" },
  MIDCPNIFTY: { label: "MIDCAP NIFTY", exch: "NSE", token: "99926074", yahoo: "NIFTY_MID_SELECT.NS" },
  SENSEX: { label: "SENSEX", exch: "BSE", token: "99919000", yahoo: "^BSESN" },
};

/** "01DEC2026" -> epoch ms at 15:30 IST */
export function expiryToMs(s) {
  const d = Number(s.slice(0, 2)), m = MONTHS[s.slice(2, 5)], y = Number(s.slice(5));
  return Date.UTC(y, m, d, 15, 30) - IST;
}

/** epoch ms -> "01DEC2026" */
export function msToExpiry(ms) {
  const d = new Date(ms + IST);
  const mon = Object.keys(MONTHS)[d.getUTCMonth()];
  return `${String(d.getUTCDate()).padStart(2, "0")}${mon}${d.getUTCFullYear()}`;
}

let db = null;
let loadedAt = 0;
let loading = null;

function build(list) {
  const contracts = new Map(); // "NIFTY|ms|25600|CE" -> { token, exch, lot, tick, symbol }
  const expiries = new Map(); // name -> Set(ms)
  const strikes = new Map(); // "name|ms" -> Set(strike)
  const meta = new Map(); // name -> { lot, exch, kind }
  const equity = new Map(); // name -> NSE cash token

  for (const x of list) {
    if (x.exch_seg === "NSE" && x.symbol.endsWith("-EQ")) {
      equity.set(x.name, x.token);
      continue;
    }
    if (x.instrumenttype !== "OPTIDX" && x.instrumenttype !== "OPTSTK") continue;
    if (x.exch_seg !== "NFO" && x.exch_seg !== "BFO") continue;
    if (!x.name || (x.instrumenttype === "OPTIDX" && !INDEX_INFO[x.name])) continue;

    const ms = expiryToMs(x.expiry);
    if (ms < Date.now() - 86400000) continue;
    const strike = Number(x.strike) / 100;
    const right = x.symbol.slice(-2);
    if (right !== "CE" && right !== "PE") continue;
    const lot = Number(x.lotsize);

    contracts.set(`${x.name}|${ms}|${strike}|${right}`, {
      token: x.token,
      exch: x.exch_seg,
      lot,
      tick: Number(x.tick_size) / 100,
      symbol: x.symbol,
    });
    if (!expiries.has(x.name)) expiries.set(x.name, new Set());
    expiries.get(x.name).add(ms);
    const sk = `${x.name}|${ms}`;
    if (!strikes.has(sk)) strikes.set(sk, new Set());
    strikes.get(sk).add(strike);
    if (!meta.has(x.name)) meta.set(x.name, { lot, exch: x.exch_seg, kind: x.instrumenttype === "OPTIDX" ? "INDEX" : "STOCK" });
  }

  const underlyings = [...meta.entries()]
    .map(([name, m]) => {
      const idx = INDEX_INFO[name];
      return {
        id: name,
        label: idx?.label || name,
        kind: m.kind,
        lot: m.lot,
        exch: m.exch,
        spotSymbol: idx ? idx.yahoo : `${name}.NS`,
        spotExch: idx ? idx.exch : "NSE",
        spotToken: idx ? idx.token : equity.get(name),
      };
    })
    .sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "INDEX" ? -1 : 1));

  return {
    contracts,
    underlyings,
    expiries: (name) => [...(expiries.get(name) || [])].filter((ms) => ms > Date.now()).sort((a, b) => a - b),
    strikes: (name, ms) => [...(strikes.get(`${name}|${ms}`) || [])].sort((a, b) => a - b),
    contract: (name, ms, strike, right) => contracts.get(`${name}|${ms}|${strike}|${right}`),
    underlying: (name) => underlyings.find((u) => u.id === name),
  };
}

async function refresh() {
  const { data } = await axios.get(MASTER_URL, { timeout: 120000, maxContentLength: 200 * 1024 * 1024 });
  db = build(data);
  loadedAt = Date.now();
  console.log(`Instrument master loaded: ${db.contracts.size} option contracts, ${db.underlyings.length} underlyings`);
}

/** Resolves to the instrument DB (loads on first call; refreshes in the background). */
export async function instruments() {
  if (db && Date.now() - loadedAt < REFRESH_MS) return db;
  if (!loading) {
    loading = refresh()
      .catch((e) => {
        console.error("Instrument master load failed:", e.message);
        if (!db) throw e;
      })
      .finally(() => (loading = null));
  }
  if (db) return db; // serve stale while refreshing
  await loading;
  return db;
}
