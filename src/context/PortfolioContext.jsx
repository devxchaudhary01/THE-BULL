import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { isCrypto } from "../lib/market";
import { calcCharges } from "../lib/charges";

/*
 * Paper-trading portfolio, filled at the live market price.
 * Stored in localStorage per user (backend has no orders API yet).
 */

const PortfolioContext = createContext(null);
const START_CASH = 100000;

const fresh = (cash = START_CASH) => ({ cash, holdings: {}, orders: [], realized: 0, charges: 0 });

function load(key, cash) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fresh(cash);
  } catch {
    return fresh(cash);
  }
}

export function PortfolioProvider({ children }) {
  const { user } = useAuth();
  const key = `bull:portfolio:${user?.email || user?.name || "guest"}`;
  const startCash = user?.balance ?? START_CASH;
  const [store, setStore] = useState(() => ({ key, data: load(key, startCash) }));

  // Switch portfolio when the logged-in user changes.
  if (store.key !== key) setStore({ key, data: load(key, startCash) });
  const pf = store.key === key ? store.data : load(key, startCash);

  useEffect(() => {
    localStorage.setItem(store.key, JSON.stringify(store.data));
  }, [store]);

  /**
   * Fill an order at `price` and deduct brokerage + statutory charges from cash.
   * `inst` describes an option contract (lot size, strike, expiry, IV) for OPT:* keys.
   * Options are long-only here: BUY to open, SELL to close.
   * Returns an error message, or null on success.
   */
  const placeOrder = useCallback(
    ({ symbol, side, qty, price, inst }) => {
      const q = isCrypto(symbol) ? Math.round(Number(qty) * 10000) / 10000 : Math.floor(Number(qty));
      if (!(q > 0)) return "Enter a valid quantity";
      if (!(price > 0)) return "Live price not available yet";
      const held = pf.holdings[symbol];
      const contract = inst || held?.inst;
      if (contract?.lot && q % contract.lot !== 0) return `Quantity must be a multiple of lot size ${contract.lot}`;

      const value = q * price;
      const charges = calcCharges({ key: symbol, side, value });

      if (side === "BUY" && value + charges.total > pf.cash + 1e-6)
        return `Insufficient funds — need ₹${(value + charges.total).toFixed(2)} incl. charges`;
      if (side === "SELL" && (!held || held.qty + 1e-9 < q))
        return contract ? "Option selling (writing) isn't supported — you can only sell what you bought" : `You hold only ${held?.qty || 0} qty`;

      const holdings = { ...pf.holdings };
      let realized = 0;
      if (side === "BUY") {
        const prevQty = held?.qty || 0;
        const newQty = prevQty + q;
        holdings[symbol] = {
          qty: newQty,
          avg: (prevQty * (held?.avg || 0) + value) / newQty,
          ...(contract ? { inst: contract } : {}),
        };
      } else {
        realized = (price - held.avg) * q;
        const left = Math.round((held.qty - q) * 10000) / 10000;
        if (left > 0) holdings[symbol] = { ...held, qty: left };
        else delete holdings[symbol];
      }

      const order = {
        id: Date.now(),
        time: new Date().toISOString(),
        symbol,
        side,
        qty: q,
        price,
        realized,
        charges: charges.total,
      };
      setStore({
        key,
        data: {
          cash: pf.cash + (side === "BUY" ? -(value + charges.total) : value - charges.total),
          holdings,
          realized: pf.realized + realized,
          charges: (pf.charges || 0) + charges.total,
          orders: [order, ...pf.orders].slice(0, 200),
        },
      });
      return null;
    },
    [pf, key]
  );

  const reset = useCallback(() => setStore({ key, data: fresh(startCash) }), [key, startCash]);

  return <PortfolioContext.Provider value={{ pf, placeOrder, reset }}>{children}</PortfolioContext.Provider>;
}

export const usePortfolio = () => useContext(PortfolioContext);
