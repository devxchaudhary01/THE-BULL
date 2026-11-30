import express from "express";
import { instruments } from "../lib/instruments.js";
import { getChain } from "../lib/optionsData.js";
import { angelEnabled } from "../lib/angel.js";

const router = express.Router();

// GET /api/options/underlyings — every index/stock with listed options
router.get("/underlyings", async (req, res) => {
  try {
    const db = await instruments();
    res.json({ source: angelEnabled() ? "angel" : "calculated", underlyings: db.underlyings });
  } catch (e) {
    res.status(502).json({ msg: "Instrument list unavailable" });
  }
});

// GET /api/options/chain?u=NIFTY&expiry=<ms>&width=20
router.get("/chain", async (req, res) => {
  try {
    const width = Math.min(Math.max(parseInt(req.query.width, 10) || 20, 5), 40);
    res.json(await getChain(String(req.query.u || "NIFTY").toUpperCase(), Number(req.query.expiry) || 0, width));
  } catch (e) {
    console.error("chain:", e.message);
    res.status(e.message === "Unknown underlying" ? 404 : 502).json({ msg: e.message || "Option chain unavailable" });
  }
});

export default router;
