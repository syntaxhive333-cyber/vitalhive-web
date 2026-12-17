import { ok, fail, requireDb, publicUser, setAuthCookie, readJson, logEvent, touchUser } from "../../../../lib/server.js";
import { verifyPassword, newToken, hashToken, validateLogin } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const body = await readJson(req);
  const invalid = validateLogin(body);
  if (invalid) return fail(invalid, 400);
  const { sql, response } = await requireDb();
  if (response) return response;
  const email = String(body.email).trim().toLowerCase();
  const rows = await sql`SELECT * FROM users WHERE email = ${email} LIMIT 1`;
  const user = rows[0];
  if (!user || !verifyPassword(body.password, user.password_hash)) {
    return fail("Email or password is incorrect.", 401);
  }
  const platform = ["android", "ios"].includes(body.platform) ? body.platform : user.platform;
  const token = newToken();
  await sql`INSERT INTO sessions (token_hash, user_id, platform) VALUES (${hashToken(token)}, ${user.id}, ${platform})`;
  await touchUser(sql, user.id, platform);
  await logEvent(sql, user.id, "login", { platform });
  const fresh = await sql`SELECT * FROM users WHERE id = ${user.id} LIMIT 1`;
  return setAuthCookie(ok({ token, user: publicUser(fresh[0]) }), token);
}
