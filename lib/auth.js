// Password hashing (scrypt), session tokens, validation, admin guard.
// Pure node:crypto — no external dependency, unit-tested in tests/core.test.mjs.
import { randomBytes, scryptSync, timingSafeEqual, createHash, createHmac } from "node:crypto";

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const expected = Buffer.from(parts[2], "hex");
    const actual = scryptSync(String(password), parts[1], 64);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function newToken() {
  return randomBytes(32).toString("base64url");
}

// Sessions are stored hashed at rest; the raw token only lives on the device/cookie.
export function hashToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

export function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.length <= 254;
}

export function validateSignup({ name, email, password, platform } = {}) {
  if (!name || String(name).trim().length < 2) return "Please enter your name.";
  if (!isValidEmail(email || "")) return "Please enter a valid email address.";
  if (!password || String(password).length < 8) return "Password must be at least 8 characters.";
  if (platform && !["android", "ios"].includes(platform)) return "Platform must be android or ios.";
  return null;
}

export function validateLogin({ email, password } = {}) {
  if (!isValidEmail(email || "")) return "Please enter a valid email address.";
  if (!password) return "Please enter your password.";
  return null;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    // still burn a comparison to avoid trivial length timing signal
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

// Admin is configured purely from env: ADMIN_EMAIL + ADMIN_PASSWORD_HASH
// (preferred, scrypt format from `npm run hash-admin`) or ADMIN_PASSWORD.
export function adminConfigured(env = process.env) {
  return Boolean(env.ADMIN_EMAIL && (env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD));
}

export function verifyAdmin(email, password, env = process.env) {
  if (!adminConfigured(env)) return false;
  if (!safeEqual(String(email || "").trim().toLowerCase(), String(env.ADMIN_EMAIL).trim().toLowerCase())) return false;
  if (env.ADMIN_PASSWORD_HASH) return verifyPassword(password || "", env.ADMIN_PASSWORD_HASH);
  return safeEqual(password || "", env.ADMIN_PASSWORD);
}

// Signed, expiring admin cookie value (no server-side admin session table needed).
function adminSecret(env = process.env) {
  return env.SESSION_SECRET || env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD || "";
}

export function signAdminToken(env = process.env, now = Date.now()) {
  const exp = now + 1000 * 60 * 60 * 12; // 12h
  const payload = `admin.${exp}`;
  const sig = createHmac("sha256", adminSecret(env)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token, env = process.env, now = Date.now()) {
  if (!token || !adminConfigured(env) || !adminSecret(env)) return false;
  const parts = String(token).split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = createHmac("sha256", adminSecret(env)).update(`admin.${parts[1]}`).digest("base64url");
  return safeEqual(parts[2], expected);
}
