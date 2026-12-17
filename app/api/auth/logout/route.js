import { ok, requireDb, clearAuthCookie, tokenFromRequest } from "../../../../lib/server.js";
import { hashToken } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const token = tokenFromRequest(req);
  if (token) {
    const { sql } = await requireDb();
    if (sql) {
      try { await sql`DELETE FROM sessions WHERE token_hash = ${hashToken(token)}`; } catch { /* ignore */ }
    }
  }
  return clearAuthCookie(ok({}));
}
