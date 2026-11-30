import express from "express";
import mongoose from "mongoose";
import Portfolio, { START_CASH } from "../models/Portfolio.js";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { applyFill, checkBracket, logOrder, newId, normQty, pendingFires } from "../lib/orders.js";
import { isOptionKey, livePrice, resolveFill } from "../lib/pricing.js";
import { cached } from "../lib/yahoo.js";

const router = express.Router();
const SYMBOL_RE = /^(OPT:[A-Z0-9&-]{2,20}:\d{13}:\d+(\.\d+)?:(CE|PE)|[A-Z0-9^._&=-]{1,32})$/i;
const MAX_DEPOSIT = 900000; // virtual top-ups capped at ₹9L on top of the ₹1L start
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

async function getPortfolio(userId) {
  return (
    (await Portfolio.findOne({ user: userId })) ||
    Portfolio.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId, cash: START_CASH } }, { upsert: true, new: true })
  );
}

/** Load → mutate → save with optimistic-concurrency retries. `fn` returns an error string or null. */
async function mutate(userId, fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const pf = await getPortfolio(userId);
    const err = await fn(pf);
    if (err) return { error: err };
    try {
      await pf.save();
      return { pf };
    } catch (e) {
      if (e instanceof mongoose.Error.VersionError) continue;
      throw e;
    }
  }
  return { error: "Too many simultaneous changes, try again" };
}

const send = (res, r, extra = {}) =>
  r.error ? res.status(400).json({ msg: r.error }) : res.json({ portfolio: r.pf.toClient(), ...extra });

/* GET /api/portfolio */
router.get("/", requireAuth, async (req, res) => {
  res.json((await getPortfolio(req.userId)).toClient());
});

/*
 * POST /api/portfolio/orders
 * { symbol, side, qty, type: MARKET|LIMIT|SL-M, price?, trigger?, target?, stoploss? }
 * MARKET fills now at the server's live price. LIMIT fills now if marketable, else waits.
 * SL-M waits for the trigger. target/stoploss (BUY only) attach to the position once filled.
 */
router.post("/orders", requireAuth, async (req, res) => {
  const symbol = String(req.body.symbol || "");
  const side = ["BUY", "SELL"].includes(req.body.side) ? req.body.side : null;
  const type = ["MARKET", "LIMIT", "SL-M"].includes(req.body.type) ? req.body.type : "MARKET";
  if (!SYMBOL_RE.test(symbol) || !side) return res.status(400).json({ msg: "Invalid order" });
  const price = num(req.body.price), trigger = num(req.body.trigger);
  const target = side === "BUY" ? num(req.body.target) : null;
  const stoploss = side === "BUY" ? num(req.body.stoploss) : null;
  let fillInfo = null;

  try {
    const r = await mutate(req.userId, async (pf) => {
      const held = pf.holdings.find((h) => h.symbol === symbol);
      const fill = await resolveFill(symbol, held);
      const qty = normQty(symbol, req.body.qty);
      const lot = fill.inst?.lot;
      if (!(qty > 0)) return "Enter a valid quantity";
      if (lot && qty % lot) return `Quantity must be a multiple of lot size ${lot}`;
      if (side === "SELL" && (!held || held.qty < qty))
        return fill.inst ? "Option writing isn't supported — you can only sell what you hold" : `You hold only ${held?.qty || 0} qty`;

      const ref = type === "LIMIT" ? price : type === "SL-M" ? trigger : fill.price;
      if (type === "LIMIT" && !(price > 0)) return "Enter a limit price";
      if (type === "SL-M") {
        if (!(trigger > 0)) return "Enter a trigger price";
        if (side === "BUY" && trigger <= fill.price) return `Buy SL-M trigger must be above LTP (${fill.price.toFixed(2)})`;
        if (side === "SELL" && trigger >= fill.price) return `Sell SL-M trigger must be below LTP (${fill.price.toFixed(2)})`;
      }
      const bErr = checkBracket(ref, target, stoploss);
      if (bErr) return bErr;
      const bracket = target != null || stoploss != null ? { target, stoploss } : null;

      const pending = { id: newId(), time: new Date(), symbol, side, type, qty, price, trigger, target, stoploss, inst: fill.inst };
      const marketable = type === "MARKET" || (type === "LIMIT" && pendingFires(pending, fill.price).fire);
      if (marketable) {
        fillInfo = { status: "COMPLETE", price: fill.price };
        return applyFill(pf, {
          symbol, side, qty, price: fill.price, inst: fill.inst, type,
          note: type === "LIMIT" ? `Limit @ ${price}` : undefined,
          bracket,
        });
      }
      if (pf.pending.length >= 50) return "Max 50 open orders";
      pf.pending.push(pending);
      fillInfo = { status: "OPEN" };
      return null;
    });
    send(res, r, { fill: fillInfo });
  } catch (e) {
    res.status(400).json({ msg: e.message || "Order failed" });
  }
});

/* PATCH /api/portfolio/orders/:id { qty?, price?, trigger?, target?, stoploss? } — modify an open order */
router.patch("/orders/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const r = await mutate(req.userId, async (pf) => {
    const i = pf.pending.findIndex((p) => p.id === id);
    if (i < 0) return "Order not found (it may have executed)";
    const p = pf.pending[i].toObject();
    if (req.body.qty !== undefined) p.qty = normQty(p.symbol, req.body.qty);
    if (req.body.price !== undefined) p.price = num(req.body.price);
    if (req.body.trigger !== undefined) p.trigger = num(req.body.trigger);
    if (req.body.target !== undefined) p.target = num(req.body.target);
    if (req.body.stoploss !== undefined) p.stoploss = num(req.body.stoploss);
    if (!(p.qty > 0) || (p.inst?.lot && p.qty % p.inst.lot)) return "Invalid quantity";
    if (p.type === "LIMIT" && !(p.price > 0)) return "Invalid limit price";
    if (p.type === "SL-M" && !(p.trigger > 0)) return "Invalid trigger price";
    const bErr = p.side === "BUY" ? checkBracket(p.type === "LIMIT" ? p.price : p.trigger, p.target, p.stoploss) : null;
    if (bErr) return bErr;
    pf.pending.set(i, p);
    return null;
  });
  send(res, r);
});

