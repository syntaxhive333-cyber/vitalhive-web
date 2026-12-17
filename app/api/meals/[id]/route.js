import { ok, fail, requireDb, getAuthUser, readJson, touchUser, logEvent } from "../../../../lib/server.js";
import {
  createMealRepo, getOwnedMeal, patchMeal, deleteMeal, mapMealDetail, MealError,
} from "../../../../lib/meals.js";

export const dynamic = "force-dynamic";

/**
 * Meal Journal detail. Ownership is enforced on every verb: another
 * user's meal returns 404, exactly like a missing one.
 * GET    -> { ok, meal:{id,imageDataUrl,thumbDataUrl,mealName,description,
 *                        kcal,healthScore,portionMultiplier,ai,createdAt} }
 * PATCH  { description?, portionMultiplier? } — portionMultiplier is the
 *        absolute multiplier vs the original scan (0.5/1/1.5/2…); the
 *        stored analysis and its linked food_log row rescale together.
 * DELETE -> removes the meal and its linked food_log row.
 */
async function authed(req) {
  const { sql, response } = await requireDb();
  if (response) return { response };
  const user = await getAuthUser(req, sql);
  if (!user) return { response: fail("Not signed in.", 401) };
  return { sql, user, repo: createMealRepo(sql) };
}

export async function GET(req, { params }) {
  const { repo, user, response } = await authed(req);
  if (response) return response;
  const { id } = await params;
  const row = await getOwnedMeal(repo, user.id, id);
  if (!row) return fail("Meal not found.", 404);
  return ok({ meal: mapMealDetail(row) });
}

export async function PATCH(req, { params }) {
  const { sql, repo, user, response } = await authed(req);
  if (response) return response;
  const { id } = await params;
  const body = await readJson(req);
  try {
    const row = await patchMeal(repo, user.id, id, {
      description: body.description,
      portionMultiplier: body.portionMultiplier,
    });
    if (!row) return fail("Meal not found.", 404);
    await touchUser(sql, user.id);
    return ok({ meal: mapMealDetail(row) });
  } catch (err) {
    if (err instanceof MealError) return fail(err.code, err.status, { message: err.message });
    throw err;
  }
}

export async function DELETE(req, { params }) {
  const { sql, repo, user, response } = await authed(req);
  if (response) return response;
  const { id } = await params;
  const deleted = await deleteMeal(repo, user.id, id);
  if (!deleted) return fail("Meal not found.", 404);
  await touchUser(sql, user.id);
  await logEvent(sql, user.id, "meal_deleted", { mealId: id });
  return ok({ deleted: true, id });
}
