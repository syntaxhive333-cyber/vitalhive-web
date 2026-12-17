import { ok, fail, readJson } from "../../../../lib/server.js";
import { adminConfigured, verifyAdmin, signAdminToken } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  if (!adminConfigured()) {
    return fail("admin_not_configured", 503, {
      message: "Admin login not configured — set ADMIN_EMAIL and ADMIN_PASSWORD_HASH in Vercel env.",
    });
  }
  const body = await readJson(req);
  if (!verifyAdmin(body.email, body.password)) {
    return fail("Admin email or password is incorrect.", 401);
  }
  const token = signAdminToken();
  const res = ok({ token });
  res.cookies.set("vh_admin", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
