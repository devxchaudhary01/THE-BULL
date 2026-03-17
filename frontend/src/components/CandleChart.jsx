import React, { useEffect, useRef, useState } from "react";
import {
  Card, CardContent, CardHeader, Divider,
  Button, Stack, TextField, Typography, Paper
} from "@mui/material";
import Chart from "react-apexcharts";

/* ---------------- CONFIG ---------------- */

const tfMap = { "1m": 1, "5m": 5, "15m": 15 };

/* ---------------- EMA ---------------- */

const calcEMA = (candles, period = 9) => {
  const closes = candles.map(c => c.y[3]);
  const k = 2 / (period + 1);
  let ema = closes[0];

  return closes.map((p, i) => {
    ema = p * k + ema * (1 - k);
    return { x: candles[i].x, y: +ema.toFixed(2) };
  });
};

/* ---------------- HISTORY GEN ---------------- */

const generateHistory = (minutesPerCandle, count = 20) => {
  const out = [];
  let base = 6600;
  let t = Date.now() - count * minutesPerCandle * 60000;

  for (let i = 0; i < count; i++) {
    const o = base + Math.random() * 10;
    const h = o + Math.random() * 12;
    const l = o - Math.random() * 12;
    const c = l + Math.random() * (h - l);

    out.push({ x: new Date(t), y: [o, h, l, c].map(v => +v.toFixed(2)) });

    base = c;
    t += minutesPerCandle * 60000;
  }
  return out;
};

/* ---------------- CHART OPTIONS ---------------- */

const baseOptions = {
  chart: {
    animations: { enabled: true },
    zoom: { enabled: true, type: "x" },
    toolbar: { show: true }
  },
  stroke: { width: [1, 2, 1] },
  xaxis: { type: "datetime", crosshairs: { show: true } },
  yaxis: [
    { title: { text: "Price" } },
    { opposite: true, title: { text: "Volume" } }
  ]
};

/* ---------------- COMPONENT ---------------- */

