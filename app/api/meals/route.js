import { ok, fail, requireDb, getAuthUser, validDateStr } from "../../../lib/server.js";
import { createMealRepo, listMeals } from "../../../lib/meals.js";

export const dynamic = "force-dynamic";

/**
 * GET /api/meals?date=YYYY-MM-DD&limit=30&offset=0 — Meal Journal list
 * (own meals only, newest first). date filters by the day the meal was
 * saved; todayCount/todayKcal always describe today.
 * -> { ok, total, todayCount, todayKcal,
 *      meals:[{id,thumbDataUrl,mealName,description,kcal,healthScore,createdAt}] }
 */
export async function GET(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const params = new URL(req.url).searchParams;
  const date = params.get("date") || null;
  if (date && !validDateStr(date)) return fail("date must be YYYY-MM-DD.", 400);
  const result = await listMeals(createMealRepo(sql), user.id, {
    date,
    limit: params.get("limit"),
    offset: params.get("offset"),
  });
  return ok(result);
}
