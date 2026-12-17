// Meal Journal storage: food photos + their AI analysis, per user.
//
// Double-counting design (important): saving a meal inserts ONE linked
// food_log row (meal_photos.food_log_id) for the meal's totals on that
// date, so the day's food total includes the meal exactly once — the
// journal itself is never summed into food totals separately. Deleting
// the meal deletes its linked food_log row; a portion PATCH rescales
// both the stored analysis and the linked row. Manual food-log entries
// are untouched. Admin only ever sees counts/averages, never photos.
import { scaleMealAnalysis } from "./ai.js";

export const MEAL_CAP_PER_USER = 300;
export const MAX_MEAL_IMAGE_BYTES = 1024 * 1024; // ~1 MB decoded, stored
export const MAX_MEAL_THUMB_BYTES = 256 * 1024;
export const MEAL_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

export class MealError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Decoded byte size of a base64 string (without decoding it). */
export function base64Bytes(b64) {
  const s = String(b64 || "").replace(/\s/g, "");
  if (!s) return 0;
  const padding = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((s.length * 3) / 4) - padding);
}

export function stripDataUrl(value) {
  return String(value || "").replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
}

/** Validate a meal photo for storage. Returns cleaned fields or throws MealError. */
export function validateMealImage({ imageBase64, thumbBase64, mimeType } = {}) {
  const image = stripDataUrl(imageBase64);
  const thumb = thumbBase64 ? stripDataUrl(thumbBase64) : null;
  const mime = String(mimeType || "image/jpeg");
  if (!image) throw new MealError("image_required", "A meal photo is required to save to the journal.");
  if (!MEAL_MIME_TYPES.includes(mime))
    throw new MealError("unsupported_image", "Only JPEG, PNG or WebP images are supported.", 415);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image) || (thumb && !/^[A-Za-z0-9+/]+={0,2}$/.test(thumb)))
    throw new MealError("invalid_image", "Image data is not valid base64.");
  if (base64Bytes(image) > MAX_MEAL_IMAGE_BYTES)
    throw new MealError(
      "image_too_large_to_save",
      "Photo is too large to save to the journal (max ~1 MB after compression). The analysis still works — compress and retry to save.",
      413
    );
  if (thumb && base64Bytes(thumb) > MAX_MEAL_THUMB_BYTES)
    throw new MealError("thumb_too_large", "Thumbnail is too large (max ~256 KB).", 413);
  return { imageData: image, thumbData: thumb, mime };
}

const dataUrl = (mime, b64) => (b64 ? `data:${mime || "image/jpeg"};base64,${b64}` : null);

