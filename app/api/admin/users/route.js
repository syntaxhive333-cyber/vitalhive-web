import { ok, fail, requireDb, isAdminRequest } from "../../../../lib/server.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!isAdminRequest(req)) return fail("Admin sign-in required.", 401);
  const { sql, response } = await requireDb();
  if (response) return response;
  const params = new URL(req.url).searchParams;
  const search = (params.get("search") || "").trim().toLowerCase();
  const platform = params.get("platform") || "";
  const like = `%${search}%`;
  const rows = await sql`
    SELECT u.id, u.name, u.email, u.platform, u.created_at, u.last_active_at,
      a.health_score, a.steps, a.distance_km, a.avg_speed_kmh, a.max_speed_kmh, a.tracking_source,
      a.water_ml, a.sleep_minutes, a.workouts, a.date AS activity_date,
      m.meals_count, m.avg_meal_kcal
    FROM users u
    LEFT JOIN LATERAL (
      SELECT * FROM daily_activity WHERE user_id = u.id ORDER BY date DESC LIMIT 1
    ) a ON true
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS meals_count,
        COALESCE(ROUND(AVG(total_kcal)), 0)::int AS avg_meal_kcal
      FROM meal_photos WHERE user_id = u.id
    ) m ON true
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
      mealsCount: u.meals_count ?? 0,
      avgMealKcal: u.meals_count ? u.avg_meal_kcal : null,
      latest: u.activity_date
        ? {
            date: u.activity_date instanceof Date ? u.activity_date.toISOString().slice(0, 10) : String(u.activity_date).slice(0, 10),
            healthScore: u.health_score ?? 0,
            steps: u.steps ?? 0,
            distanceKm: Number(u.distance_km ?? 0),
            avgSpeedKmh: Number(u.avg_speed_kmh ?? 0),
            maxSpeedKmh: Number(u.max_speed_kmh ?? 0),
            trackingSource: u.tracking_source ?? null,
            waterMl: u.water_ml ?? 0,
            sleepMinutes: u.sleep_minutes ?? 0,
            workouts: Array.isArray(u.workouts) ? u.workouts.length : 0,
          }
        : null,
    })),
  });
}
