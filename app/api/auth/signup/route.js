import { ok, fail, requireDb, publicUser, setAuthCookie, readJson, logEvent } from "../../../../lib/server.js";
import { hashPassword, newToken, hashToken, validateSignup } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const body = await readJson(req);
  const invalid = validateSignup(body);
  if (invalid) return fail(invalid, 400);
  const { sql, response } = await requireDb();
  if (response) return response;
  const email = String(body.email).trim().toLowerCase();
  const platform = body.platform === "android" ? "android" : "ios";
  const existing = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
  if (existing.length) return fail("An account with this email already exists. Please sign in.", 409);
  const rows = await sql`
    INSERT INTO users (name, email, password_hash, platform)
    VALUES (${String(body.name).trim()}, ${email}, ${hashPassword(body.password)}, ${platform})
    RETURNING *`;
  const user = rows[0];
  const token = newToken();
  await sql`INSERT INTO sessions (token_hash, user_id, platform) VALUES (${hashToken(token)}, ${user.id}, ${platform})`;
  await logEvent(sql, user.id, "signup", { platform });
  return setAuthCookie(ok({ token, user: publicUser(user) }, 201), token);
}
