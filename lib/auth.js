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

// Admin credential sources, in priority order:
// 1. DB row in admin_users, created once via the /admin first-time setup flow
//    (scrypt hash only — the user never has to generate a hash themselves).
// 2. Legacy env fallback: ADMIN_EMAIL + ADMIN_PASSWORD_HASH (scrypt format
//    from `npm run hash-admin`) or ADMIN_PASSWORD.
// adminConfigured() reports the env fallback only; DB state is checked in
// lib/admin-auth.js. ADMIN_EMAIL locks/prefills the setup + login email.
export function adminConfigured(env = process.env) {
  return Boolean(env.ADMIN_EMAIL && (env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD));
}

export function adminEnvEmail(env = process.env) {
  const email = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
  return email || null;
}

export function verifyAdmin(email, password, env = process.env) {
  if (!adminConfigured(env)) return false;
  if (!safeEqual(String(email || "").trim().toLowerCase(), String(env.ADMIN_EMAIL).trim().toLowerCase())) return false;
  if (env.ADMIN_PASSWORD_HASH) return verifyPassword(password || "", env.ADMIN_PASSWORD_HASH);
  return safeEqual(password || "", env.ADMIN_PASSWORD);
}

// Verify against a stored DB credential ({ email, passwordHash }). The stored
// email is the identity once setup has happened; env email is not re-checked,
// so a later ADMIN_EMAIL change cannot lock the admin out.
export function verifyAdminCredential(email, password, credential) {
  if (!credential?.email || !credential?.passwordHash) return false;
  if (!safeEqual(String(email || "").trim().toLowerCase(), String(credential.email).trim().toLowerCase())) return false;
  return verifyPassword(password || "", credential.passwordHash);
}

export const ADMIN_PASSWORD_MIN_LENGTH = 10;

export function validateAdminSetup({ email, password, confirmPassword } = {}, env = process.env) {
  const lockedEmail = adminEnvEmail(env);
  const effectiveEmail = lockedEmail || String(email || "").trim().toLowerCase();
  if (!isValidEmail(effectiveEmail)) return "Please enter a valid admin email address.";
  if (lockedEmail && email && String(email).trim().toLowerCase() !== lockedEmail) {
    return "Admin email is locked to the configured ADMIN_EMAIL.";
  }
  if (!password || String(password).length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `Admin password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`;
  }
  if (confirmPassword !== undefined && String(confirmPassword) !== String(password)) {
    return "Passwords do not match.";
  }
  return null;
}

/**
 * Small in-memory failure rate limiter (per server instance — reasonable
 * protection for admin login/setup without extra infra). Only failures
 * count; a success resets the key. Never stores passwords.
 */
export function createRateLimiter({ limit = 8, windowMs = 15 * 60 * 1000 } = {}) {
  const buckets = new Map();
  const prune = (key, now) => {
    const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length) buckets.set(key, arr);
    else buckets.delete(key);
    return arr;
  };
  return {
    check(key, now = Date.now()) {
      const arr = prune(String(key), now);
      if (arr.length >= limit) {
        return { allowed: false, retryAfterMs: Math.max(1000, windowMs - (now - arr[0])) };
      }
      return { allowed: true, retryAfterMs: 0 };
    },
    recordFailure(key, now = Date.now()) {
      const k = String(key);
      const arr = prune(k, now);
      arr.push(now);
      buckets.set(k, arr);
      return arr.length;
    },
    reset(key) {
      buckets.delete(String(key));
    },
  };
}

// Signed, expiring admin cookie value (no server-side admin session table needed).
function adminSecret(env = process.env) {
  return env.SESSION_SECRET || env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD || "";
}

export function adminSessionConfigured(env = process.env) {
  return Boolean(adminSecret(env));
}

export function signAdminToken(env = process.env, now = Date.now()) {
  const exp = now + 1000 * 60 * 60 * 12; // 12h
  const payload = `admin.${exp}`;
  const sig = createHmac("sha256", adminSecret(env)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token, env = process.env, now = Date.now()) {
  // Token validity only needs the signing secret: with DB-stored credentials
  // there may be no ADMIN_PASSWORD_HASH env at all (SESSION_SECRET signs).
  if (!token || !adminSecret(env)) return false;
  const parts = String(token).split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = createHmac("sha256", adminSecret(env)).update(`admin.${parts[1]}`).digest("base64url");
  return safeEqual(parts[2], expected);
}
