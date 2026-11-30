import { calcCharges } from "../../src/lib/charges.js";

const isCrypto = (s) => /-(INR|USD)$/.test(s);
const r4 = (n) => Math.round(n * 10000) / 10000;
export const normQty = (symbol, qty) => (isCrypto(symbol) ? r4(Number(qty)) : Math.floor(Number(qty)));
let seq = 0;
export const newId = () => Date.now() * 100 + (seq++ % 100);

function log(pf, o) {
  pf.orders.unshift({ id: newId(), time: new Date(), status: "COMPLETE", ...o });
  if (pf.orders.length > 500) pf.orders.splice(500);
}

/** Record a cancelled / rejected order in history. */
export const logOrder = log;

/**
 * Fill an order against a Portfolio document (mutates it). Long-only:
 * BUY opens/adds, SELL closes. Returns an error message or null.
 * `bracket` = { target, stoploss } to attach to the position after a BUY.
 */
export function applyFill(pf, { symbol, side, qty, price, inst, type = "MARKET", note, bracket }) {
  const q = normQty(symbol, qty);
  if (!(q > 0) || q > 1e7) return "Enter a valid quantity";
  if (!(price > 0) && !(type === "SETTLEMENT" && price >= 0)) return "Live price not available yet";

  const idx = pf.holdings.findIndex((h) => h.symbol === symbol);
  const held = idx >= 0 ? pf.holdings[idx] : null;
  const contract = inst || held?.inst;
  if (contract?.lot && q % contract.lot !== 0) return `Quantity must be a multiple of lot size ${contract.lot}`;

  const value = q * price;
  const charges = calcCharges({ key: symbol, side, value });

  if (side === "BUY" && value + charges.total > pf.cash + 1e-6)
    return `Insufficient funds — need ₹${(value + charges.total).toFixed(2)} incl. charges`;
  if (side === "SELL" && (!held || held.qty + 1e-9 < q))
    return contract ? "Option writing isn't supported — you can only sell what you hold" : `You hold only ${held?.qty || 0} qty`;

  let realized = 0;
  if (side === "BUY") {
    const prevQty = held?.qty || 0;
    const newQty = prevQty + q;
    const next = {
      symbol,
      qty: newQty,
      avg: (prevQty * (held?.avg || 0) + value) / newQty,
      inst: contract || undefined,
      target: bracket?.target ?? held?.target ?? null,
      stoploss: bracket?.stoploss ?? held?.stoploss ?? null,
      openedAt: held?.openedAt || new Date(),
    };
    if (held) pf.holdings.set(idx, next);
    else pf.holdings.push(next);
    pf.cash -= value + charges.total;
  } else {
    realized = (price - held.avg) * q;
    const left = r4(held.qty - q);
    if (left > 0) pf.holdings.set(idx, { ...held.toObject(), qty: left });
    else pf.holdings.splice(idx, 1);
    pf.cash += value - charges.total;
    // Selling the whole position cancels any pending SELL orders for it.
    if (left <= 0) pf.pending = pf.pending.filter((p) => !(p.symbol === symbol && p.side === "SELL"));
  }

  pf.realized += realized;
  pf.charges += charges.total;
  log(pf, { symbol, side, type, note, qty: q, price, realized, charges: charges.total });
  return null;
}

/** Validate bracket legs for a long position entered around `ref`. */
export function checkBracket(ref, target, stoploss) {
  if (target != null && !(target > ref)) return "Target must be above the entry price";
  if (stoploss != null && !(stoploss > 0 && stoploss < ref)) return "Stop-loss must be below the entry price";
  return null;
}

/**
 * Decide whether a pending order / position trigger fires at `ltp`.
 * Returns { fire: bool, price }.
 */
export function pendingFires(p, ltp) {
  if (p.type === "LIMIT") {
    if (p.side === "BUY" && ltp <= p.price) return { fire: true, price: ltp };
    if (p.side === "SELL" && ltp >= p.price) return { fire: true, price: ltp };
  } else if (p.type === "SL-M") {
    if (p.side === "BUY" && ltp >= p.trigger) return { fire: true, price: ltp };
    if (p.side === "SELL" && ltp <= p.trigger) return { fire: true, price: ltp };
  }
  return { fire: false };
}
