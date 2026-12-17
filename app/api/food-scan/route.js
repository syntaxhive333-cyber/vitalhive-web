import { ok, fail, requireDb, getAuthUser } from "../../../lib/server.js";
import {
  aiConfigured, visionModel, callGemini, SAFETY_PROMPT,
  foodScanContents, parseFoodScanJson,
} from "../../../lib/ai.js";
import { aiLimitReached, logAiUsage } from "../../../lib/ai-server.js";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * POST /api/food-scan — authenticated. Accepts JSON {imageBase64, mimeType}
 * or multipart form-data with an `image` file. Returns an AI *estimate* the
 * user must confirm/edit before logging via /api/food-log.
 */
export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);

  let imageBase64 = "";
  let mimeType = "";
  const contentType = req.headers.get("content-type") || "";
  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("image");
      if (!file || typeof file.arrayBuffer !== "function") return fail("image file is required.", 400);
      mimeType = file.type || "";
      if (file.size > MAX_BYTES) return fail("Image is too large (max 4 MB).", 413);
      imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    } else {
      const body = await req.json().catch(() => ({}));
      imageBase64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
      mimeType = String(body.mimeType || "image/jpeg");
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

  if (!aiConfigured()) {
    return fail("ai_not_configured", 503, {
      message: "AI food scan is not switched on yet (GEMINI_API_KEY). Search the dish instead for an estimate.",
      source: "rules",
    });
  }
  if (await aiLimitReached(sql, user.id, "food_scan").catch(() => true)) {
    return fail("ai_daily_limit", 429, {
      message: "Daily AI food-scan limit reached. Search the dish instead, or try again tomorrow.",
      source: "rules",
    });
  }

  try {
    const { text, usage, model } = await callGemini({
      model: visionModel(),
      system: `${SAFETY_PROMPT}\nYou are estimating food from a photo. Estimates only — never present them as exact.`,
      contents: foodScanContents({ imageBase64, mimeType }),
      timeoutMs: 30000,
    });
    const parsed = parseFoodScanJson(text);
    if (!parsed) throw Object.assign(new Error("Unparseable scan"), { code: "ai_parse" });
    await logAiUsage(sql, user.id, { feature: "food_scan", model, success: true, fallback: false, usage });
    return ok({ ...parsed, source: "gemini", estimate: true });
  } catch (err) {
    await logAiUsage(sql, user.id, { feature: "food_scan", model: visionModel(), success: false, fallback: true });
    console.error("food scan fallback:", err.code || err.message);
    const quota = err.code === "ai_quota";
    return fail(quota ? "ai_quota" : "ai_unavailable", quota ? 429 : 503, {
      message: quota
        ? "AI is busy right now (free-tier limit). Search the dish instead for an estimate."
        : "AI food scan is unavailable right now. Search the dish instead for an estimate.",
      source: "rules",
    });
  }
}
