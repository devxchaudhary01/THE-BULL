import { useEffect, useRef, useState } from "react";
import { Minus, MousePointer2, MoveUpRight, Rows3, SeparatorVertical, Square, Trash2, TrendingUp } from "lucide-react";
import { DrawingsPrimitive, TOOLS, makeAxis, translate } from "../lib/drawings";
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
const TOOL_ICONS = { cursor: MousePointer2, hline: Minus, vline: SeparatorVertical, trend: TrendingUp, ray: MoveUpRight, rect: Square, fib: Rows3 };
const loadDrawings = (sym) => {
  try {
    return JSON.parse(localStorage.getItem(`bull:drawings:${sym}`) || "[]");
  } catch {
    return [];
  }
};

/**
 * Props beyond data:
 *  symbol          drawings are saved per symbol
 *  orderLines      [{ id, price, color, title, dashed, draggable, onDrag(price) }] — positions, SL/TGT, open orders
 *  onContextAction (action, price) for the right-click menu: "BUY_LIMIT" | "SELL_LIMIT" | "BUY_SLM" | "SELL_SLM"
 */
export default function PriceChart({ candles, gmtoffset = 0, intraday, resetKey, indicators = [], symbol, orderLines = [], onContextAction }) {
  const box = useRef(null);
  const api = useRef(null);
  const ind = useRef({}); // id -> ISeriesApi[]
  const rowsRef = useRef([]);
  const axisRef = useRef(makeAxis([]));
  const drawingsRef = useRef([]);
  const tempRef = useRef(null);
  const selectedRef = useRef(null);
  const dragRef = useRef(null);
  const priceLinesRef = useRef([]);
  const [tool, setTool] = useState("cursor");
  const [drawings, setDrawings] = useState([]);
  const [selected, setSelected] = useState(null);
  const [menu, setMenu] = useState(null); // { x, y, price }
  const [hoverCursor, setHoverCursor] = useState("");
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

    const prim = new DrawingsPrimitive({
      chart,
      series: candle,
      axis: () => axisRef.current,
      getDrawings: () => drawingsRef.current,
      getTemp: () => tempRef.current,
      getSelected: () => selectedRef.current,
    });
    candle.attachPrimitive(prim);

    api.current = { chart, candle, prim };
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
    axisRef.current = makeAxis(rows);

    a.candle.setData(rows.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    applyIndicators();
    a.prim.update();

    if (lastKey.current !== resetKey) {
      // Open on the most recent ~120 candles; scroll/zoom left for more history.
      const n = rows.length;
      if (n > 150) a.chart.timeScale().setVisibleLogicalRange({ from: n - 120, to: n + 3 });
      else a.chart.timeScale().fitContent();
      lastKey.current = resetKey;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, gmtoffset, resetKey]);


  /* ---------------- drawings: persistence ---------------- */
  useEffect(() => {
    const d = symbol ? loadDrawings(symbol) : [];
    drawingsRef.current = d;
    setDrawings(d);
    selectedRef.current = null;
    setSelected(null);
    tempRef.current = null;
    api.current?.prim.update();
  }, [symbol]);

  const commit = (next) => {
    drawingsRef.current = next;
    setDrawings(next);
    if (symbol) localStorage.setItem(`bull:drawings:${symbol}`, JSON.stringify(next));
    api.current?.prim.update();
  };
  const select = (id) => {
    selectedRef.current = id;
    setSelected(id);
    api.current?.prim.update();
  };

  /* ---------------- order / position lines ---------------- */
  const linesKey = JSON.stringify(orderLines.map((l) => [l.id, l.price, l.title, l.color]));
  const linesRef = useRef(orderLines);
  linesRef.current = orderLines;
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    priceLinesRef.current.forEach((pl) => a.candle.removePriceLine(pl.line));
    priceLinesRef.current = linesRef.current
      .filter((l) => l.price > 0)
      .map((l) => ({
        def: l,
        line: a.candle.createPriceLine({
          price: l.price,
          color: l.color,
          lineWidth: l.draggable ? 2 : 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: l.title,
        }),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey]);

  /* ---------------- pointer interaction ---------------- */
  const pointAt = (e) => {
    const a = api.current;
    const r = box.current.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const paneH = a.chart.panes()[0]?.getHeight() ?? r.height;
    if (x < 0 || y < 0 || y > paneH || x > a.chart.timeScale().width()) return null;
    const price = a.candle.coordinateToPrice(y);
    const logical = a.chart.timeScale().coordinateToLogical(x);
    if (price == null || logical == null) return null;
    return { x, y, price, logical, time: axisRef.current.toTime(logical) };
  };
  const lockChart = (lock) => api.current?.chart.applyOptions({ handleScroll: !lock, handleScale: !lock });
  const hitLine = (y) =>
    priceLinesRef.current.find(
      (pl) => pl.def.draggable && Math.abs(api.current.candle.priceToCoordinate(pl.line.options().price) - y) < 6
    );

  const onDown = (e) => {
    if (e.button !== 0) return;
    setMenu(null);
    const p = pointAt(e);
    if (!p) return;
    const t = TOOLS.find((x) => x.id === tool);

    if (tool !== "cursor") {
      lockChart(true);
      e.stopPropagation();
      if (t.points === 1) {
        const d = tool === "hline" ? { id: Date.now(), type: "hline", price: p.price } : { id: Date.now(), type: "vline", time: p.time };
        commit([...drawingsRef.current, d]);
        select(d.id);
        setTool("cursor");
        lockChart(false);
      } else if (!tempRef.current) {
        tempRef.current = { id: Date.now(), type: tool, a: { time: p.time, price: p.price }, b: { time: p.time, price: p.price } };
      } else {
        const d = { ...tempRef.current, b: { time: p.time, price: p.price } };
        tempRef.current = null;
        commit([...drawingsRef.current, d]);
        select(d.id);
        setTool("cursor");
        lockChart(false);
      }
      api.current.prim.update();
      return;
    }

    // Cursor: drag an order line, or select / move a drawing.
    const line = hitLine(p.y);
    if (line) {
      lockChart(true);
      e.stopPropagation();
      dragRef.current = { kind: "line", line, price: line.line.options().price };
      return;
    }
    const d = api.current.prim.hitTest(p.x, p.y);
    if (d) {
      lockChart(true);
      e.stopPropagation();
      select(d.id);
      dragRef.current = { kind: "drawing", id: d.id, orig: d, start: p };
    } else if (selectedRef.current) select(null);
  };

  const onMove = (e) => {
    const p = pointAt(e);
    const drag = dragRef.current;
    if (tempRef.current && p) {
      tempRef.current = { ...tempRef.current, b: { time: p.time, price: p.price } };
      api.current.prim.update();
      return;
    }
    if (drag && p) {
      if (drag.kind === "line") {
        drag.price = Math.round(p.price * 20) / 20;
        drag.line.line.applyOptions({ price: drag.price });
      } else {
        const moved = translate(drag.orig, p.logical - drag.start.logical, p.price - drag.start.price, axisRef.current);
        drawingsRef.current = drawingsRef.current.map((x) => (x.id === drag.id ? moved : x));
        api.current.prim.update();
      }
      return;
    }
    if (p && tool === "cursor") {
      const c = hitLine(p.y) ? "ns-resize" : api.current.prim.hitTest(p.x, p.y) ? "move" : "";
      if (c !== hoverCursor) setHoverCursor(c);
    }
  };

  const onUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    lockChart(false);
    if (drag.kind === "line") drag.line.def.onDrag?.(drag.price);
    else commit([...drawingsRef.current]);
  };

  const onContext = (e) => {
    e.preventDefault();
    const p = pointAt(e);
    if (!p) return;
    tempRef.current = null;
    setMenu({ x: p.x, y: p.y, price: Math.round(p.price * 20) / 20 });
  };

  useEffect(() => {
    const key = (e) => {
      if (e.target.closest?.("input, textarea")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedRef.current) {
        commit(drawingsRef.current.filter((d) => d.id !== selectedRef.current));
        select(null);
      }
      if (e.key === "Escape") {
        tempRef.current = null;
        setTool("cursor");
        setMenu(null);
        lockChart(false);
        api.current?.prim.update();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  const lastClose = candles?.at(-1)?.close;
  const menuItems = menu
    ? [
        ...(lastClose == null || menu.price < lastClose
          ? [
              ["BUY_LIMIT", `Buy Limit @ ${fmt(menu.price)}`, "text-up"],
              ["SELL_SLM", `Sell SL-M @ ${fmt(menu.price)}`, "text-down"],
            ]
          : [
              ["SELL_LIMIT", `Sell Limit @ ${fmt(menu.price)}`, "text-down"],
              ["BUY_SLM", `Buy SL-M @ ${fmt(menu.price)}`, "text-up"],
            ]),
        ["HLINE", `Horizontal line @ ${fmt(menu.price)}`, "text-sky-300"],
      ]
    : [];
  const pickMenu = (id) => {
    if (id === "HLINE") commit([...drawingsRef.current, { id: Date.now(), type: "hline", price: menu.price }]);
    else onContextAction?.(id, menu.price);
    setMenu(null);
  };

  const last = candles?.at(-1);
  const show = legend || last;
  const chg = show ? show.close - show.open : null;
  const overlays = active.filter((d) => d.kind === "overlay" && d.id !== "vol");

  return (
    <div className="relative flex h-full w-full">
      {/* Drawing toolbar */}
      <div className="z-20 mr-1.5 flex w-8 shrink-0 flex-col gap-0.5 self-start rounded-lg bg-ink-850 p-0.5">
        {TOOLS.map((t) => {
          const Icon = TOOL_ICONS[t.id];
          return (
            <button
              key={t.id}
              onClick={() => {
                tempRef.current = null;
                setTool(t.id);
              }}
              title={t.label}
              className={`grid h-7 w-7 place-items-center rounded-md transition-colors ${
                tool === t.id ? "bg-brand text-ink-950" : "text-mute hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon size={14} />
            </button>
          );
        })}
        <div className="my-0.5 h-px bg-white/10" />
        <button
          onClick={() => {
            if (selected) {
              commit(drawings.filter((d) => d.id !== selected));
              select(null);
            } else if (drawings.length && window.confirm("Remove all drawings on this chart?")) commit([]);
          }}
          disabled={!drawings.length}
          title={selected ? "Delete selected (Del)" : "Remove all drawings"}
          className="grid h-7 w-7 place-items-center rounded-md text-mute hover:bg-down/15 hover:text-down disabled:opacity-30"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div
        className="relative h-full min-w-0 flex-1"
        style={{ cursor: tool !== "cursor" ? "crosshair" : hoverCursor || undefined }}
        onMouseDownCapture={onDown}
        onMouseMove={onMove}
        onMouseUp={onUp}
        onMouseLeave={onUp}
        onContextMenu={onContext}
      >
      {tool !== "cursor" && (
        <div className="pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 rounded-md bg-ink-800/90 px-2.5 py-1 text-[11px] text-slate-300">
          {TOOLS.find((t) => t.id === tool).label}:{" "}
          {TOOLS.find((t) => t.id === tool).points === 2 ? "click start, then end" : "click to place"} · Esc to cancel
        </div>
      )}
      {menu && (
        <div
          className="absolute z-30 w-52 overflow-hidden rounded-lg border border-white/10 bg-ink-800 py-1 text-sm shadow-2xl shadow-black/50"
          style={{ left: Math.max(0, Math.min(menu.x, (box.current?.clientWidth || 300) - 215)), top: menu.y }}
          onMouseDownCapture={(e) => e.stopPropagation()}
        >
          {menuItems.map(([id, label, tone]) => (
            <button key={id} onClick={() => pickMenu(id)} className={`block w-full px-3 py-1.5 text-left hover:bg-white/5 ${tone}`}>
              {label}
            </button>
          ))}
        </div>
      )}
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
    </div>
  );
}
