import { ok, fail, requireDb, getAuthUser, readJson, mapDay, activitySummary, touchUser, logEvent, validDateStr } from "../../../lib/server.js";
import { computeHealthScore } from "../../../lib/health.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const days = new URL(req.url).searchParams.get("days") || 7;
  const summary = await activitySummary(sql, user, days);
  return ok(summary);
}

const num = (v, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
};

export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const body = await readJson(req);
  const date = body.date || new Date().toISOString().slice(0, 10);
  if (!validDateStr(date)) return fail("date must be YYYY-MM-DD.", 400);

  const existingRows = await sql`SELECT * FROM daily_activity WHERE user_id = ${user.id} AND date = ${date} LIMIT 1`;
  const existing = existingRows[0] ? mapDay(existingRows[0]) : {};
  // Partial updates merge with the stored day (e.g. logging water only).
  const pick = (key, min, max, round = true) => {
    if (body[key] === undefined || body[key] === null) return existing[key] ?? 0;
    const v = num(body[key], min, max);
    if (v === null) return existing[key] ?? 0;
    return round ? Math.round(v) : v;
  };
  const workouts = Array.isArray(body.workouts)
    ? body.workouts.slice(0, 10).map((w) => ({
        type: String(w.type || "Workout").slice(0, 60),
        minutes: Math.round(num(w.minutes, 0, 1440) || 0),
        calories: Math.round(num(w.calories, 0, 10000) || 0),
      }))
    : existing.workouts || [];

  const day = {
    date,
    steps: pick("steps", 0, 200000),
    distanceKm: pick("distanceKm", 0, 500, false),
    calories: pick("calories", 0, 20000),
    activeMinutes: pick("activeMinutes", 0, 1440),
    waterMl: pick("waterMl", 0, 20000),
    sleepMinutes: pick("sleepMinutes", 0, 1440),
    mood: body.mood === undefined ? (existing.mood ?? null) : (num(body.mood, 1, 5) ? Math.round(num(body.mood, 1, 5)) : null),
    weightKg: body.weightKg === undefined ? (existing.weightKg ?? null) : num(body.weightKg, 20, 400),
    workouts,
  };
  day.healthScore = computeHealthScore(day, user.profile);

  const rows = await sql`
    INSERT INTO daily_activity (user_id, date, steps, distance_km, calories, active_minutes,
      water_ml, sleep_minutes, mood, weight_kg, workouts, health_score)
    VALUES (${user.id}, ${date}, ${day.steps}, ${day.distanceKm}, ${day.calories}, ${day.activeMinutes},
      ${day.waterMl}, ${day.sleepMinutes}, ${day.mood}, ${day.weightKg},
      ${JSON.stringify(workouts)}::jsonb, ${day.healthScore})
    ON CONFLICT (user_id, date) DO UPDATE SET
      steps = EXCLUDED.steps, distance_km = EXCLUDED.distance_km, calories = EXCLUDED.calories,
      active_minutes = EXCLUDED.active_minutes, water_ml = EXCLUDED.water_ml,
      sleep_minutes = EXCLUDED.sleep_minutes, mood = EXCLUDED.mood, weight_kg = EXCLUDED.weight_kg,
      workouts = EXCLUDED.workouts, health_score = EXCLUDED.health_score, updated_at = now()
    RETURNING *`;
  await touchUser(sql, user.id);
  await logEvent(sql, user.id, "activity_logged", { date, healthScore: day.healthScore });
  const summary = await activitySummary(sql, user, 7);
  return ok({ day: mapDay(rows[0]), streak: summary.streak, missions: summary.missions, badges: summary.badges });
}