export function mapMealListItem(row) {
  const ai = row.ai || {};
  // Prefer the small thumbnail; fall back to the full image only if it is
  // small enough not to bloat a list response.
  const thumb =
    row.thumb_data || (row.image_data && base64Bytes(row.image_data) <= 150 * 1024 ? row.image_data : null);
  return {
    id: row.id,
    thumbDataUrl: dataUrl(row.mime, thumb),
    mealName: ai.mealName || row.description || "Meal",
    description: row.description || ai.userDescription || null,
    kcal: row.total_kcal ?? ai.totals?.kcal ?? 0,
    healthScore: row.health_score ?? ai.healthScore ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function mapMealDetail(row) {
  const ai = row.ai || {};
  return {
    id: row.id,
    imageDataUrl: dataUrl(row.mime, row.image_data),
    thumbDataUrl: dataUrl(row.mime, row.thumb_data),
    mealName: ai.mealName || row.description || "Meal",
    description: row.description || ai.userDescription || null,
    kcal: row.total_kcal ?? ai.totals?.kcal ?? 0,
    healthScore: row.health_score ?? ai.healthScore ?? null,
    portionMultiplier: row.portion_multiplier != null ? Number(row.portion_multiplier) : ai.portionMultiplier ?? 1,
    ai,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

const foodLogValues = (analysis) => ({
  name: (analysis.mealName || "Meal").slice(0, 80),
  grams: Math.max(1, (analysis.items || []).reduce((s, i) => s + (i.portionGrams || 0), 0) || 100),
  kcal: Math.round(analysis.totals?.kcal || 0),
  protein: analysis.totals?.protein || 0,
  carbs: analysis.totals?.carbs || 0,
  fat: analysis.totals?.fat || 0,
});

/**
 * Service layer over a small repository interface so ownership, the cap
 * and food-log linkage are unit-testable without a database.
 * Repo: countMeals(userId), insertFoodLog(userId,date,values)->id,
 * insertMeal(row)->row, listMeals(userId,{date,limit,offset})->{rows,total},
 * todayStats(userId,dateStr)->{count,kcal}, getMeal(id)->row|null,
 * updateMeal(id,fields)->row, updateFoodLog(id,values),
 * deleteFoodLog(id,userId), deleteMeal(id,userId)
 */
export async function saveMeal(repo, userId, { imageBase64, thumbBase64, mimeType, description, analysis, date } = {}) {
  const { imageData, thumbData, mime } = validateMealImage({ imageBase64, thumbBase64, mimeType });
  if (!analysis || !Array.isArray(analysis.items) || !analysis.items.length)
    throw new MealError("analysis_required", "A meal analysis is required to save.");
  const count = await repo.countMeals(userId);
  if (count >= MEAL_CAP_PER_USER)
    throw new MealError(
      "meal_journal_full",
      `Meal Journal is full (${MEAL_CAP_PER_USER} meals). Delete some older meals to save new ones.`,
      409
    );
  const day = date || new Date().toISOString().slice(0, 10);
  const foodLogId = await repo.insertFoodLog(userId, day, foodLogValues(analysis));
  try {
    const row = await repo.insertMeal({
      userId,
      imageData,
      thumbData,
      mime,
      description: (description ?? analysis.userDescription ?? null) || null,
      ai: analysis,
      totalKcal: Math.round(analysis.totals?.kcal || 0),
      healthScore: analysis.healthScore ?? null,
      foodLogId,
      portionMultiplier: analysis.portionMultiplier ?? 1,
    });
    return row;
  } catch (err) {
    // Never leave an orphan food_log row counting calories for a meal
    // that failed to save.
    await repo.deleteFoodLog(foodLogId, userId).catch(() => {});
    throw err;
  }
}

export async function listMeals(repo, userId, { date, limit = 30, offset = 0 } = {}) {
  const lim = Math.min(100, Math.max(1, Math.round(Number(limit) || 30)));
  const off = Math.max(0, Math.round(Number(offset) || 0));
  const { rows, total } = await repo.listMeals(userId, { date: date || null, limit: lim, offset: off });
  const today = await repo.todayStats(userId, new Date().toISOString().slice(0, 10));
  return {
    total,
    todayCount: today.count,
    todayKcal: today.kcal,
    meals: rows.map(mapMealListItem),
  };
}

/** Ownership: another user's meal is indistinguishable from missing (404). */
export async function getOwnedMeal(repo, userId, id) {
  const row = await repo.getMeal(id);
  if (!row || row.user_id !== userId) return null;
  return row;
}

export async function patchMeal(repo, userId, id, { description, portionMultiplier } = {}) {
  const row = await getOwnedMeal(repo, userId, id);
  if (!row) return null;
  const fields = {};
  if (description !== undefined) {
    if (typeof description !== "string" || description.length > 500)
      throw new MealError("invalid_description", "description must be text up to 500 characters.");
    fields.description = description.trim() || null;
  }
  if (portionMultiplier !== undefined) {
    const target = Number(portionMultiplier);
    if (!Number.isFinite(target) || target < 0.1 || target > 5)
      throw new MealError("invalid_portion", "portionMultiplier must be between 0.1 and 5.");
    const current = Number(row.portion_multiplier ?? row.ai?.portionMultiplier ?? 1) || 1;
    if (target !== current) {
      const ai = scaleMealAnalysis(row.ai || {}, target / current, { portionMultiplier: target });
      ai.savedMealId = row.id;
      fields.ai = ai;
      fields.totalKcal = Math.round(ai.totals.kcal);
      fields.healthScore = ai.healthScore;
      fields.portionMultiplier = target;
      if (row.food_log_id) await repo.updateFoodLog(row.food_log_id, foodLogValues(ai));
    }
  }
  if (!Object.keys(fields).length) return row;
  return repo.updateMeal(id, fields);
}

export async function deleteMeal(repo, userId, id) {
  const row = await getOwnedMeal(repo, userId, id);
  if (!row) return false;
  if (row.food_log_id) await repo.deleteFoodLog(row.food_log_id, userId);
  await repo.deleteMeal(id, userId);
  return true;
}

/** Neon-backed repository (tagged-template sql from lib/db.js). */
export function createMealRepo(sql) {
  return {
    async countMeals(userId) {
      const rows = await sql`SELECT COUNT(*)::int AS n FROM meal_photos WHERE user_id = ${userId}`;
      return rows[0]?.n || 0;
    },
    async insertFoodLog(userId, date, v) {
      const rows = await sql`
        INSERT INTO food_log (user_id, date, food_id, name, grams, kcal, protein, carbs, fat)
        VALUES (${userId}, ${date}, NULL, ${v.name}, ${v.grams}, ${v.kcal}, ${v.protein}, ${v.carbs}, ${v.fat})
        RETURNING id`;
      return rows[0].id;
    },
    async insertMeal(m) {
      const rows = await sql`
        INSERT INTO meal_photos (user_id, image_data, thumb_data, mime, description, ai,
          total_kcal, health_score, food_log_id, portion_multiplier)
        VALUES (${m.userId}, ${m.imageData}, ${m.thumbData}, ${m.mime}, ${m.description},
          ${JSON.stringify(m.ai)}::jsonb, ${m.totalKcal}, ${m.healthScore}, ${m.foodLogId},
          ${m.portionMultiplier})
        RETURNING id, user_id, thumb_data, mime, description, ai, total_kcal, health_score,
          food_log_id, portion_multiplier, created_at`;
      return rows[0];
    },
    async listMeals(userId, { date, limit, offset }) {
      const rows = await sql`
        SELECT id, thumb_data,
          CASE WHEN thumb_data IS NULL AND length(image_data) <= 204800 THEN image_data END AS image_data, mime, description, ai, total_kcal, health_score, created_at,
          COUNT(*) OVER ()::int AS total_count
        FROM meal_photos
        WHERE user_id = ${userId} AND (${date}::date IS NULL OR created_at::date = ${date}::date)
        ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      let total = rows[0]?.total_count ?? 0;
      if (!rows.length && offset > 0) {
        const c = await sql`
          SELECT COUNT(*)::int AS n FROM meal_photos
          WHERE user_id = ${userId} AND (${date}::date IS NULL OR created_at::date = ${date}::date)`;
        total = c[0]?.n || 0;
      }
      return { rows, total };
    },
    async todayStats(userId, dateStr) {
      const rows = await sql`
        SELECT COUNT(*)::int AS n, COALESCE(SUM(total_kcal),0)::int AS kcal
        FROM meal_photos WHERE user_id = ${userId} AND created_at::date = ${dateStr}::date`;
      return { count: rows[0]?.n || 0, kcal: rows[0]?.kcal || 0 };
    },
    async getMeal(id) {
      const rows = await sql`SELECT * FROM meal_photos WHERE id = ${id} LIMIT 1`;
      return rows[0] || null;
    },
    async updateMeal(id, f) {
      const rows = await sql`
        UPDATE meal_photos SET
          description = COALESCE(${f.description !== undefined ? f.description : null}, description),
          ai = COALESCE(${f.ai ? JSON.stringify(f.ai) : null}::jsonb, ai),
          total_kcal = COALESCE(${f.totalKcal ?? null}, total_kcal),
          health_score = COALESCE(${f.healthScore ?? null}, health_score),
          portion_multiplier = COALESCE(${f.portionMultiplier ?? null}, portion_multiplier)
        WHERE id = ${id}
        RETURNING *`;
      // COALESCE above cannot clear a description to NULL; handle explicitly.
      if (f.description === null && rows[0]?.description !== null) {
        const cleared = await sql`UPDATE meal_photos SET description = NULL WHERE id = ${id} RETURNING *`;
        return cleared[0];
      }
      return rows[0];
    },
    async updateFoodLog(id, v) {
      await sql`
        UPDATE food_log SET name = ${v.name}, grams = ${v.grams}, kcal = ${v.kcal},
          protein = ${v.protein}, carbs = ${v.carbs}, fat = ${v.fat}
        WHERE id = ${id}`;
    },
    async deleteFoodLog(id, userId) {
      await sql`DELETE FROM food_log WHERE id = ${id} AND user_id = ${userId}`;
    },
    async deleteMeal(id, userId) {
      await sql`DELETE FROM meal_photos WHERE id = ${id} AND user_id = ${userId}`;
    },
  };
}