export default function TradingChart() {

  const [timeframe, setTimeframe] = useState("1m");
  const [candles, setCandles] = useState(generateHistory(1));
  const [volume, setVolume] = useState([]);
  const [ema, setEma] = useState([]);

  const [lots, setLots] = useState(1);
  const [sl, setSL] = useState("");
  const [tp, setTP] = useState("");

  const [position, setPosition] = useState(null);
  const [pnl, setPnl] = useState(0);
  const [lastPrice, setLastPrice] = useState(0);
  const [marks, setMarks] = useState([]);
  const [history, setHistory] = useState([]);
  const [orderBook, setOrderBook] = useState({ bids: [], asks: [] });

  const currentRef = useRef(null);

  /* ---------- rebuild history ---------- */

  useEffect(() => {
    const hist = generateHistory(tfMap[timeframe]);
    setCandles(hist);
    setVolume(hist.map(c => ({ x: c.x, y: 800 + Math.random() * 1200 })));
  }, [timeframe]);

  /* ---------- EMA ---------- */

  useEffect(() => {
    if (candles.length) setEma(calcEMA(candles));
  }, [candles]);

  /* ---------- tick simulator ---------- */

  useEffect(() => {
    const sim = setInterval(() => {
      const last = candles.at(-1)?.y[3] ?? 6600;
      const tick = last + (Math.random() - 0.5) * 6;
      handleTick(+tick.toFixed(2));
    }, 1000);
    return () => clearInterval(sim);
  }, [timeframe, candles]);

  /* ---------- order book ---------- */

  useEffect(() => {
    const id = setInterval(() => {
      const p = lastPrice || 6600;
      setOrderBook({
        bids: Array.from({ length: 5 }, (_, i) => ({ price: (p - i * 2).toFixed(2), qty: Math.floor(Math.random() * 100) })),
        asks: Array.from({ length: 5 }, (_, i) => ({ price: (p + i * 2).toFixed(2), qty: Math.floor(Math.random() * 100) }))
      });
    }, 1500);
    return () => clearInterval(id);
  }, [lastPrice]);

  /* ---------- live pnl ---------- */

  useEffect(() => {
    if (!position) return;
    const diff = lastPrice - position.entry;
    const val = diff * position.lots * 10;
    setPnl(position.side === "BUY" ? val : -val);

    if (position.sl && ((position.side === "BUY" && lastPrice <= position.sl) ||
      (position.side === "SELL" && lastPrice >= position.sl)))
      exitPosition("SL");

    if (position.tp && ((position.side === "BUY" && lastPrice >= position.tp) ||
      (position.side === "SELL" && lastPrice <= position.tp)))
      exitPosition("TP");

  }, [lastPrice, position]);

  /* ---------- candle builder ---------- */

  function handleTick(price) {
    setLastPrice(price);

    const tfMs = tfMap[timeframe] * 60000;
    const now = Date.now();

    if (!currentRef.current) {
      currentRef.current = { start: now - (now % tfMs), open: price, high: price, low: price, close: price, vol: 0 };
      return;
    }

    const c = currentRef.current;

    if (now >= c.start + tfMs) {
      finalize(c);
      currentRef.current = { start: now - (now % tfMs), open: price, high: price, low: price, close: price, vol: 0 };
      return;
    }

    c.high = Math.max(c.high, price);
    c.low = Math.min(c.low, price);
    c.close = price;
    c.vol += Math.random() * 50;

    updateLast(c);
  }

  function finalize(c) {
    const candle = { x: new Date(c.start), y: [c.open, c.high, c.low, c.close].map(v => +v.toFixed(2)) };
    setCandles(p => [...p.slice(-19), candle]);
    setVolume(v => [...v.slice(-19), { x: candle.x, y: Math.floor(c.vol) }]);
  }

  function updateLast(c) {
    setCandles(p => {
      if (!p.length) return p;
      const last = p[p.length - 1];
      return [...p.slice(0, -1), { x: last.x, y: [c.open, c.high, c.low, c.close].map(v => +v.toFixed(2)) }];
    });
  }

  /* ---------- trading ---------- */

  function takeTrade(side) {
    const entry = lastPrice;
    const pos = {
      side, entry, lots,
      sl: sl ? +sl : null,
      tp: tp ? +tp : null
    };
    setPosition(pos);
    setMarks(m => [...m, { x: new Date(), y: entry, label: { text: side } }]);
  }

  function exitPosition(reason) {
    if (!position) return;
    setHistory(h => [...h, { ...position, exit: lastPrice, pnl: pnl.toFixed(2), reason }]);
    setPosition(null);
  }

  /* ---------- chart annotations ---------- */

  const annotations = {
    points: marks,
    yaxis: [
      position?.sl && { y: position.sl, borderColor: "#ff0000", label: { text: "SL" } },
      position?.tp && { y: position.tp, borderColor: "#00aa00", label: { text: "TP" } }
    ].filter(Boolean)
  };

  /* ---------- UI ---------- */

  return (
    <>

    <h1>Trade-X made by Sachin Choudhary</h1>
      <Card sx={{ width: 1350 }}>
        <CardHeader title={`Trading Chart (${timeframe})`} />
        <Divider />
        <CardContent>

          {/* timeframe */}
          <Stack direction="row" spacing={1} mb={2}>
            {["1m", "5m", "15m"].map(tf => (
              <Button key={tf}
                variant={tf === timeframe ? "contained" : "outlined"}
                onClick={() => setTimeframe(tf)}>{tf}</Button>
            ))}
          </Stack>

          {/* trade panel */}
          <Paper sx={{ p: 2, mb: 2 }}>
            <Stack direction="row" spacing={2}>
              <TextField label="Lots" size="small" value={lots} onChange={e => setLots(+e.target.value)} />
              <TextField label="SL" size="small" value={sl} onChange={e => setSL(e.target.value)} />
              <TextField label="TP" size="small" value={tp} onChange={e => setTP(e.target.value)} />

              <Button color="success" variant="contained" onClick={() => takeTrade("BUY")}>BUY</Button>
              <Button color="error" variant="contained" onClick={() => takeTrade("SELL")}>SELL</Button>

              {position && <Button variant="outlined" onClick={() => exitPosition("Manual")}>Exit</Button>}

              <Typography>P/L: {pnl.toFixed(2)}</Typography>
            </Stack>
          </Paper>

          {/* chart */}
          <Chart
            options={{ ...baseOptions, annotations }}
            series={[
              { name: "Candles", type: "candlestick", data: candles },
              { name: "EMA", type: "line", data: ema },
              { name: "Volume", type: "bar", data: volume }
            ]}
            height={450}
          />

          {/* order book */}
          <Stack direction="row" spacing={6} mt={2}>
            <div>
              <Typography color="error">ASKS</Typography>
              {orderBook.asks.map((a, i) => <Typography key={i}>{a.price} — {a.qty}</Typography>)}
            </div>

            <div>
              <Typography color="success.main">BIDS</Typography>
              {orderBook.bids.map((b, i) => <Typography key={i}>{b.price} — {b.qty}</Typography>)}
            </div>
          </Stack>

          {/* history */}
          <Typography mt={3} variant="h6">Trade History</Typography>
          {history.map((t, i) => (
            <Typography key={i}>
              {t.side} {t.lots} | Entry {t.entry} Exit {t.exit} | P/L {t.pnl} | {t.reason}
            </Typography>
          ))}

        </CardContent>
      </Card>
    </>
  );
}
