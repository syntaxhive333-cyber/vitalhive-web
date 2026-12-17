import { ok, fail, requireDb, getAuthUser, readJson, touchUser, logEvent, validDateStr } from "../../../lib/server.js";
import { findFood, nutritionFor } from "../../../lib/foods.js";

export const dynamic = "force-dynamic";

function mapEntry(r) {
  return {
    id: r.id,
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date).slice(0, 10),
    foodId: r.food_id,
    name: r.name,
    grams: Number(r.grams),
    kcal: r.kcal,
    protein: Number(r.protein),
    carbs: Number(r.carbs),
    fat: Number(r.fat),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function GET(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const date = new URL(req.url).searchParams.get("date") || new Date().toISOString().slice(0, 10);
  if (!validDateStr(date)) return fail("date must be YYYY-MM-DD.", 400);
  const rows = await sql`SELECT * FROM food_log WHERE user_id = ${user.id} AND date = ${date} ORDER BY created_at ASC`;
  const entries = rows.map(mapEntry);
  return ok({ date, entries, totalKcal: entries.reduce((s, e) => s + e.kcal, 0) });
}

export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const body = await readJson(req);
  const date = body.date || new Date().toISOString().slice(0, 10);
  if (!validDateStr(date)) return fail("date must be YYYY-MM-DD.", 400);
  const food = findFood(body.foodId || body.name);
  let entry;
  if (food) {
    const n = nutritionFor(food, body.grams);
    entry = { foodId: food.id, name: food.name, ...n };
  } else if (body.name && Number(body.kcal) >= 0) {
    // Custom food with a user-provided estimate.
    entry = {
      foodId: null,
      name: String(body.name).slice(0, 80),
      grams: Math.min(2000, Math.max(1, Number(body.grams) || 100)),
      kcal: Math.round(Math.min(10000, Number(body.kcal) || 0)),
      protein: Number(body.protein) || 0,
      carbs: Number(body.carbs) || 0,
      fat: Number(body.fat) || 0,
    };
  } else {
    return fail("Food not found. Search the database or provide a name with a kcal estimate.", 404);
  }
  const rows = await sql`
    INSERT INTO food_log (user_id, date, food_id, name, grams, kcal, protein, carbs, fat)
    VALUES (${user.id}, ${date}, ${entry.foodId}, ${entry.name}, ${entry.grams}, ${entry.kcal},
      ${entry.protein}, ${entry.carbs}, ${entry.fat})
    RETURNING *`;
  const totals = await sql`SELECT COALESCE(SUM(kcal),0)::int AS total FROM food_log WHERE user_id = ${user.id} AND date = ${date}`;
  await touchUser(sql, user.id);
  await logEvent(sql, user.id, "food_logged", { name: entry.name, kcal: entry.kcal });
  return ok({ entry: mapEntry(rows[0]), totalKcal: totals[0].total }, 201);
}
