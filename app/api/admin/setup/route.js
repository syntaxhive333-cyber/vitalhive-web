import { ok, fail, readJson, requireDb, setAdminCookie } from "../../../../lib/server.js";
import { adminSessionConfigured, signAdminToken } from "../../../../lib/auth.js";
import {
  adminSetupLimiter,
  adminSetupState,
  clientIp,
  createAdminCredential,
} from "../../../../lib/admin-auth.js";

export const dynamic = "force-dynamic";

// GET: does /admin need first-time setup, login, or is DB still pending?
export async function GET() {
  const { sql, response } = await requireDb();
  if (response) return response;
  const state = await adminSetupState(sql);
  return ok({
    setupRequired: state.setupRequired,
    configured: state.configured,
    email: state.email,
  });
}

// POST: create the admin password exactly once. After that this endpoint
// permanently refuses with 409 and normal login applies.
export async function POST(req) {
  const ip = clientIp(req);
  const limit = adminSetupLimiter.check(ip);
  if (!limit.allowed) {
    return fail("rate_limited", 429, {
      message: "Too many setup attempts. Please wait a few minutes and try again.",
      retryAfterSeconds: Math.ceil(limit.retryAfterMs / 1000),
    });
  }
  if (!adminSessionConfigured()) {
    return fail("admin_not_configured", 503, {
      message: "Set SESSION_SECRET in Vercel env, then redeploy, before creating the admin password.",
    });
  }
  const { sql, response } = await requireDb();
  if (response) return response;

  const body = await readJson(req);
  const result = await createAdminCredential(sql, {
    email: body.email,
    password: body.password,
    confirmPassword: body.confirmPassword,
  });
  if (!result.ok) {
    if (result.status !== 409) adminSetupLimiter.recordFailure(ip);
    return fail(result.error, result.status, { message: result.message });
  }
  adminSetupLimiter.reset(ip);
  // Sign the admin straight in after setup.
  const token = signAdminToken();
  return setAdminCookie(ok({ token, email: result.email, setupComplete: true }, 201), token);
}
