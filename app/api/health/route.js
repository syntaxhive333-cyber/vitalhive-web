import { ok } from "../../../lib/server.js";
import { dbConfigured, ensureDb } from "../../../lib/db.js";
import { aiConfigured } from "../../../lib/ai.js";

export const dynamic = "force-dynamic";

export async function GET() {
  let db = "pending";
  if (dbConfigured()) {
    try {
      const sql = await ensureDb();
      await sql`SELECT 1 AS one`;
      db = "connected";
    } catch {
      db = "unavailable";
    }
  }
  return ok({ db, ai: aiConfigured() ? "gemini" : "rules-fallback", version: "1.0.0", service: "vitalhive-web" });
}
