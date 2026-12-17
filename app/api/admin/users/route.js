import { ok, fail, requireDb, isAdminRequest } from "../../../../lib/server.js";
import { adminConfigured } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!adminConfigured()) {
    return fail("admin_not_configured", 503, {
      message: "Admin login not configured — set ADMIN_EMAIL and ADMIN_PASSWORD_HASH in Vercel env.",
    });
  }
  if (!isAdminRequest(req)) return fail("Admin sign-in required.", 401);
  const { sql, response } = await requireDb();
  if (response) return response;
  const params = new URL(req.url).searchParams;
  const search = (params.get("search") || "").trim().toLowerCase();
  const platform = params.get("platform") || "";
  const like = `%${search}%`;
  const rows = await sql`
    SELECT u.id, u.name, u.email, u.platform, u.created_at, u.last_active_at,
      a.health_score, a.steps, a.water_ml, a.sleep_minutes, a.workouts, a.date AS activity_date
    FROM users u
    LEFT JOIN LATERAL (
      SELECT * FROM daily_activity WHERE user_id = u.id ORDER BY date DESC LIMIT 1
    ) a ON true
    WHERE (${search} = '' OR lower(u.name) LIKE ${like} OR lower(u.email) LIKE ${like})
      AND (${platform} = '' OR u.platform = ${platform})
    ORDER BY u.last_active_at DESC
    LIMIT 500`;
  return ok({
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      platform: u.platform,
      createdAt: new Date(u.created_at).toISOString(),
      lastActiveAt: new Date(u.last_active_at).toISOString(),
      latest: u.activity_date
        ? {
            date: u.activity_date instanceof Date ? u.activity_date.toISOString().slice(0, 10) : String(u.activity_date).slice(0, 10),
            healthScore: u.health_score ?? 0,
            steps: u.steps ?? 0,
            waterMl: u.water_ml ?? 0,
            sleepMinutes: u.sleep_minutes ?? 0,
            workouts: Array.isArray(u.workouts) ? u.workouts.length : 0,
          }
        : null,
    })),
  });
}
