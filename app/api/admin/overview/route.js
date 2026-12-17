import { ok, fail, requireDb, isAdminRequest } from "../../../../lib/server.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!isAdminRequest(req)) return fail("Admin sign-in required.", 401);
  const { sql, response } = await requireDb();
  if (response) return response;

  const [totals] = await sql`
    SELECT
      COUNT(*)::int AS total_users,
      COUNT(*) FILTER (WHERE platform = 'android')::int AS android_users,
      COUNT(*) FILTER (WHERE platform = 'ios')::int AS ios_users,
      COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS new_today,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS new_this_week,
      COUNT(*) FILTER (WHERE last_active_at >= now() - interval '24 hours')::int AS active_24h,
      COUNT(*) FILTER (WHERE last_active_at >= now() - interval '7 days')::int AS active_7d,
      COUNT(*) FILTER (WHERE last_active_at >= now() - interval '30 days')::int AS active_30d
    FROM users`;
  const [activity] = await sql`
    SELECT
      COUNT(DISTINCT user_id) FILTER (WHERE date = CURRENT_DATE)::int AS logged_today,
      COALESCE(ROUND(AVG(health_score) FILTER (WHERE date >= CURRENT_DATE - 6)), 0)::int AS avg_score_7d,
      COALESCE(SUM(steps) FILTER (WHERE date = CURRENT_DATE), 0)::int AS steps_today,
      COUNT(DISTINCT user_id) FILTER (WHERE date = CURRENT_DATE
        AND tracking_source IN ('health_connect','pedometer','gps','motion'))::int AS auto_tracked_today,
      COALESCE(ROUND(AVG(avg_speed_kmh) FILTER (WHERE date = CURRENT_DATE AND avg_speed_kmh > 0)::numeric, 1), 0)::float AS avg_speed_today,
      COALESCE(MAX(max_speed_kmh) FILTER (WHERE date = CURRENT_DATE), 0)::float AS max_speed_today
    FROM daily_activity`;
  const trackingSources = await sql`
    SELECT tracking_source AS source, COUNT(DISTINCT user_id)::int AS users
    FROM daily_activity
    WHERE date = CURRENT_DATE AND tracking_source IS NOT NULL
    GROUP BY tracking_source ORDER BY users DESC`;
  const signups = await sql`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
      COUNT(u.id)::int AS signups,
      COUNT(u.id) FILTER (WHERE u.platform = 'android')::int AS android,
      COUNT(u.id) FILTER (WHERE u.platform = 'ios')::int AS ios
    FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') AS d(day)
    LEFT JOIN users u ON u.created_at::date = d.day::date
    GROUP BY d.day ORDER BY d.day ASC`;
  const activitySeries = await sql`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
      COUNT(DISTINCT a.user_id)::int AS active_users,
      COALESCE(ROUND(AVG(a.health_score)), 0)::int AS avg_score
    FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') AS d(day)
    LEFT JOIN daily_activity a ON a.date = d.day::date
    GROUP BY d.day ORDER BY d.day ASC`;
  const [ai] = await sql`
    SELECT
      COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS ai_today,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS ai_7d,
      COUNT(*) FILTER (WHERE metadata->>'success' = 'true' AND created_at >= now() - interval '7 days')::int AS ai_success_7d,
      COUNT(*) FILTER (WHERE metadata->>'fallback' = 'true' AND created_at >= now() - interval '7 days')::int AS ai_fallback_7d,
      COUNT(*) FILTER (WHERE metadata->>'feature' = 'coach' AND created_at >= now() - interval '7 days')::int AS ai_coach_7d,
      COUNT(*) FILTER (WHERE metadata->>'feature' = 'plan' AND created_at >= now() - interval '7 days')::int AS ai_plan_7d,
      COUNT(*) FILTER (WHERE metadata->>'feature' = 'food_scan' AND created_at >= now() - interval '7 days')::int AS ai_food_scan_7d,
      COALESCE(SUM((metadata->>'totalTokens')::int) FILTER (WHERE created_at >= now() - interval '7 days'), 0)::int AS ai_tokens_7d
    FROM activity_events WHERE type = 'ai_usage'`;
  // Meal Journal: counts/averages only — admin never receives photos.
  const [meals] = await sql`
    SELECT
      COUNT(*)::int AS total_meals,
      COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS meals_today,
      COUNT(DISTINCT user_id)::int AS meal_users,
      COALESCE(ROUND(AVG(total_kcal)), 0)::int AS avg_meal_kcal
    FROM meal_photos`;
  const recent = await sql`
    SELECT id, name, email, platform, created_at, last_active_at FROM users
    ORDER BY created_at DESC LIMIT 8`;

  return ok({
    overview: {
      ...totals,
      ...activity,
      ...ai,
      ...meals,
      ai_source: process.env.GEMINI_API_KEY ? "gemini" : "rules-fallback",
      tracking_sources_today: trackingSources,
      signups14d: signups,
      activity14d: activitySeries,
      recentUsers: recent.map((u) => ({
        id: u.id, name: u.name, email: u.email, platform: u.platform,
        createdAt: new Date(u.created_at).toISOString(),
        lastActiveAt: new Date(u.last_active_at).toISOString(),
      })),
    },
  });
}
