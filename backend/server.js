import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import marketRoutes from "./routes/market.js";
import portfolioRoutes from "./routes/portfolio.js";
import optionRoutes from "./routes/options.js";
import { startEngine } from "./lib/engine.js";
import { instruments } from "./lib/instruments.js";
import { angelEnabled } from "./lib/angel.js";

const PROD = process.env.NODE_ENV === "production";
const { MONGO_URI, JWT_SECRET } = process.env;
if (!MONGO_URI || !JWT_SECRET || (PROD && JWT_SECRET.length < 32)) {
  console.error("Missing config: set MONGO_URI and JWT_SECRET (min 32 chars in production). See .env.example");
  process.exit(1);
}

const app = express();
app.set("trust proxy", 1); // behind Cloud Run / load balancer
app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
      },
    },
  })
);

// Same-origin in production (frontend is served by this server). Extra origins via CORS_ORIGIN.
const origins = (process.env.CORS_ORIGIN || (PROD ? "" : "http://localhost:5173")).split(",").filter(Boolean);
app.use(cors({ origin: origins.length ? origins : false }));
app.use(express.json({ limit: "20kb" }));

app.use("/api/", rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: "draft-8", legacyHeaders: false }));
app.use(
  "/api/auth/",
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { msg: "Too many attempts, try again in a few minutes" },
  })
);
app.use(
  "/api/portfolio/orders",
  rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false, message: { msg: "Slow down — max 60 orders per minute" } })
);

app.use("/api/auth", authRoutes);
app.use("/api/market", marketRoutes);
app.use("/api/portfolio", portfolioRoutes);
app.use("/api/options", optionRoutes);
app.get("/api/health", (req, res) =>
  res.json({ ok: true, db: mongoose.connection.readyState === 1, optionData: angelEnabled() ? "angel" : "calculated" })
);
app.use("/api", (req, res) => res.status(404).json({ msg: "Not found" }));

// Serve the built React app (npm run build -> /dist) with SPA fallback.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  app.get("/", (req, res) => res.send("Backend running... (build the frontend to serve it from here)"));
}

app.use((err, req, res, next) => {
  console.error("Unhandled:", err);
  if (res.headersSent) return next(err);
  res.status(500).json({ msg: "Something went wrong" });
});

const PORT = process.env.PORT || 5000;
mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(PORT, () => console.log(`Server started on port ${PORT}`));
    startEngine();
    instruments().catch(() => {}); // warm the F&O instrument master
    console.log(angelEnabled() ? "Option data: Angel One SmartAPI" : "Option data: calculated (set ANGEL_* in .env for live data)");
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  });
