import axios from "axios";
import { totp } from "./totp.js";

/*
 * Angel One SmartAPI client (market data only — no orders are ever sent to the broker).
 * Configure in backend/.env:
 *   ANGEL_API_KEY       SmartAPI app key (falls back to API)
 *   ANGEL_CLIENT_CODE   Angel One client ID
 *   ANGEL_PIN           4-digit login PIN
 *   ANGEL_TOTP_SECRET   base32 secret shown when enabling TOTP on smartapi.angelone.in
 */

const http = axios.create({ baseURL: "https://apiconnect.angelone.in", timeout: 10000 });

const cfg = () => ({
  apiKey: process.env.ANGEL_API_KEY || process.env.API,
  client: process.env.ANGEL_CLIENT_CODE,
  pin: process.env.ANGEL_PIN,
  secret: process.env.ANGEL_TOTP_SECRET,
});

export const angelEnabled = () => {
  const c = cfg();
  return Boolean(c.apiKey && c.client && c.pin && c.secret) && !disabledUntil();
};

// After repeated login failures, back off so we don't hammer the API (and fall back to calculated data).
let failUntil = 0;
const disabledUntil = () => Date.now() < failUntil;

const headers = (jwt) => ({
  "Content-Type": "application/json",
  Accept: "application/json",
  "X-UserType": "USER",
  "X-SourceID": "WEB",
  "X-ClientLocalIP": "127.0.0.1",
  "X-ClientPublicIP": "127.0.0.1",
  "X-MACAddress": "00:00:00:00:00:00",
  "X-PrivateKey": cfg().apiKey,
  ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
});

let session = null; // { jwt, at }
let loggingIn = null;

async function login() {
  const c = cfg();
  const { data } = await http.post(
    "/rest/auth/angelbroking/user/v1/loginByPassword",
    { clientcode: c.client, password: c.pin, totp: totp(c.secret) },
    { headers: headers() }
  );
  if (!data?.status || !data.data?.jwtToken) {
    failUntil = Date.now() + 5 * 60_000;
    throw new Error(`Angel login failed: ${data?.message || "unknown"} (${data?.errorcode || ""})`);
  }
  session = { jwt: String(data.data.jwtToken).replace(/^Bearer\s+/i, ""), at: Date.now() };
  console.log("Angel One SmartAPI session started");
  return session;
}

async function getSession() {
  // Tokens are valid for the trading day; refresh every 6h to be safe.
  if (session && Date.now() - session.at < 6 * 3600 * 1000) return session;
  if (!loggingIn) loggingIn = login().finally(() => (loggingIn = null));
  return loggingIn;
}

const TOKEN_ERRORS = new Set(["AG8001", "AG8002", "AG8003", "AB1010"]);

async function call(path, body, retry = true) {
  const s = await getSession();
  try {
    const { data } = await http.post(path, body, { headers: headers(s.jwt) });
    if (data?.status === false) {
      if (retry && TOKEN_ERRORS.has(data.errorcode)) {
        session = null;
        return call(path, body, false);
      }
      throw new Error(`${data.message || "Angel API error"} (${data.errorcode || ""})`);
    }
    return data?.data;
  } catch (e) {
    if (retry && e.response?.status === 401) {
      session = null;
      return call(path, body, false);
    }
    throw e;
  }
}

/** FULL-mode quotes. tokens: { NFO: [..], NSE: [..] }. Returns Map token -> quote. */
export async function quotes(tokens) {
  const flat = Object.entries(tokens).flatMap(([ex, list]) => list.map((t) => [ex, String(t)]));
  const out = new Map();
  for (let i = 0; i < flat.length; i += 50) {
    const chunk = {};
    flat.slice(i, i + 50).forEach(([ex, t]) => (chunk[ex] ||= []).push(t));
    const data = await call("/rest/secure/angelbroking/market/v1/quote/", { mode: "FULL", exchangeTokens: chunk });
    (data?.fetched || []).forEach((q) => out.set(String(q.symbolToken), q));
  }
  return out;
}

/** Greeks + IV per strike for one underlying/expiry ("01DEC2026"). */
export async function optionGreeks(name, expiry) {
  const data = await call("/rest/secure/angelbroking/marketData/v1/optionGreek", { name, expirydate: expiry });
  return Array.isArray(data) ? data : [];
}

const IST = 5.5 * 3600 * 1000;
const fmtDate = (ms) => new Date(ms + IST).toISOString().slice(0, 16).replace("T", " ");

/** Historical candles -> [{time (epoch s), open, high, low, close, volume}] */
export async function candles(exchange, token, interval, fromMs, toMs = Date.now()) {
  const data = await call("/rest/secure/angelbroking/historical/v1/getCandleData", {
    exchange,
    symboltoken: String(token),
    interval,
    fromdate: fmtDate(fromMs),
    todate: fmtDate(toMs),
  });
  return (data || []).map(([t, o, h, l, c, v]) => ({
    time: Math.floor(new Date(t).getTime() / 1000),
    open: o,
    high: h,
    low: l,
    close: c,
    volume: v || 0,
  }));
}
