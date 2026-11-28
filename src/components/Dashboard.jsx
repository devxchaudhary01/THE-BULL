import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Loader2 } from "lucide-react";
import { useCandles, useQuotes, useStoredState } from "../hooks/useMarket";
import { usePortfolio } from "../context/PortfolioContext";
import {
  DEFAULT_TF,
  DEFAULT_WATCHLIST,
  TIMEFRAMES,
  api,
  currencySymbol,
  fmt,
  fmtCompact,
  isIntraday,
  normalizeSymbol,
  quoteSymbolsFor,
  ticker,
} from "../lib/market";
import PriceChart from "./PriceChart";
import Watchlist from "./Watchlist";
import TradePanel from "./TradePanel";
import PositionsPanel from "./PositionsPanel";
import { ChangePill, LivePrice, Stat } from "./ui";
import { FullscreenButton, IndicatorMenu, useFullscreen } from "./ChartTools";
import { DEFAULT_INDICATORS } from "../lib/indicators";

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("s") || "^NSEI";
  const select = useCallback((s) => setParams({ s }), [setParams]);

  const [watch, setWatch] = useStoredState("bull:watchlist", DEFAULT_WATCHLIST);
  const [tfId, setTfId] = useStoredState("bull:timeframe", DEFAULT_TF);
  const tf = TIMEFRAMES.find((t) => t.id === tfId) || TIMEFRAMES[0];
  const [indicators, setIndicators] = useStoredState("bull:indicators", DEFAULT_INDICATORS);
  const chartPanel = useRef(null);
  const [isFull, toggleFull] = useFullscreen(chartPanel);

  const { pf } = usePortfolio();
  const symbols = useMemo(
    () => [...new Set([...watch, ...quoteSymbolsFor(pf.holdings), selected])],
    [watch, pf.holdings, selected]
  );
  const { quotes, updatedAt, error: quoteErr } = useQuotes(symbols, 5000);
  const { data, key, loading, error } = useCandles(selected, tf);

  const showingData = data && key?.startsWith(`${selected}|`) ? data : null;
  const quote = quotes[selected] || showingData?.quote;
  const cs = currencySymbol(quote?.currency);

  const addSymbol = async (raw) => {
    const s = normalizeSymbol(raw);
    if (!s) return false;
    if (watch.includes(s)) {
      select(s);
      return true;
    }
    try {
      const [q] = await api(`/market/quotes?symbols=${encodeURIComponent(s)}`);
      if (q.error || q.price == null) throw new Error();
      setWatch((w) => [...w, s]);
      select(s);
      toast.success(`${ticker(s)} added`);
      return true;
    } catch {
      toast.error(`Symbol "${raw}" not found. Try NSE codes like WIPRO or TATASTEEL.`);
      return false;
    }
  };

  return (
    <main className="mx-auto grid w-full max-w-[1800px] flex-1 grid-cols-1 gap-3 p-3 lg:h-[calc(100vh-56px)] lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px]">
      <div className="order-2 min-h-[320px] lg:order-1 lg:min-h-0 lg:row-span-2 xl:row-span-1">
        <Watchlist
          symbols={watch}
          quotes={quotes}
          selected={selected}
          onSelect={select}
          onAdd={addSymbol}
          onRemove={(s) => setWatch((w) => w.filter((x) => x !== s))}
        />
      </div>

      <section className="order-1 flex min-h-0 flex-col gap-3 lg:order-2">
        {/* Symbol header + chart */}
        <div ref={chartPanel} className="panel flex min-h-[520px] flex-1 flex-col p-4 [&:fullscreen]:rounded-none [&:fullscreen]:border-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-white">{ticker(selected)}</h1>
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-mute">
                  {quote?.exchange || "—"}
                </span>
              </div>
              <div className="text-xs text-mute">{quote?.name}</div>
              <div className="mt-2 flex items-center gap-3">
                <span className="text-3xl font-semibold text-white">
                  <span className="text-xl text-mute">{cs}</span>
                  <LivePrice value={quote?.price} />
                </span>
                <ChangePill change={quote?.change} pct={quote?.changePercent} className="text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-x-6 gap-y-2 sm:grid-cols-6">
              <Stat label="Day high" value={fmt(quote?.dayHigh)} />
              <Stat label="Day low" value={fmt(quote?.dayLow)} />
              <Stat label="Prev close" value={fmt(quote?.prevClose)} />
              <Stat label="Volume" value={fmtCompact(quote?.volume)} />
              <Stat label="52W high" value={fmt(quote?.high52)} />
              <Stat label="52W low" value={fmt(quote?.low52)} />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-ink-850 p-1">
              {TIMEFRAMES.map((t, i) => (
                <span key={t.id} className="flex items-center">
                  {i > 0 && TIMEFRAMES[i - 1].group !== t.group && (
                    <span className="mx-1 h-4 w-px bg-white/10" aria-hidden />
                  )}
                  <button
                    onClick={() => setTfId(t.id)}
                    title={`${t.id} candles`}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      t.id === tf.id ? "bg-brand text-ink-950" : "text-mute hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {t.id}
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <IndicatorMenu selected={indicators} onChange={setIndicators} intraday={isIntraday(tf.interval)} />
              <FullscreenButton isFull={isFull} onClick={toggleFull} />
            </div>
          </div>
          <div className="mt-2 flex h-4 items-center justify-end">
            <div className="flex items-center gap-2 text-[11px] text-mute">
              {loading && <Loader2 size={12} className="animate-spin" />}
              {quoteErr || error ? (
                <span className="text-down">Data delayed — retrying…</span>
              ) : updatedAt ? (
                <>
                  <span className={`h-1.5 w-1.5 rounded-full ${quote?.marketOpen ? "live-dot bg-up" : "bg-mute"}`} />
                  {quote?.marketOpen ? "Live" : "Last close"} · updated {updatedAt.toLocaleTimeString("en-IN")}
                </>
              ) : null}
            </div>
          </div>

          <div className="relative mt-1 min-h-[360px] flex-1">
            <PriceChart
              candles={showingData?.candles}
              gmtoffset={showingData?.gmtoffset}
              intraday={isIntraday(tf.interval)}
              resetKey={key}
              indicators={indicators}
            />
            {!showingData && (
              <div className="absolute inset-0 grid place-items-center text-sm text-mute">
                {error ? "Couldn't load chart data" : <Loader2 className="animate-spin" />}
              </div>
            )}
          </div>
        </div>

        <PositionsPanel quotes={quotes} onSelect={select} />
      </section>

      <div className="order-3 lg:col-start-2 xl:col-start-3 xl:row-start-1 xl:min-h-0 xl:overflow-y-auto">
        <TradePanel symbol={selected} quote={quote} quotes={quotes} />
      </div>
    </main>
  );
}
