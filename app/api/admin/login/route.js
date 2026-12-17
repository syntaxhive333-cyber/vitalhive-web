import { ok, fail, readJson, requireDb, setAdminCookie } from "../../../../lib/server.js";
import { adminConfigured, adminSessionConfigured, signAdminToken } from "../../../../lib/auth.js";
import {
  adminLoginLimiter,
  adminSetupState,
  clientIp,
  verifyAdminLogin,
} from "../../../../lib/admin-auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const ip = clientIp(req);
  const limit = adminLoginLimiter.check(ip);
  if (!limit.allowed) {
    return fail("rate_limited", 429, {
      message: "Too many sign-in attempts. Please wait a few minutes and try again.",
      retryAfterSeconds: Math.ceil(limit.retryAfterMs / 1000),
    });
  }
  if (!adminSessionConfigured()) {
    return fail("admin_not_configured", 503, {
      message: "Admin login not configured — set SESSION_SECRET in Vercel env, then redeploy.",
    });
  }

  // DB credential is checked first; the legacy env hash is the fallback and
  // keeps working even while the database is pending/unreachable.
  const { sql, response } = await requireDb();
  if (response && !adminConfigured()) return response;

  const body = await readJson(req);
  const verified = await verifyAdminLogin(sql, body.email, body.password);
  if (!verified) {
    adminLoginLimiter.recordFailure(ip);
    if (sql) {
      const state = await adminSetupState(sql);
      if (state.setupRequired) {
        return fail("admin_setup_required", 409, {
          message: "No admin password exists yet — create one from the setup screen.",
          setupRequired: true,
          email: state.email,
        });
      }
    }
    return fail("Admin email or password is incorrect.", 401);
  }
  adminLoginLimiter.reset(ip);
  const token = signAdminToken();
  return setAdminCookie(ok({ token }), token);
}
