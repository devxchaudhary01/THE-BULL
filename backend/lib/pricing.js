// Server-side fill prices — the client never decides what price it gets.
import { optionQuote, resolveContract } from "./optionsData.js";
import { getQuote } from "./yahoo.js";

export const isOptionKey = (s) => s.startsWith("OPT:");

/** Live price for any holding key. */
export async function livePrice(symbol) {
  const q = isOptionKey(symbol) ? await optionQuote(symbol) : await getQuote(symbol);
  return q?.price;
}

/** Resolve a key to { price, inst? } for a fill, or throw a user-facing Error. */
export async function resolveFill(symbol, held) {
  if (!isOptionKey(symbol)) {
    const q = await getQuote(symbol);
    if (!(q?.price > 0)) throw new Error("Live price not available");
    return { price: q.price };
  }
  const { c, inst } = await resolveContract(symbol).catch(() => ({}));
  if (!c && !held) throw new Error("Option contract not listed");
  if (!held && Date.now() >= inst.expiry) throw new Error("This contract has expired");
  const q = await optionQuote(symbol);
  if (!(q?.price >= 0)) throw new Error("Option price not available");
  return { price: Math.max(q.price, 0.05), inst: held?.inst || inst };
}
