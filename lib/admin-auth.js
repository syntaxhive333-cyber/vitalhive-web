// DB-backed admin credential + first-time setup (server-side only).
// The admin password is created once from the /admin setup screen and stored
// as a scrypt hash in the singleton admin_users row. Login checks the DB
// hash first and falls back to the legacy ADMIN_PASSWORD_HASH /
// ADMIN_PASSWORD env vars. Passwords are never logged or returned.
import {
  adminConfigured,
  adminEnvEmail,
  createRateLimiter,
  hashPassword,
  validateAdminSetup,
  verifyAdmin,
  verifyAdminCredential,
} from "./auth.js";

// Shared per-instance limiters for the admin auth endpoints.
export const adminLoginLimiter = createRateLimiter({ limit: 8, windowMs: 15 * 60 * 1000 });
export const adminSetupLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });

export function clientIp(req) {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0].trim();
  return first || req.headers.get("x-real-ip") || "unknown";
}

export async function getAdminCredential(sql) {
  const rows = await sql`
    SELECT email, password_hash FROM admin_users WHERE id = 1 LIMIT 1`;
  if (!rows.length) return null;
  return { email: rows[0].email, passwordHash: rows[0].password_hash };
}

/**
 * Setup is required only when there is no DB credential AND no legacy env
 * credential. `email` is the locked ADMIN_EMAIL (prefill) when configured.
 */
export async function adminSetupState(sql, env = process.env) {
  const credential = sql ? await getAdminCredential(sql) : null;
  const envConfigured = adminConfigured(env);
  return {
    configured: Boolean(credential || envConfigured),
    setupRequired: !credential && !envConfigured,
    email: credential?.email || adminEnvEmail(env),
  };
}

/**
 * Create the one-time admin credential. Returns { ok:true, email } or
 * { ok:false, status, error, message }. Refuses with 409 forever after a
 * credential exists (DB row or legacy env), including under races: the
 * singleton primary key + ON CONFLICT DO NOTHING makes only one insert win.
 */
export async function createAdminCredential(sql, { email, password, confirmPassword } = {}, env = process.env) {
  const validationError = validateAdminSetup({ email, password, confirmPassword }, env);
  if (validationError) {
    return { ok: false, status: 400, error: "validation", message: validationError };
  }
  if (adminConfigured(env)) {
    return {
      ok: false, status: 409, error: "admin_already_configured",
      message: "Admin login is already configured. Sign in instead.",
    };
  }
  const effectiveEmail = adminEnvEmail(env) || String(email).trim().toLowerCase();
  const passwordHash = hashPassword(password);
  const rows = await sql`
    INSERT INTO admin_users (id, email, password_hash)
    VALUES (1, ${effectiveEmail}, ${passwordHash})
    ON CONFLICT (id) DO NOTHING
    RETURNING email`;
  if (!rows.length) {
    return {
      ok: false, status: 409, error: "admin_already_configured",
      message: "Admin password has already been created. Sign in instead.",
    };
  }
  return { ok: true, email: rows[0].email };
}

/** DB hash first, legacy env fallback. `sql` may be null (DB pending). */
export async function verifyAdminLogin(sql, email, password, env = process.env) {
  if (sql) {
    const credential = await getAdminCredential(sql);
    if (credential) return verifyAdminCredential(email, password, credential);
  }
  return verifyAdmin(email, password, env);
}
