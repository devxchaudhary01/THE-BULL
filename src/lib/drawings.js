// Chart drawing tools rendered as a lightweight-charts series primitive.
// Points are stored as { time (exchange-local seconds), price } so drawings survive
// timeframe changes; x-coordinates are derived from the candle rows (and extrapolated
// into the future using the bar spacing).

export const TOOLS = [
  { id: "cursor", label: "Cursor (select / move)" },
  { id: "hline", label: "Horizontal line", points: 1 },
  { id: "vline", label: "Vertical line", points: 1 },
  { id: "trend", label: "Trend line", points: 2 },
  { id: "ray", label: "Ray", points: 2 },
  { id: "rect", label: "Rectangle", points: 2 },
  { id: "fib", label: "Fibonacci retracement", points: 2 },
];

const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COLORS = ["#f43f5e", "#f97316", "#f5b301", "#22c55e", "#38bdf8", "#a78bfa", "#94a3b8"];
export const DRAW_COLOR = "#38bdf8";

/** Time <-> logical-index mapping over the current candle rows. */
export function makeAxis(rows) {
  const n = rows.length;
  const step = n > 1 ? rows[n - 1].time - rows[n - 2].time || 60 : 60;
  const toLogical = (t) => {
    if (!n) return null;
    if (t <= rows[0].time) return (t - rows[0].time) / step;
    if (t >= rows[n - 1].time) return n - 1 + (t - rows[n - 1].time) / step;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].time <= t) lo = mid;
      else hi = mid;
    }
    return lo + (t - rows[lo].time) / (rows[hi].time - rows[lo].time || step);
  };
  const toTime = (l) => {
    if (!n || l == null) return null;
    if (l <= 0) return rows[0].time + l * step;
    if (l >= n - 1) return rows[n - 1].time + (l - (n - 1)) * step;
    const i = Math.floor(l);
    return rows[i].time + (l - i) * (rows[i + 1].time - rows[i].time);
  };
  return { toLogical, toTime };
}

function distToSegment(px, py, x1, y1, x2, y2, extend = false) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = extend ? Math.max(0, t) : Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Series primitive that draws every drawing + the in-progress one.
 * `ctx` = { getDrawings(), getTemp(), getSelected(), axis(), series, chart }
 */
export class DrawingsPrimitive {
  constructor(ctx) {
    this.ctx = ctx;
    const self = this;
    this._view = {
      zOrder: () => "top",
      renderer: () => ({
        draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => self._draw(context, mediaSize)),
      }),
    };
  }
  attached({ requestUpdate }) {
    this.requestUpdate = requestUpdate;
  }
  detached() {
    this.requestUpdate = null;
  }
  updateAllViews() {}
  paneViews() {
    return [this._view];
  }
  update() {
    this.requestUpdate?.();
  }

  /** Pixel coords for a {time, price} point. */
  xy(p) {
    const { chart, series, axis } = this.ctx;
    const l = axis().toLogical(p.time);
    const x = l == null ? null : chart.timeScale().logicalToCoordinate(l);
    const y = series.priceToCoordinate(p.price);
    return x == null || y == null ? null : { x, y };
  }

  _draw(c, size) {
    const all = [...this.ctx.getDrawings()];
    const temp = this.ctx.getTemp();
    if (temp) all.push(temp);
    const sel = this.ctx.getSelected();
    c.save();
    c.lineWidth = 1.5;
    c.font = "11px Inter, system-ui, sans-serif";
    for (const d of all) this._one(c, size, d, d.id === sel);
    c.restore();
  }

  _one(c, size, d, selected) {
    const color = d.color || DRAW_COLOR;
    c.strokeStyle = color;
    c.fillStyle = color;
    c.setLineDash([]);
    const handles = [];
    const { series } = this.ctx;

    if (d.type === "hline") {
      const y = series.priceToCoordinate(d.price);
      if (y == null) return;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(size.width, y);
      c.stroke();
      c.fillText(d.price.toFixed(2), 6, y - 4);
      if (selected) handles.push({ x: size.width / 2, y });
    } else if (d.type === "vline") {
      const p = this.xy({ time: d.time, price: 0 });
      const x = p?.x ?? null;
      if (x == null) return;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, size.height);
      c.stroke();
      if (selected) handles.push({ x, y: size.height / 2 });
    } else {
      const a = this.xy(d.a), b = this.xy(d.b);
      if (!a || !b) return;
      if (d.type === "trend" || d.type === "ray") {
        let ex = b.x, ey = b.y;
        if (d.type === "ray" && (b.x !== a.x || b.y !== a.y)) {
          const k = 4000 / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
          ex = a.x + (b.x - a.x) * k;
          ey = a.y + (b.y - a.y) * k;
        }
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(ex, ey);
        c.stroke();
      } else if (d.type === "rect") {
        c.globalAlpha = 0.12;
        c.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        c.globalAlpha = 1;
        c.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      } else if (d.type === "fib") {
        const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x, x1 + 40);
        FIB.forEach((lvl, i) => {
          const price = d.b.price + (d.a.price - d.b.price) * lvl;
          const y = series.priceToCoordinate(price);
          if (y == null) return;
          c.strokeStyle = FIB_COLORS[i];
          c.fillStyle = FIB_COLORS[i];
          c.setLineDash(lvl === 0 || lvl === 1 ? [] : [4, 3]);
          c.beginPath();
          c.moveTo(x1, y);
          c.lineTo(x2 + 60, y);
          c.stroke();
          c.fillText(`${(lvl * 100).toFixed(1)}%  ${price.toFixed(2)}`, x2 + 64, y + 4);
        });
        c.setLineDash([]);
        c.strokeStyle = "rgba(255,255,255,0.25)";
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      if (selected) handles.push(a, b);
    }

    for (const h of handles) {
      c.fillStyle = "#0a0f19";
      c.strokeStyle = "#f5b301";
      c.beginPath();
      c.arc(h.x, h.y, 4, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  /** Topmost drawing within ~6px of (x, y), or null. */
  hitTest(x, y) {
    const { series } = this.ctx;
    const list = this.ctx.getDrawings();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.type === "hline") {
        const py = series.priceToCoordinate(d.price);
        if (py != null && Math.abs(py - y) < 6) return d;
      } else if (d.type === "vline") {
        const p = this.xy({ time: d.time, price: 0 });
        if (p && Math.abs(p.x - x) < 6) return d;
      } else {
        const a = this.xy(d.a), b = this.xy(d.b);
        if (!a || !b) continue;
        if ((d.type === "trend" || d.type === "ray") && distToSegment(x, y, a.x, a.y, b.x, b.y, d.type === "ray") < 6) return d;
        if (d.type === "rect" || d.type === "fib") {
          const x1 = Math.min(a.x, b.x) - 4, x2 = Math.max(a.x, b.x) + (d.type === "fib" ? 60 : 4);
          const y1 = Math.min(a.y, b.y) - 4, y2 = Math.max(a.y, b.y) + 4;
          if (x >= x1 && x <= x2 && y >= y1 && y <= y2) return d;
        }
      }
    }
    return null;
  }
}

/** Move a drawing by (dLogical, dPrice). */
export function translate(d, dl, dp, axis) {
  const mv = (p) => ({ time: axis.toTime(axis.toLogical(p.time) + dl), price: p.price + dp });
  if (d.type === "hline") return { ...d, price: d.price + dp };
  if (d.type === "vline") return { ...d, time: axis.toTime(axis.toLogical(d.time) + dl) };
  return { ...d, a: mv(d.a), b: mv(d.b) };
}
