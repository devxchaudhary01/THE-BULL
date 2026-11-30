import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useAuth } from "./AuthContext";
import { api, fmt, ticker } from "../lib/market";

/*
 * Paper-trading portfolio stored on the server. The browser only sends intent
 * (symbol / side / qty / order type); fills happen at the server's live price,
 * and the server-side order engine executes LIMIT / SL-M orders and Target /
 * Stop-loss exits even when this tab is closed. We poll to pick those up.
 */

const PortfolioContext = createContext(null);
const EMPTY = { cash: 0, capital: 0, deposited: 0, holdings: {}, pending: [], orders: [], ledger: [], realized: 0, charges: 0 };
const ENGINE_TYPES = { TARGET: "🎯 Target hit", STOPLOSS: "🛑 Stop-loss hit", SETTLEMENT: "Expiry settled", LIMIT: "Limit order filled", "SL-M": "SL-M order triggered" };

export function PortfolioProvider({ children }) {
  const { user } = useAuth();
  const [pf, setPf] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const lastOrder = useRef(null);

  const apply = useCallback((p, notify = false) => {
    const newest = p.orders?.[0]?.id ?? null;
    if (notify && lastOrder.current != null && newest !== lastOrder.current) {
      // Announce fills the engine made in the background.
      for (const o of p.orders) {
        if (o.id === lastOrder.current) break;
        if (o.status === "COMPLETE" && ENGINE_TYPES[o.type])
          toast.info(`${ENGINE_TYPES[o.type]}: ${o.side} ${o.qty} ${ticker(o.symbol)} @ ₹${fmt(o.price)}`);
        if (o.status === "REJECTED") toast.error(`Order rejected: ${ticker(o.symbol)} — ${o.note}`);
      }
    }
    lastOrder.current = newest;
    setPf(p);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    lastOrder.current = null;
    if (!user) {
      setPf(EMPTY);
      return;
    }
    const load = (notify) =>
      api("/portfolio")
        .then((p) => alive && (apply(p, notify), setLoaded(true)))
        .catch(() => alive && setLoaded(true));
    load(false);
    const id = setInterval(() => load(true), 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [user, apply]);

  const run = useCallback(
    async (path, method, body) => {
      try {
        const r = await api(path, { method, body: body ? JSON.stringify(body) : undefined });
        apply(r.portfolio || r);
        return { error: null, ...r };
      } catch (e) {
        return { error: e.message };
      }
    },
    [apply]
  );

  /** { symbol, side, qty, type: MARKET|LIMIT|SL-M, price?, trigger?, target?, stoploss? } */
  const placeOrder = useCallback(async (order) => {
    const r = await run("/portfolio/orders", "POST", order);
    return { error: r.error, status: r.fill?.status, price: r.fill?.price };
  }, [run]);

  const cancelOrder = useCallback((id) => run(`/portfolio/orders/${id}`, "DELETE"), [run]);
  const modifyOrder = useCallback((id, patch) => run(`/portfolio/orders/${id}`, "PATCH", patch), [run]);
  const setExits = useCallback((symbol, exits) => run("/portfolio/positions", "PATCH", { symbol, ...exits }), [run]);
  const moveFunds = useCallback((type, amount) => run("/portfolio/funds", "POST", { type, amount }), [run]);
  const reset = useCallback(() => run("/portfolio/reset", "POST"), [run]);

  return (
    <PortfolioContext.Provider value={{ pf, loaded, placeOrder, cancelOrder, modifyOrder, setExits, moveFunds, reset }}>
      {children}
    </PortfolioContext.Provider>
  );
}

export const usePortfolio = () => useContext(PortfolioContext);