/* DELETE /api/portfolio/orders/:id — cancel an open order */
router.delete("/orders/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const r = await mutate(req.userId, async (pf) => {
    const p = pf.pending.find((x) => x.id === id);
    if (!p) return "Order not found (it may have executed)";
    pf.pending = pf.pending.filter((x) => x.id !== id);
    logOrder(pf, { symbol: p.symbol, side: p.side, type: p.type, qty: p.qty, price: p.price ?? p.trigger, status: "CANCELLED", note: "Cancelled by you" });
    return null;
  });
  send(res, r);
});

/* PATCH /api/portfolio/positions { symbol, target, stoploss } — set / clear exits (null clears) */
router.patch("/positions", requireAuth, async (req, res) => {
  const symbol = String(req.body.symbol || "");
  const r = await mutate(req.userId, async (pf) => {
    const i = pf.holdings.findIndex((h) => h.symbol === symbol);
    if (i < 0) return "Position not found";
    const h = pf.holdings[i].toObject();
    const ltp = await livePrice(symbol).catch(() => null);
    if (req.body.target !== undefined) h.target = num(req.body.target);
    if (req.body.stoploss !== undefined) h.stoploss = num(req.body.stoploss);
    if (ltp != null) {
      if (h.target != null && !(h.target > ltp)) return `Target must be above LTP (${ltp.toFixed(2)})`;
      if (h.stoploss != null && !(h.stoploss < ltp && h.stoploss > 0)) return `Stop-loss must be below LTP (${ltp.toFixed(2)})`;
    }
    pf.holdings.set(i, h);
    return null;
  });
  send(res, r);
});

/* POST /api/portfolio/funds { type: ADD|WITHDRAW, amount } — virtual funds */
router.post("/funds", requireAuth, async (req, res) => {
  const amount = Math.round(Number(req.body.amount) * 100) / 100;
  const type = req.body.type === "WITHDRAW" ? "WITHDRAW" : "ADD";
  if (!(amount >= 100) || amount > 1000000) return res.status(400).json({ msg: "Amount must be between ₹100 and ₹10,00,000" });
  const r = await mutate(req.userId, async (pf) => {
    if (type === "ADD") {
      if ((pf.deposited || 0) + amount > MAX_DEPOSIT) return `You can add up to ₹${(MAX_DEPOSIT - (pf.deposited || 0)).toLocaleString("en-IN")} more`;
      pf.cash += amount;
      pf.deposited = (pf.deposited || 0) + amount;
    } else {
      if (amount > pf.cash) return "Amount exceeds available cash";
      pf.cash -= amount;
      pf.deposited = (pf.deposited || 0) - amount;
    }
    pf.ledger.unshift({ time: new Date(), type, amount, balance: pf.cash, note: type === "ADD" ? "Virtual funds added" : "Virtual funds withdrawn" });
    if (pf.ledger.length > 200) pf.ledger.splice(200);
    return null;
  });
  send(res, r);
});

/* POST /api/portfolio/reset */
router.post("/reset", requireAuth, async (req, res) => {
  const pf = await Portfolio.findOneAndUpdate(
    { user: req.userId },
    { $set: { cash: START_CASH, deposited: 0, realized: 0, charges: 0, holdings: [], pending: [], orders: [], ledger: [] } },
    { upsert: true, new: true }
  );
  res.json(pf.toClient());
});

/* GET /api/portfolio/leaderboard — top paper traders by return on capital (cached 60s) */
router.get("/leaderboard", async (req, res) => {
  try {
    const board = await cached("leaderboard", 60000, async () => {
      const pfs = await Portfolio.find({ "orders.0": { $exists: true } })
        .select("user cash deposited holdings orders")
        .limit(1000)
        .lean();

      const symbols = new Set();
      pfs.forEach((p) => p.holdings.forEach((h) => symbols.add(h.symbol)));
      const prices = {};
      await Promise.all(
        [...symbols].map(async (s) => {
          prices[s] = await livePrice(s).catch(() => null);
        })
      );

      const rows = pfs.map((p) => {
        const capital = START_CASH + (p.deposited || 0);
        const value = p.cash + p.holdings.reduce((sum, h) => sum + h.qty * (prices[h.symbol] ?? h.avg), 0);
        return {
          user: p.user,
          value,
          pnl: value - capital,
          returnPct: ((value - capital) / capital) * 100,
          trades: p.orders.filter((o) => (o.status || "COMPLETE") === "COMPLETE").length,
        };
      });
      rows.sort((a, b) => b.returnPct - a.returnPct);
      const top = rows.slice(0, 50);
      const users = await User.find({ _id: { $in: top.map((r) => r.user) } }).select("name").lean();
      const names = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
      return top.map((r, i) => ({
        rank: i + 1,
        name: (names[String(r.user)] || "Trader").replace(/^(\S+)\s+(\S).*$/, "$1 $2."),
        value: r.value,
        pnl: r.pnl,
        returnPct: r.returnPct,
        trades: r.trades,
      }));
    });
    res.json(board);
  } catch (e) {
    console.error("leaderboard:", e.message);
    res.status(500).json({ msg: "Leaderboard unavailable" });
  }
});

export { isOptionKey };
export default router;
