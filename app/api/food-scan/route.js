import { ok, fail, requireDb, getAuthUser, touchUser, logEvent, validDateStr } from "../../../lib/server.js";
import {
  aiConfigured, visionModel, callGemini, SAFETY_PROMPT,
  foodScanContents, parseFoodScanJson, rulesMealAnalysis,
} from "../../../lib/ai.js";
import { aiLimitReached, logAiUsage } from "../../../lib/ai-server.js";
import { createMealRepo, saveMeal, MealError } from "../../../lib/meals.js";
import { normalizeProfile } from "../../../lib/health.js";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB for analysis; saving caps at ~1 MB (lib/meals.js)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * POST /api/food-scan — authenticated AI Food Scan.
 * Body (JSON): { imageBase64, thumbBase64?, mimeType, description?,
 *                save?, portionMultiplier?, date? }
 * Multipart form-data also accepted (image file + same fields as text).
 *
 * Returns the full meal analysis (see README): mealName, aiDescription,
 * items[] with fiber/sugar/sodium, totals, healthScore/Verdict,
 * digestion, burnEquivalents, dailyContext, positives, watchOuts,
 * healthierSwap, nextMealSuggestion, estimate:true, source, savedMealId.
 * Backward compatible: items[].{name,portionGrams,kcal,protein,carbs,fat,
 * confidence}, totalKcal and note are still present.
 *
 * When Gemini is unconfigured, over the per-user daily limit, or errors,
 * the same shape is returned from the rule-based fallback (source:"rules",
 * using the description + food database) instead of an error — the daily
 * limit still caps Gemini calls. With save:true the photo + analysis go
 * to the Meal Journal and ONE linked food_log row counts the calories;
 * a save failure (journal full / photo too large) returns the analysis
 * with savedMealId:null and saveError, never losing the scan.
 */
export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const profile = normalizeProfile(user.profile || {});

  let imageBase64 = "";
  let thumbBase64 = null;
  let mimeType = "";
  let description = "";
  let save = false;
  let portionMultiplier = 1;
  let date = null;
  const contentType = req.headers.get("content-type") || "";
  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("image");
      if (!file || typeof file.arrayBuffer !== "function") return fail("image file is required.", 400);
      mimeType = file.type || "";
      if (file.size > MAX_BYTES) return fail("Image is too large (max 4 MB).", 413);
      imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      const thumb = form.get("thumb");
      if (thumb && typeof thumb.arrayBuffer === "function")
        thumbBase64 = Buffer.from(await thumb.arrayBuffer()).toString("base64");
      description = String(form.get("description") || "");
      save = ["true", "1", "yes"].includes(String(form.get("save") || "").toLowerCase());
      portionMultiplier = Number(form.get("portionMultiplier")) || 1;
      date = form.get("date") ? String(form.get("date")) : null;
    } else {
      const body = await req.json().catch(() => ({}));
      imageBase64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
      thumbBase64 = body.thumbBase64
        ? String(body.thumbBase64).replace(/^data:[^;]+;base64,/, "")
        : null;
      mimeType = String(body.mimeType || "image/jpeg");
      description = String(body.description || "").slice(0, 500);
      save = body.save === true;
      portionMultiplier = Number(body.portionMultiplier) || 1;
      date = body.date ? String(body.date) : null;
      if (!imageBase64) return fail("imageBase64 is required.", 400);
      if (imageBase64.length * 0.75 > MAX_BYTES) return fail("Image is too large (max 4 MB).", 413);
      if (!/^[A-Za-z0-9+/=\s]+$/.test(imageBase64)) return fail("imageBase64 is not valid base64.", 400);
    }
  } catch {
    return fail("Could not read the uploaded image.", 400);
  }
  if (!ALLOWED_TYPES.includes(mimeType)) {
    return fail("Only JPEG, PNG or WebP images are supported.", 415);
  }
  if (!(portionMultiplier >= 0.1 && portionMultiplier <= 5)) {
    return fail("portionMultiplier must be between 0.1 and 5.", 400);
  }
  if (date && !validDateStr(date)) return fail("date must be YYYY-MM-DD.", 400);
  description = description.trim().slice(0, 500);

  let analysis = null;
  let aiLimitHit = false;
  if (!aiConfigured()) {
    analysis = rulesMealAnalysis({ description, profile, portionMultiplier });
  } else if (await aiLimitReached(sql, user.id, "food_scan").catch(() => true)) {
    aiLimitHit = true;
    analysis = rulesMealAnalysis({ description, profile, portionMultiplier });
    analysis.note =
      "Daily AI food-scan limit reached — this is a rule-based estimate from your description. AI scans reset tomorrow.";
  } else {
    try {
      const { text, usage, model } = await callGemini({
        model: visionModel(),
        system: `${SAFETY_PROMPT}\nYou are estimating food from a photo. Estimates only — never present them as exact.`,
        contents: foodScanContents({ imageBase64, mimeType, description }),
        timeoutMs: 30000,
        maxTokens: 1600,
      });
      analysis = parseFoodScanJson(text, { description, profile, portionMultiplier });
      if (!analysis) throw Object.assign(new Error("Unparseable scan"), { code: "ai_parse" });
      await logAiUsage(sql, user.id, { feature: "food_scan", model, success: true, fallback: false, usage });
    } catch (err) {
      await logAiUsage(sql, user.id, { feature: "food_scan", model: visionModel(), success: false, fallback: true });
      console.error("food scan fallback:", err.code || err.message);
      analysis = rulesMealAnalysis({ description, profile, portionMultiplier });
      analysis.note =
        err.code === "ai_quota"
          ? "AI is busy right now (free-tier limit) — rule-based estimate from your description instead."
          : "AI food scan is unavailable right now — rule-based estimate from your description instead.";
    }
  }

  let saveError = null;
  if (save) {
    try {
      const row = await saveMeal(createMealRepo(sql), user.id, {
        imageBase64, thumbBase64, mimeType, description, analysis, date,
      });
      analysis.savedMealId = row.id;
      await logEvent(sql, user.id, "meal_saved", {
        mealId: row.id, kcal: analysis.totals.kcal, source: analysis.source,
      });
    } catch (err) {
      if (err instanceof MealError) {
        saveError = { error: err.code, message: err.message };
      } else {
        console.error("meal save failed:", err?.message);
        saveError = { error: "meal_save_failed", message: "Could not save this meal to your journal. The analysis above is still yours to use." };
      }
    }
  }

  await touchUser(sql, user.id);
  return ok({ ...analysis, ...(aiLimitHit ? { aiLimitReached: true } : {}), ...(saveError ? { saveError } : {}) });
}
