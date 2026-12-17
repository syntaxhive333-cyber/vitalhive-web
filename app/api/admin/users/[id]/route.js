import { ok, fail, requireDb, isAdminRequest, publicUser, mapDay } from "../../../../../lib/server.js";
import { summarize } from "../../../../../lib/health.js";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  if (!isAdminRequest(req)) return fail("Admin sign-in required.", 401);
  const { sql, response } = await requireDb();
  if (response) return response;
  const { id } = await params;
  const rows = await sql`SELECT * FROM users WHERE id = ${id} LIMIT 1`;
  if (!rows.length) return fail("User not found.", 404);
  const user = rows[0];
  const activity = await sql`
    SELECT * FROM daily_activity WHERE user_id = ${id}
    AND date >= CURRENT_DATE - 29 ORDER BY date ASC`;
  const days = activity.map(mapDay);
  const events = await sql`
    SELECT type, metadata, created_at FROM activity_events
    WHERE user_id = ${id} ORDER BY created_at DESC LIMIT 30`;
  const food = await sql`
    SELECT date, name, grams, kcal FROM food_log
    WHERE user_id = ${id} ORDER BY created_at DESC LIMIT 20`;
  const medicines = await sql`
    SELECT name, dose, times FROM medicines WHERE user_id = ${id} AND active = true`;
  const [mealStats] = await sql`
    SELECT COUNT(*)::int AS meals_count,
      COALESCE(ROUND(AVG(total_kcal)), 0)::int AS avg_meal_kcal
    FROM meal_photos WHERE user_id = ${id}`;
  const summary = summarize(days, user.profile, new Date().toISOString().slice(0, 10));
  return ok({
    user: publicUser(user),
    days,
    streak: summary.streak,
    badges: summary.badges,
    events: events.map((e) => ({
      type: e.type,
      metadata: e.metadata || {},
      createdAt: new Date(e.created_at).toISOString(),
    })),
    recentFood: food.map((f) => ({
      date: f.date instanceof Date ? f.date.toISOString().slice(0, 10) : String(f.date).slice(0, 10),
      name: f.name, grams: Number(f.grams), kcal: f.kcal,
    })),
    mealsCount: mealStats?.meals_count ?? 0,
    avgMealKcal: mealStats?.meals_count ? mealStats.avg_meal_kcal : null,
    medicines: medicines.map((m) => ({ name: m.name, dose: m.dose, times: m.times || [] })),
  });
}
