import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createRateLimiter,
  hashPassword,
  signAdminToken,
  validateAdminSetup,
  verifyAdminToken,
} from "../lib/auth.js";
import {
  adminSetupState,
  createAdminCredential,
  verifyAdminLogin,
} from "../lib/admin-auth.js";

// Minimal mock of the Neon tagged-template sql client for admin_users.
function makeMockSql() {
  let row = null;
  const sql = async (strings, ...values) => {
    const query = strings.join("?");
    if (query.includes("SELECT email, password_hash FROM admin_users")) {
      return row ? [row] : [];
    }
    if (query.includes("INSERT INTO admin_users")) {
      if (row) return []; // ON CONFLICT (id) DO NOTHING
      const [email, passwordHash] = values;
      row = { email, password_hash: passwordHash };
      return [{ email }];
    }
    throw new Error(`unexpected query: ${query}`);
  };
  sql.row = () => row;
  return sql;
}

const envEmailOnly = { ADMIN_EMAIL: "syntaxhive333@gmail.com", SESSION_SECRET: "test-secret" };

test("admin setup: required once, creates scrypt hash, then permanently refused", async () => {
  const sql = makeMockSql();
  const before = await adminSetupState(sql, envEmailOnly);
  assert.equal(before.setupRequired, true);
  assert.equal(before.configured, false);
  assert.equal(before.email, "syntaxhive333@gmail.com"); // locked/prefilled

  const created = await createAdminCredential(sql, {
    email: "syntaxhive333@gmail.com",
    password: "strong-admin-pass",
    confirmPassword: "strong-admin-pass",
  }, envEmailOnly);
  assert.equal(created.ok, true);
  assert.equal(created.email, "syntaxhive333@gmail.com");
  assert.match(sql.row().password_hash, /^scrypt\$/);
  assert.ok(!sql.row().password_hash.includes("strong-admin-pass"));

  const after = await adminSetupState(sql, envEmailOnly);
  assert.equal(after.setupRequired, false);
  assert.equal(after.configured, true);

  const second = await createAdminCredential(sql, {
    email: "syntaxhive333@gmail.com",
    password: "another-password",
    confirmPassword: "another-password",
  }, envEmailOnly);
  assert.equal(second.ok, false);
  assert.equal(second.status, 409);
  assert.equal(second.error, "admin_already_configured");
});

test("admin login: DB hash first, wrong password/email rejected", async () => {
  const sql = makeMockSql();
  await createAdminCredential(sql, {
    password: "strong-admin-pass",
    confirmPassword: "strong-admin-pass",
  }, envEmailOnly); // email locked from env, not required in body

  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "strong-admin-pass", envEmailOnly), true);
  assert.equal(await verifyAdminLogin(sql, "SYNTAXHIVE333@gmail.com", "strong-admin-pass", envEmailOnly), true);
  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "wrong-password", envEmailOnly), false);
  assert.equal(await verifyAdminLogin(sql, "other@example.com", "strong-admin-pass", envEmailOnly), false);

  // DB credential wins over a legacy env hash with a different password.
  const envWithHash = { ...envEmailOnly, ADMIN_PASSWORD_HASH: hashPassword("legacy-env-pass") };
  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "strong-admin-pass", envWithHash), true);
  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "legacy-env-pass", envWithHash), false);
});

test("admin login: legacy ADMIN_PASSWORD_HASH env fallback, setup refused", async () => {
  const sql = makeMockSql();
  const env = { ...envEmailOnly, ADMIN_PASSWORD_HASH: hashPassword("legacy-env-pass") };

  const state = await adminSetupState(sql, env);
  assert.equal(state.setupRequired, false);
  assert.equal(state.configured, true);

  const created = await createAdminCredential(sql, {
    password: "strong-admin-pass",
    confirmPassword: "strong-admin-pass",
  }, env);
  assert.equal(created.ok, false);
  assert.equal(created.status, 409);
  assert.equal(sql.row(), null);

  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "legacy-env-pass", env), true);
  assert.equal(await verifyAdminLogin(null, "syntaxhive333@gmail.com", "legacy-env-pass", env), true);
  assert.equal(await verifyAdminLogin(sql, "syntaxhive333@gmail.com", "wrong", env), false);
});

test("admin setup validation: length, confirm match, locked email", async () => {
  assert.match(validateAdminSetup({ password: "short", confirmPassword: "short" }, envEmailOnly), /at least 10/);
  assert.match(
    validateAdminSetup({ password: "strong-admin-pass", confirmPassword: "different-pass" }, envEmailOnly),
    /do not match/
  );
  assert.match(
    validateAdminSetup({ email: "other@example.com", password: "strong-admin-pass", confirmPassword: "strong-admin-pass" }, envEmailOnly),
    /locked/
  );
  assert.equal(
    validateAdminSetup({ password: "strong-admin-pass", confirmPassword: "strong-admin-pass" }, envEmailOnly),
    null
  );

  const sql = makeMockSql();
  const bad = await createAdminCredential(sql, { password: "short", confirmPassword: "short" }, envEmailOnly);
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 400);
  assert.equal(sql.row(), null);
});

test("admin session token works with SESSION_SECRET only (no hash env)", () => {
  const token = signAdminToken(envEmailOnly, 1_000_000);
  assert.equal(verifyAdminToken(token, envEmailOnly, 1_000_001), true);
  assert.equal(verifyAdminToken(token, { ADMIN_EMAIL: "syntaxhive333@gmail.com" }, 1_000_001), false);
  assert.equal(verifyAdminToken(token, { SESSION_SECRET: "other-secret" }, 1_000_001), false);
});

test("admin rate limiter: failures block, window expiry and reset unblock", () => {
  const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
  const t0 = 1_000_000;
  assert.equal(limiter.check("1.2.3.4", t0).allowed, true);
  limiter.recordFailure("1.2.3.4", t0);
  limiter.recordFailure("1.2.3.4", t0 + 1000);
  assert.equal(limiter.check("1.2.3.4", t0 + 2000).allowed, true);
  limiter.recordFailure("1.2.3.4", t0 + 2000);
  const blocked = limiter.check("1.2.3.4", t0 + 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.equal(limiter.check("5.6.7.8", t0 + 3000).allowed, true); // per-IP
  assert.equal(limiter.check("1.2.3.4", t0 + 61_000).allowed, true); // window passed
  limiter.recordFailure("9.9.9.9", t0);
  limiter.reset("9.9.9.9");
  assert.equal(limiter.check("9.9.9.9", t0).allowed, true);
});
