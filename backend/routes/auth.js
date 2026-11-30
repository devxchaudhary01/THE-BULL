import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const publicUser = (u) => ({
  id: String(u._id),
  clientId: `TB${String(u._id).slice(-6).toUpperCase()}`,
  name: u.name,
  email: u.email,
  balance: u.balance,
  createdAt: u.createdAt,
});
const sign = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: "7d" });

/* REGISTER */
router.post("/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || name.length > 60) return res.status(400).json({ msg: "Enter your name (max 60 characters)" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ msg: "Enter a valid email" });
    if (password.length < 6 || password.length > 128)
      return res.status(400).json({ msg: "Password must be 6–128 characters" });
    if (await User.exists({ email })) return res.status(400).json({ msg: "Email already registered" });

    const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
    res.status(201).json({ token: sign(user), user: publicUser(user) });
  } catch (err) {
    console.error("register:", err.message);
    res.status(500).json({ msg: "Could not create account, try again" });
  }
});

/* LOGIN */
router.post("/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await User.findOne({ email });
    // Same message for both cases so emails can't be enumerated.
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(400).json({ msg: "Invalid email or password" });

    res.json({ token: sign(user), user: publicUser(user) });
  } catch (err) {
    console.error("login:", err.message);
    res.status(500).json({ msg: "Login failed, try again" });
  }
});

/* CURRENT USER (validates a stored token) */
router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ msg: "Account not found" });
  res.json({ user: publicUser(user) });
});

/* UPDATE PROFILE { name } */
router.patch("/me", requireAuth, async (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name || name.length > 60) return res.status(400).json({ msg: "Enter your name (max 60 characters)" });
  const user = await User.findByIdAndUpdate(req.userId, { name }, { new: true });
  if (!user) return res.status(401).json({ msg: "Account not found" });
  res.json({ user: publicUser(user) });
});

/* CHANGE PASSWORD { current, next } */
router.post("/password", requireAuth, async (req, res) => {
  const current = String(req.body.current || ""), next = String(req.body.next || "");
  if (next.length < 6 || next.length > 128) return res.status(400).json({ msg: "New password must be 6–128 characters" });
  const user = await User.findById(req.userId);
  if (!user || !(await bcrypt.compare(current, user.password)))
    return res.status(400).json({ msg: "Current password is incorrect" });
  user.password = await bcrypt.hash(next, 10);
  await user.save();
  res.json({ ok: true });
});

export default router;
