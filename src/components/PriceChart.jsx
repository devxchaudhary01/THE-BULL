import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
} from "lightweight-charts";
import { fmt, fmtCompact, toneClass } from "../lib/market";
import { INDICATORS, bollinger, emaSeries, macd, rsi, sma, supertrend, vwap } from "../lib/indicators";

const UP = "#22c55e";
const DOWN = "#f43f5e";

const toLine = (rows, arr) => {
  const out = [];
  for (let i = 0; i < rows.length; i++) if (arr[i] != null) out.push({ time: rows[i].time, value: arr[i] });
  return out;
};

const lineOpts = (color, extra = {}) => ({
  color,
  lineWidth: 1.5,
  priceLineVisible: false,
  lastValueVisible: false,
  crosshairMarkerVisible: false,
  ...extra,
});

/**
 * Candlestick chart (TradingView lightweight-charts) with toggleable indicators.
 * Overlays draw on the price pane; RSI / MACD get their own panes below.
 * `resetKey` changes when symbol/timeframe change -> view jumps to latest candles.
 */
export default function PriceChart({ candles, gmtoffset = 0, intraday, resetKey, indicators = [] }) {
  const box = useRef(null);
  const api = useRef(null);
  const ind = useRef({}); // id -> ISeriesApi[]
  const rowsRef = useRef([]);
  const lastKey = useRef(null);
  const [legend, setLegend] = useState(null);

  const active = INDICATORS.filter((d) => indicators.includes(d.id) && (!d.intradayOnly || intraday));
  const activeKey = active.map((d) => d.id).join(",");

  // Create chart once.
  useEffect(() => {
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8391a7",
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 11,
        attributionLogo: false,
        panes: { separatorColor: "rgba(255,255,255,0.08)", separatorHoverColor: "rgba(245,179,1,0.25)" },
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.035)" },
        horzLines: { color: "rgba(255,255,255,0.035)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#1c2638" },
        horzLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#1c2638" },
      },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.07)" },
      timeScale: { borderColor: "rgba(255,255,255,0.07)", rightOffset: 4, timeVisible: true, secondsVisible: false },
    });

    const candle = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });

    chart.subscribeCrosshairMove((p) => {
      const c = p.seriesData?.get(candle);
      if (!c) return setLegend(null);
      const v = ind.current.vol?.[0] && p.seriesData.get(ind.current.vol[0]);
      setLegend({ ...c, volume: v?.value });
    });

    api.current = { chart, candle };
    return () => {
      chart.remove();
      api.current = null;
      ind.current = {};
    };
  }, []);

  useEffect(() => {
    api.current?.chart.applyOptions({ timeScale: { timeVisible: intraday } });
  }, [intraday]);

  /** Push indicator data for the current rows. */
  const applyIndicators = () => {
    const rows = rowsRef.current;
    const s = ind.current;
    if (!rows.length) return;
    const closes = rows.map((r) => r.close);

    if (s.vol)
      s.vol[0].setData(
        rows.map((r) => ({
          time: r.time,
          value: r.volume,
          color: r.close >= r.open ? "rgba(34,197,94,0.32)" : "rgba(244,63,94,0.32)",
        }))
      );
    if (s.ema9) s.ema9[0].setData(toLine(rows, emaSeries(closes, 9)));
    if (s.ema21) s.ema21[0].setData(toLine(rows, emaSeries(closes, 21)));
    if (s.sma50) s.sma50[0].setData(toLine(rows, sma(closes, 50)));
    if (s.sma200) s.sma200[0].setData(toLine(rows, sma(closes, 200)));
    if (s.bb) {
      const b = bollinger(closes);
      s.bb[0].setData(toLine(rows, b.upper));
      s.bb[1].setData(toLine(rows, b.mid));
      s.bb[2].setData(toLine(rows, b.lower));
    }
    if (s.vwap) s.vwap[0].setData(toLine(rows, vwap(rows)));
    if (s.st) {
      const st = supertrend(rows);
      const data = [];
      rows.forEach((r, i) => {
        if (st.value[i] != null) data.push({ time: r.time, value: st.value[i], color: st.up[i] ? UP : DOWN });
      });
      s.st[0].setData(data);
    }
    if (s.rsi) s.rsi[0].setData(toLine(rows, rsi(closes)));
    if (s.macd) {
      const m = macd(closes);
      const hist = [];
      rows.forEach((r, i) => {
        if (m.hist[i] != null)
          hist.push({
            time: r.time,
            value: m.hist[i],
            color: m.hist[i] >= 0 ? "rgba(34,197,94,0.55)" : "rgba(244,63,94,0.55)",
          });
      });
      s.macd[0].setData(hist);
      s.macd[1].setData(toLine(rows, m.line));
      s.macd[2].setData(toLine(rows, m.signal));
    }
  };

  // (Re)build indicator series whenever the selection changes.
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const { chart, candle } = a;

    Object.values(ind.current).flat().forEach((series) => chart.removeSeries(series));
    ind.current = {};
    for (let i = chart.panes().length - 1; i > 0; i--) chart.removePane(i);

    let pane = 1;
    const s = ind.current;
    for (const d of active) {
      switch (d.id) {
        case "vol": {
          const v = chart.addSeries(HistogramSeries, {
            priceFormat: { type: "volume" },
            priceScaleId: "vol",
            lastValueVisible: false,
            priceLineVisible: false,
          });
          v.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
          s.vol = [v];
          break;
        }
        case "ema9":
        case "ema21":
        case "sma50":
        case "sma200":
        case "vwap":
          s[d.id] = [chart.addSeries(LineSeries, lineOpts(d.color))];
          break;
        case "bb":
          s.bb = [
            chart.addSeries(LineSeries, lineOpts(d.color, { lineWidth: 1 })),
            chart.addSeries(LineSeries, lineOpts(d.color, { lineWidth: 1, lineStyle: LineStyle.Dashed })),
            chart.addSeries(LineSeries, lineOpts(d.color, { lineWidth: 1 })),
          ];
          break;
        case "st":
          s.st = [chart.addSeries(LineSeries, lineOpts(d.color, { lineWidth: 2 }))];
          break;
        case "rsi": {
          const r = chart.addSeries(
            LineSeries,
            lineOpts(d.color, { lastValueVisible: true, title: "RSI 14", priceFormat: { type: "price", precision: 1, minMove: 0.1 } }),
            pane
          );
          [70, 30].forEach((price) =>
            r.createPriceLine({ price, color: "rgba(255,255,255,0.25)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false })
          );
          s.rsi = [r];
          pane++;
          break;
        }
        case "macd":
          s.macd = [
            chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane),
            chart.addSeries(LineSeries, lineOpts("#38bdf8", { lastValueVisible: true, title: "MACD" }), pane),
            chart.addSeries(LineSeries, lineOpts("#f97316"), pane),
          ];
          pane++;
          break;
      }
    }

    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1));
    candle.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: s.vol ? 0.22 : 0.06 } });
    applyIndicators();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  // Push candle data.
  useEffect(() => {
    const a = api.current;
    if (!a || !candles) return;
    // Shift to exchange local time (chart renders UTC) and de-duplicate timestamps.
    const byTime = new Map();
    candles.forEach((c) => byTime.set(c.time + gmtoffset, c));
    const rows = [...byTime.entries()].sort((x, y) => x[0] - y[0]).map(([time, c]) => ({ ...c, time }));
    rowsRef.current = rows;

    a.candle.setData(rows.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    applyIndicators();

    if (lastKey.current !== resetKey) {
      // Open on the most recent ~120 candles; scroll/zoom left for more history.
      const n = rows.length;
      if (n > 150) a.chart.timeScale().setVisibleLogicalRange({ from: n - 120, to: n + 3 });
      else a.chart.timeScale().fitContent();
      lastKey.current = resetKey;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, gmtoffset, resetKey]);

  const last = candles?.at(-1);
  const show = legend || last;
  const chg = show ? show.close - show.open : null;
  const overlays = active.filter((d) => d.kind === "overlay" && d.id !== "vol");

  return (
    <div className="relative h-full w-full">
      <div className="pointer-events-none absolute left-2 top-1 z-10 space-y-0.5 text-[11px] text-mute num">
        {show && (
          <div className="flex flex-wrap gap-x-3">
            <span>O <b className={toneClass(chg)}>{fmt(show.open)}</b></span>
            <span>H <b className={toneClass(chg)}>{fmt(show.high)}</b></span>
            <span>L <b className={toneClass(chg)}>{fmt(show.low)}</b></span>
            <span>C <b className={toneClass(chg)}>{fmt(show.close)}</b></span>
            {show.volume ? <span>Vol <b className="text-slate-300">{fmtCompact(show.volume)}</b></span> : null}
          </div>
        )}
        {overlays.length > 0 && (
          <div className="flex flex-wrap gap-x-3">
            {overlays.map((d) => (
              <span key={d.id} style={{ color: d.color }}>
                {d.label}
              </span>
            ))}
          </div>
        )}
      </div>
      <div ref={box} className="h-full w-full" />
    </div>
  );
}
