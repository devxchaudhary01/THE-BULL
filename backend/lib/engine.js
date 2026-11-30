import mongoose from "mongoose";
import Portfolio from "../models/Portfolio.js";
import { applyFill, logOrder, pendingFires } from "./orders.js";
import { livePrice } from "./pricing.js";

/*
 * Server-side order engine: every few seconds it checks live prices and
 *  - fills pending LIMIT / SL-M orders,
 *  - exits positions whose Target or Stop-loss is hit (OCO — one cancels the other),
 *  - settles expired option positions at intrinsic value.
 * Runs on the server, so orders execute even when the user's browser is closed.
 * (On Cloud Run use --min-instances 1 and --no-cpu-throttling so it keeps running.)
 */

const TICK_MS = 3000;
let running = false;

async function tick() {
  if (running || mongoose.connection.readyState !== 1) return;
  running = true;
  try {
    const now = Date.now();
    const pfs = await Portfolio.find({
      $or: [
        { "pending.0": { $exists: true } },
        { "holdings.target": { $ne: null } },
        { "holdings.stoploss": { $ne: null } },
        { "holdings.inst.expiry": { $lt: now } },
      ],
    }).limit(5000);
    if (!pfs.length) return;

    const symbols = new Set();
    pfs.forEach((pf) => {
      pf.pending.forEach((p) => symbols.add(p.symbol));
      pf.holdings.forEach((h) => (h.target != null || h.stoploss != null || h.inst?.expiry < now) && symbols.add(h.symbol));
    });
    const prices = {};
    await Promise.all(
      [...symbols].map(async (s) => {
        prices[s] = await livePrice(s).catch(() => null);
      })
    );

    for (const pf of pfs) {
      let changed = false;

      // 1. Position exits: expiry settlement, then stop-loss / target.
      for (const h of [...pf.holdings]) {
        const ltp = prices[h.symbol];
        if (ltp == null) continue;
        let type = null, note = null;
        if (h.inst?.expiry && now >= h.inst.expiry) (type = "SETTLEMENT"), (note = "Expired — settled at intrinsic value");
        else if (h.stoploss != null && ltp <= h.stoploss) (type = "STOPLOSS"), (note = `Stop-loss hit @ ${h.stoploss}`);
        else if (h.target != null && ltp >= h.target) (type = "TARGET"), (note = `Target hit @ ${h.target}`);
        if (!type) continue;
        const err = applyFill(pf, { symbol: h.symbol, side: "SELL", qty: h.qty, price: ltp, type, note });
        if (!err) changed = true;
      }

      // 2. Pending orders.
      for (const p of [...pf.pending]) {
        const ltp = prices[p.symbol];
        if (ltp == null) continue;
        if (p.inst?.expiry && now >= p.inst.expiry) {
          pf.pending = pf.pending.filter((x) => x.id !== p.id);
          logOrder(pf, { symbol: p.symbol, side: p.side, type: p.type, qty: p.qty, price: p.price ?? p.trigger, status: "CANCELLED", note: "Contract expired" });
          changed = true;
          continue;
        }
        const { fire, price } = pendingFires(p, ltp);
        if (!fire) continue;
        pf.pending = pf.pending.filter((x) => x.id !== p.id);
        const bracket = p.side === "BUY" && (p.target != null || p.stoploss != null) ? { target: p.target ?? null, stoploss: p.stoploss ?? null } : null;
        const err = applyFill(pf, {
          symbol: p.symbol,
          side: p.side,
          qty: p.qty,
          price,
          inst: p.inst,
          type: p.type,
          note: p.type === "LIMIT" ? `Limit @ ${p.price}` : `Triggered @ ${p.trigger}`,
          bracket,
        });
        if (err) logOrder(pf, { symbol: p.symbol, side: p.side, type: p.type, qty: p.qty, price, status: "REJECTED", note: err });
        changed = true;
      }

      if (changed) {
        try {
          await pf.save();
        } catch (e) {
          if (!(e instanceof mongoose.Error.VersionError)) console.error("engine save:", e.message);
          // VersionError: user changed the portfolio meanwhile — re-evaluated next tick.
        }
      }
    }
  } catch (e) {
    console.error("engine:", e.message);
  } finally {
    running = false;
  }
}

export function startEngine() {
  setInterval(tick, TICK_MS);
  console.log("Order engine started");
}
