import { useEffect, useState } from "react";
import { api, isIntraday } from "../lib/market";

/** Polls live quotes for a list of symbols. Returns { quotes: {SYM: quote}, updatedAt, error }. */
export function useQuotes(symbols, intervalMs = 5000) {
  const [quotes, setQuotes] = useState({});
  const [updatedAt, setUpdatedAt] = useState(null);
  const [error, setError] = useState(null);
  const key = [...new Set(symbols)].filter(Boolean).join(",");

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = async () => {
      try {
        const list = await api(`/market/quotes?symbols=${encodeURIComponent(key)}`);
        if (!alive) return;
        setQuotes((prev) => {
          const next = { ...prev };
          list.forEach((q) => {
            if (!q.error) next[q.symbol] = q;
          });
          return next;
        });
        setUpdatedAt(new Date());
        setError(null);
      } catch (e) {
        if (alive) setError(e.message);
      }
    };
    load();
    const id = setInterval(load, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [key, intervalMs]);

  return { quotes, updatedAt, error };
}

/** Polls OHLCV candles for one symbol/timeframe. */
export function useCandles(symbol, tf) {
  const agg = tf.agg || 1;
  const key = `${symbol}|${tf.interval}|${tf.range}|${agg}`;
  const [state, setState] = useState({ data: null, key: null, loading: true, error: null });

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    const load = async () => {
      try {
        const data = await api(
          `/market/candles?symbol=${encodeURIComponent(symbol)}&interval=${tf.interval}&range=${tf.range}&agg=${agg}`
        );
        if (alive) setState({ data, key, loading: false, error: null });
      } catch (e) {
        if (alive) setState((s) => ({ ...s, loading: false, error: e.message }));
      }
    };
    load();
    const id = setInterval(load, isIntraday(tf.interval) ? 5000 : 60000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [key, symbol, tf.interval, tf.range, agg]);

  return state;
}

/** useState that persists to localStorage. */
export function useStoredState(storageKey, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(value));
  }, [storageKey, value]);
  return [value, setValue];
}
