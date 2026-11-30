import mongoose from "mongoose";

export const START_CASH = 100000;
const { Mixed } = mongoose.Schema.Types;

const holdingSchema = new mongoose.Schema(
  {
    symbol: { type: String, required: true },
    qty: { type: Number, required: true },
    avg: { type: Number, required: true },
    inst: { type: Mixed, default: undefined }, // option contract
    target: { type: Number, default: null }, // auto-exit when LTP >= target
    stoploss: { type: Number, default: null }, // auto-exit when LTP <= stoploss
    openedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

/** Open LIMIT / SL-M orders, executed by the server-side order engine. */
const pendingSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true },
    time: { type: Date, default: Date.now },
    symbol: String,
    side: { type: String, enum: ["BUY", "SELL"] },
    type: { type: String, enum: ["LIMIT", "SL-M"] },
    qty: Number,
    price: Number, // limit price
    trigger: Number, // SL-M trigger
    target: Number, // bracket legs applied to the position after a BUY fills
    stoploss: Number,
    inst: { type: Mixed, default: undefined },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    id: Number,
    time: Date,
    symbol: String,
    side: { type: String, enum: ["BUY", "SELL"] },
    type: String, // MARKET | LIMIT | SL-M | TARGET | STOPLOSS
    status: { type: String, default: "COMPLETE" }, // COMPLETE | CANCELLED | REJECTED
    note: String,
    qty: Number,
    price: Number,
    realized: Number,
    charges: Number,
  },
  { _id: false }
);

const ledgerSchema = new mongoose.Schema(
  { time: Date, type: String, amount: Number, balance: Number, note: String },
  { _id: false }
);

const portfolioSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    cash: { type: Number, default: START_CASH },
    deposited: { type: Number, default: 0 }, // net virtual funds added (keeps leaderboard fair)
    realized: { type: Number, default: 0 },
    charges: { type: Number, default: 0 },
    holdings: { type: [holdingSchema], default: [] },
    pending: { type: [pendingSchema], default: [] },
    orders: { type: [orderSchema], default: [] },
    ledger: { type: [ledgerSchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true }
);
portfolioSchema.index({ "pending.0": 1 });

/** Shape sent to the browser: holdings as { SYMBOL: {...} }. */
portfolioSchema.methods.toClient = function () {
  return {
    cash: this.cash,
    deposited: this.deposited || 0,
    capital: START_CASH + (this.deposited || 0),
    realized: this.realized,
    charges: this.charges,
    holdings: Object.fromEntries(
      this.holdings.map((h) => [
        h.symbol,
        {
          qty: h.qty,
          avg: h.avg,
          target: h.target ?? null,
          stoploss: h.stoploss ?? null,
          openedAt: h.openedAt,
          ...(h.inst ? { inst: h.inst } : {}),
        },
      ])
    ),
    pending: this.pending,
    orders: this.orders,
    ledger: this.ledger,
    createdAt: this.createdAt,
  };
};

export default mongoose.model("Portfolio", portfolioSchema);
