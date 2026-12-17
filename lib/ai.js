// Google Gemini (free tier) integration — server-side only.
// Model IDs verified against official docs 2026-12-17:
// gemini-3.1-flash-lite is stable, multimodal (text/image in), free tier.
// Env overrides: GEMINI_MODEL_CHAT, GEMINI_MODEL_VISION. Key: GEMINI_API_KEY
// (Vercel env only — never client, code, chat or memory).
import { FOODS, nutritionFor } from "./foods.js";

// Privacy: we send only necessary health context — never name or email.
// Free-tier prompts may be used by Google to improve its products (docs/terms);
// the app says so honestly. Every feature falls back to rule-based logic.

export const DEFAULT_CHAT_MODEL = "gemini-3.1-flash-lite";
export const DEFAULT_VISION_MODEL = "gemini-3.1-flash-lite";
export const AI_LIMITS = { coach: 30, plan: 6, food_scan: 10 }; // per user per day

export function aiConfigured(env = process.env) {
  return Boolean(env.GEMINI_API_KEY);
}
export function chatModel(env = process.env) {
  return env.GEMINI_MODEL_CHAT || DEFAULT_CHAT_MODEL;
}
export function visionModel(env = process.env) {
  return env.GEMINI_MODEL_VISION || DEFAULT_VISION_MODEL;
}
export function exceedsDailyLimit(feature, usedToday) {
  const limit = AI_LIMITS[feature] ?? 20;
  return usedToday >= limit;
}

export const SAFETY_PROMPT = `You are VitalHive's wellness coach for a Pakistani audience (desi food, English and Urdu).
Rules you must always follow:
- Wellness habits only: movement, sleep, hydration, balanced food, stress, routines.
- NEVER diagnose, name conditions, interpret symptoms, or recommend starting/stopping/changing any medicine or treatment.
- If the user mentions red-flag symptoms (chest pain, fainting, severe breathlessness, bleeding, suicidal thoughts, very high fever, etc.), urge them to seek professional/urgent medical help immediately and do not continue coaching on that topic.
- No extreme diets, fasting protocols, or weight-loss promises. Encourage sustainable habits; suggest a doctor/dietitian for personal medical nutrition.
- Be warm, brief and practical. Use the user's logged data when relevant; never invent data they did not log.
- Reply in the user's language (English or Urdu, matching their message / stated preference).`;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Necessary health context only — deliberately NO name, NO email, NO id. */
export function buildHealthContext(profile = {}, today = {}, week = []) {
  const p = profile || {};
  const lines = [
    `Goals: ${(p.goals || []).join(", ") || "general fitness"}`,
    p.age ? `Age: ${p.age}` : null,
    p.heightCm ? `Height: ${p.heightCm} cm` : null,
    p.weightKg ? `Weight: ${p.weightKg} kg` : null,
    `Targets: ${p.stepGoal || 10000} steps, ${p.waterGoalMl || 2500} ml water, ${p.sleepGoalMinutes || 480} min sleep`,
    `Today so far: ${num(today.steps)} steps, ${num(today.waterMl)} ml water, ${num(today.sleepMinutes)} min sleep, ` +
      `${num(today.activeMinutes)} active min, mood ${today.mood ?? "not logged"}/5, Health Score ${num(today.healthScore)}/100, ` +
      `workouts: ${(today.workouts || []).map((w) => `${w.type} ${w.minutes}min`).join(", ") || "none"}`,
  ].filter(Boolean);
  const past = (week || []).filter((d) => d.date !== today.date).slice(-6);
  if (past.length) {
    lines.push("Recent days (date: steps/waterMl/sleepMin/score): " +
      past.map((d) => `${d.date}: ${num(d.steps)}/${num(d.waterMl)}/${num(d.sleepMinutes)}/${num(d.healthScore)}`).join("; "));
  }
  return lines.join("\n");
}

export function extractText(responseJson) {
  const parts = responseJson?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("").trim();
}

export function extractUsage(responseJson) {
  const u = responseJson?.usageMetadata || {};
  return {
    promptTokens: u.promptTokenCount ?? null,
    outputTokens: u.candidatesTokenCount ?? null,
    totalTokens: u.totalTokenCount ?? null,
  };
}

function parseJsonLoose(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try { return JSON.parse(cleaned); } catch { /* try substring */ }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
  }
  return null;
}

const cleanStr = (v, max = 600) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanList = (v, maxItems, maxLen) =>
  (Array.isArray(v) ? v : []).map((x) => cleanStr(x, maxLen)).filter(Boolean).slice(0, maxItems);

export function parseCoachJson(text) {
  const obj = parseJsonLoose(text);
  if (!obj || !cleanStr(obj.reply)) return null;
  return { reply: cleanStr(obj.reply, 1200), suggestions: cleanList(obj.suggestions, 4, 60) };
}

export function parsePlanJson(text) {
  const obj = parseJsonLoose(text);
  if (!obj) return null;
  const plan = cleanList(obj.plan, 5, 220);
  if (!plan.length) return null;
  return {
    title: cleanStr(obj.title, 80) || "Your plan for today",
    plan,
    suggestions: cleanList(obj.suggestions, 4, 60),
  };
}

export function parseFoodScanJson(text, opts = {}) {
  const obj = parseJsonLoose(text);
  if (!obj || !Array.isArray(obj.items)) return null;
  const items = obj.items.slice(0, 8).map(normalizeMealItem).filter((it) => it.name);
  if (!items.length) return null;
  return buildMealAnalysis({
    items,
    mealName: obj.mealName,
    aiDescription: obj.aiDescription || obj.description,
    userDescription: opts.description,
    positives: obj.positives,
    watchOuts: obj.watchOuts,
    healthierSwap: obj.healthierSwap,
    nextMealSuggestion: obj.nextMealSuggestion,
    digestionNotes: obj.digestion?.notes,
    digestionTips: obj.digestion?.tips,
    note: obj.note,
    profile: opts.profile,
    portionMultiplier: opts.portionMultiplier,
    source: "gemini",
  });
}

/**
 * One Gemini generateContent call. fetchImpl is injectable for tests.
 * Returns { text, usage, model } or throws with .status set (429 = quota).
 */
export async function callGemini({ model, system, contents, json = true, env = process.env, fetchImpl = fetch, timeoutMs = 20000, maxTokens = 900 }) {
  const key = env.GEMINI_API_KEY;
  if (!key) {
    const err = new Error("GEMINI_API_KEY not configured");
    err.code = "ai_not_configured";
    throw err;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: maxTokens,
            ...(json ? { responseMimeType: "application/json" } : {}),
          },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      err.status = res.status;
      err.code = res.status === 429 ? "ai_quota" : "ai_error";
      throw err;
    }
    const text = extractText(data);
    if (!text) {
      const err = new Error("Empty Gemini response");
      err.code = "ai_empty";
      throw err;
    }
    return { text, usage: extractUsage(data), model };
  } finally {
    clearTimeout(timer);
  }
}

export function coachContents({ context, history = [], message, language }) {
  const safeHistory = (Array.isArray(history) ? history : [])
    .slice(-10)
    .filter((h) => h && typeof h.text === "string" && h.text.trim())
    .map((h) => ({
      role: h.role === "coach" || h.role === "model" ? "model" : "user",
      parts: [{ text: cleanStr(h.text, 800) }],
    }));
  return [
    { role: "user", parts: [{ text: `My logged health context (no personal identifiers):\n${context}\nPreferred language: ${language === "ur" ? "Urdu" : "English"}.\nRespond ONLY as JSON: {"reply":"...","suggestions":["...","..."]}` }] },
    { role: "model", parts: [{ text: '{"reply":"Got it — I will coach from your logged data.","suggestions":[]}' }] },
    ...safeHistory,
    { role: "user", parts: [{ text: cleanStr(message, 1000) }] },
  ];
}

export function planContents({ context, kind, language }) {
  const ask = kind === "evening"
    ? "Write my evening review: celebrate wins, name one gentle improvement, set up tonight's sleep."
    : "Write my morning plan for today: sleep/recovery note, movement, water, one workout, one food focus.";
  return [{
    role: "user",
    parts: [{ text: `My logged health context (no personal identifiers):\n${context}\nPreferred language: ${language === "ur" ? "Urdu" : "English"}.\n${ask}\nRespond ONLY as JSON: {"title":"...","plan":["...","..."],"suggestions":["..."]}` }],
  }];
}

export function foodScanContents({ imageBase64, mimeType, description }) {
  const hint = cleanStr(description, 500);
  return [{
    role: "user",
    parts: [
      { inlineData: { mimeType, data: imageBase64 } },
      { text: `Identify the food in this photo, including desi dishes (biryani, karahi, daal, roti, naan, samosa, chai, haleem, nihari, kebab, etc.).${hint ? `\nThe user describes it as: "${hint}". Use this to improve identification, but trust the photo if they clearly differ.` : ""}
Estimate each item's portion in grams and full nutrition for that portion (kcal, protein, carbs, fat, fiber, sugar, sodiumMg, waterMl). Be honest about uncertainty; if no food is visible, return {"items":[],"note":"No food recognised"}.
Also write: mealName (short dish name), aiDescription (1-2 friendly sentences about what you see and how it was likely cooked), positives and watchOuts (short wellness observations), healthierSwap (one practical swap), nextMealSuggestion, and digestion {notes, tips} in plain language. Wellness only, no medical claims.
Respond ONLY as JSON: {"mealName":"Chicken Biryani + Raita","aiDescription":"...","items":[{"name":"Chicken Biryani","portionGrams":300,"kcal":492,"protein":25.5,"carbs":63,"fat":15.6,"fiber":4,"sugar":6,"sodiumMg":720,"waterMl":180,"confidence":"high|medium|low"}],"positives":["..."],"watchOuts":["..."],"healthierSwap":"...","nextMealSuggestion":"...","digestion":{"notes":"...","tips":["..."]},"note":"short estimate note"}` },
    ],
  }];
}

/* ------------------------------------------------------------------ */
/* AI Food Scan + Meal Journal: rich meal analysis.                    */
/*                                                                     */
/* One shared shape for Gemini and the rule-based fallback. Health     */
/* score, digestion and burn equivalents are ALWAYS computed here      */
/* deterministically from the macros (pure functions, unit-tested),    */
/* so both sources — and portion rescaling — stay consistent. Gemini   */
/* supplies identification, portions, macros and the written insight;  */
/* missing fiber/sugar/sodium/water are estimated from the macros.     */
/* Everything is an estimate, never exact nutrition or medical advice.*/
/* ------------------------------------------------------------------ */

const clampNum = (v, min, max, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const round1 = (v) => Math.round(v * 10) / 10;

/** Daily kcal goal from the profile when set, else the 2000 kcal default. */
export function dailyGoalKcal(profile = {}) {
  const p = profile || {};
  for (const key of ["calorieGoal", "kcalGoal", "dailyGoalKcal", "caloriesGoal"]) {
    const n = Number(p[key]);
    if (Number.isFinite(n) && n >= 1000 && n <= 6000) return Math.round(n);
  }
  return 2000;
}

/** Normalise one item; estimate fiber/sugar/sodium/water when not supplied. */
export function normalizeMealItem(it = {}) {
  const portionGrams = Math.round(clampNum(it.portionGrams ?? it.grams, 5, 2000, 100));
  const kcal = Math.round(clampNum(it.kcal, 0, 5000));
  const protein = round1(clampNum(it.protein, 0, 300));
  const carbs = round1(clampNum(it.carbs, 0, 600));
  const fat = round1(clampNum(it.fat, 0, 300));
  const given = (v) => v != null && Number.isFinite(Number(v));
  return {
    name: cleanStr(it.name, 80),
    portionGrams,
    kcal,
    protein,
    carbs,
    fat,
    fiber: round1(clampNum(given(it.fiber) ? it.fiber : carbs * 0.08, 0, 100)),
    sugar: round1(clampNum(given(it.sugar) ? it.sugar : carbs * 0.18, 0, 300)),
    sodiumMg: Math.round(clampNum(given(it.sodiumMg) ? it.sodiumMg : kcal * 1.4, 0, 10000)),
    waterMl: Math.round(clampNum(given(it.waterMl) ? it.waterMl : portionGrams * 0.55, 0, 2000)),
    confidence: ["high", "medium", "low"].includes(it.confidence) ? it.confidence : "medium",
  };
}

export function computeMealTotals(items = []) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodiumMg: 0, waterMl: 0 };
  for (const i of items) {
    t.kcal += i.kcal || 0;
    t.protein += i.protein || 0;
    t.carbs += i.carbs || 0;
    t.fat += i.fat || 0;
    t.fiber += i.fiber || 0;
    t.sugar += i.sugar || 0;
    t.sodiumMg += i.sodiumMg || 0;
    t.waterMl += i.waterMl || 0;
  }
  return {
    kcal: Math.round(t.kcal),
    protein: round1(t.protein),
    carbs: round1(t.carbs),
    fat: round1(t.fat),
    fiber: round1(t.fiber),
    sugar: round1(t.sugar),
    sodiumMg: Math.round(t.sodiumMg),
    waterMl: Math.round(t.waterMl),
  };
}

/** Meal health score 0–100 from macros: protein/fiber reward, fat-share,
 *  sugar, sodium and oversized portions penalised. Deterministic. */
export function computeMealHealthScore(totals = {}) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodiumMg: 0, ...totals };
  if (!t.kcal) return 0;
  const fatShare = (t.fat * 9) / t.kcal;
  let score = 58;
  score += Math.min(14, (t.protein / 40) * 14);
  score += Math.min(12, (t.fiber / 12) * 12);
  if (t.kcal >= 300 && t.kcal <= 750) score += 4;
  score -= Math.max(0, fatShare - 0.35) * 40;
  score -= Math.min(14, Math.max(0, t.sugar - 12) / 3);
  score -= Math.min(12, Math.max(0, t.sodiumMg - 700) / 150);
  score -= Math.min(12, Math.max(0, t.kcal - 850) / 60);
  return Math.round(clampNum(score, 5, 98));
}

export function mealHealthVerdict(score) {
  if (score >= 85) return "Excellent choice";
  if (score >= 70) return "Balanced & nourishing";
  if (score >= 55) return "Decent — small tweaks help";
  if (score >= 40) return "Enjoy occasionally";
  return "Treat territory";
}

const fmtHours = (h) => `${round1(h)}`.replace(/\.0$/, "");

/** Digestion estimate from size + fat/protein/fiber load. Deterministic. */
export function computeDigestion(totals = {}) {
  const t = { kcal: 0, protein: 0, fat: 0, fiber: 0, ...totals };
  const hours = clampNum(
    1.0 + t.kcal / 550 + t.fat / 55 + t.protein / 90 - t.fiber / 40,
    0.75, 6, 2
  );
  const heaviness =
    t.kcal >= 750 || t.fat >= 35 ? "heavy" : t.kcal <= 380 && t.fat <= 16 ? "light" : "moderate";
  const notes =
    heaviness === "heavy"
      ? `A rich, filling meal — fat and portion size slow stomach emptying, so expect to feel full for a while.${t.fiber >= 6 ? " The fiber helps keep things moving." : ""}`
      : heaviness === "light"
        ? "A light meal that should sit comfortably and digest fairly quickly."
        : `A moderately filling meal — protein and ${t.fat >= 20 ? "fat" : "portion size"} set the pace of digestion.${t.fiber >= 6 ? " Good fiber helps steady energy release." : ""}`;
  const tips = ["A gentle 10-minute walk after eating aids digestion."];
  if (heaviness === "heavy") tips.push("Avoid lying down for 2–3 hours; keep the next meal lighter.");
  if (t.fiber < 4) tips.push("Add salad, raita or fruit next time for fiber.");
  tips.push("Sip water through the next hour rather than a large amount at once.");
  return {
    estimatedTime: `${fmtHours(Math.max(0.5, hours - 0.5))}-${fmtHours(hours + 0.5)} hours`,
    estimatedHours: round1(hours),
    heaviness,
    notes,
    tips: tips.slice(0, 4),
  };
}

/** Minutes of activity that burn roughly this meal (~70 kg adult rates,
 *  scaled by body weight when the profile has it). Deterministic. */
export function computeBurnEquivalents(kcal, weightKg) {
  const k = Math.max(0, Number(kcal) || 0);
  const factor = clampNum((Number(weightKg) || 70) / 70, 0.6, 1.6, 1);
  const mins = (ratePerMin) => (k === 0 ? 0 : Math.max(1, Math.round(k / (ratePerMin * factor))));
  return {
    walkingMinutes: mins(4.2), // brisk walk ≈ 250 kcal/h
    runningMinutes: mins(11), // easy run ≈ 660 kcal/h
    cyclingMinutes: mins(8), // moderate cycling ≈ 480 kcal/h
  };
}

function rulePositives(t) {
  const out = [];
  if (t.protein >= 25) out.push(`Strong protein (${t.protein}g) — good for fullness and muscle.`);
  else if (t.protein >= 15) out.push(`Decent protein (${t.protein}g).`);
  if (t.fiber >= 6) out.push(`Good fiber (${t.fiber}g) for digestion and steady energy.`);
  if (t.kcal > 0 && t.kcal <= 450) out.push("Light on calories for a satisfying plate.");
  if (t.waterMl >= 250) out.push("Good water content — helps hydration.");
  if (t.sugar <= 8 && t.kcal > 100) out.push("Low sugar — no sharp energy crash expected.");
  return out.slice(0, 4);
}

function ruleWatchOuts(t) {
  const out = [];
  if (t.kcal >= 800) out.push(`Large portion (${t.kcal} kcal) — a big share of the day.`);
  if (t.fat >= 30) out.push(`High fat (${t.fat}g) — slows digestion, easy to overeat.`);
  if (t.sodiumMg >= 900) out.push(`High sodium (~${t.sodiumMg}mg) — drink water, go easy on salt later.`);
  if (t.sugar >= 25) out.push(`High sugar (${t.sugar}g) — expect an energy dip afterwards.`);
  if (t.fiber < 3 && t.kcal > 300) out.push("Low fiber — add salad, daal or vegetables.");
  if (t.protein < 12 && t.kcal > 400) out.push("Low protein for the calories — hunger may return sooner.");
  return out.slice(0, 4);
}

function ruleSwap(t) {
  if (t.fat >= 30) return "Grill or air-fry instead of deep-frying, and swap half the rice/roti for salad or raita.";
  if (t.sugar >= 25) return "Halve the sugar (or go unsweetened chai) and add fruit for sweetness.";
  if (t.kcal >= 800) return "Keep the same dish at a 2/3 portion and fill the plate with salad and raita.";
  if (t.fiber < 3) return "Add a bowl of daal, chana or mixed salad on the side.";
  return "Already fairly balanced — a side of salad or raita makes it even better.";
}

function ruleNextMeal(t, heaviness) {
  if (heaviness === "heavy" || t.kcal >= 800)
    return "Keep the next meal light: daal or soup with salad, and plenty of water.";
  if (t.protein < 15)
    return "Next meal, aim for protein: chicken tikka, eggs, daal or Greek-style dahi.";
  return "A balanced next meal: lean protein, vegetables and a modest portion of roti or rice.";
}

/**
 * Build the full meal analysis from identified items. Used for Gemini
 * results, the rules fallback, and portion rescaling — one shape always.
 */
export function buildMealAnalysis(input = {}) {
  const multiplier = clampNum(input.portionMultiplier ?? 1, 0.1, 5, 1);
  let items = (Array.isArray(input.items) ? input.items : [])
    .map(normalizeMealItem)
    .filter((i) => i.name)
    .slice(0, 8);
  // Callers that already scaled items (scaleMealAnalysis) pass applyMultiplier:false
  // so portionMultiplier is only recorded, not applied twice.
  if (multiplier !== 1 && input.applyMultiplier !== false) items = items.map((i) => scaleMealItem(i, multiplier));
  const totals = computeMealTotals(items);
  const healthScore = computeMealHealthScore(totals);
  const digestion = computeDigestion(totals);
  if (cleanStr(input.digestionNotes, 300)) digestion.notes = cleanStr(input.digestionNotes, 300);
  const aiTips = cleanList(input.digestionTips, 4, 160);
  if (aiTips.length) digestion.tips = aiTips;
  const goal = dailyGoalKcal(input.profile);
  const positives = cleanList(input.positives, 4, 200);
  const watchOuts = cleanList(input.watchOuts, 4, 200);
  return {
    mealName:
      cleanStr(input.mealName, 90) ||
      (items.length ? items.map((i) => i.name).join(" + ").slice(0, 90) : "Your meal"),
    aiDescription:
      cleanStr(input.aiDescription, 600) ||
      (items.length
        ? `Looks like ${items.map((i) => `${i.name} (~${i.portionGrams}g)`).join(", ")}. Estimated nutrition below — portions from a photo are approximate.`
        : "No food could be identified with confidence."),
    userDescription: cleanStr(input.userDescription, 500) || null,
    items,
    totals,
    totalKcal: totals.kcal, // backward-compatible with the original scan API
    healthScore,
    healthVerdict: mealHealthVerdict(healthScore),
    digestion,
    burnEquivalents: computeBurnEquivalents(totals.kcal, input.profile?.weightKg),
    dailyContext: {
      percentOfDailyGoal: Math.round((totals.kcal / goal) * 100),
      dailyGoalKcal: goal,
    },
    positives: positives.length ? positives : rulePositives(totals),
    watchOuts: watchOuts.length ? watchOuts : ruleWatchOuts(totals),
    healthierSwap: cleanStr(input.healthierSwap, 300) || ruleSwap(totals),
    nextMealSuggestion:
      cleanStr(input.nextMealSuggestion, 300) || ruleNextMeal(totals, digestion.heaviness),
    portionMultiplier: Math.round(multiplier * 100) / 100,
    estimate: true,
    source: input.source === "gemini" ? "gemini" : "rules",
    savedMealId: input.savedMealId ?? null,
    note:
      cleanStr(input.note, 240) ||
      "AI estimate — portions and nutrition from a photo are approximate. Confirm before relying on it.",
  };
}

export function scaleMealItem(item, factor) {
  const f = clampNum(factor, 0.05, 10, 1);
  return normalizeMealItem({
    ...item,
    portionGrams: Math.round(item.portionGrams * f),
    kcal: Math.round(item.kcal * f),
    protein: round1(item.protein * f),
    carbs: round1(item.carbs * f),
    fat: round1(item.fat * f),
    fiber: round1((item.fiber || 0) * f),
    sugar: round1((item.sugar || 0) * f),
    sodiumMg: Math.round((item.sodiumMg || 0) * f),
    waterMl: Math.round((item.waterMl || 0) * f),
  });
}

/** Rescale a whole analysis by `factor` (portion adjuster / PATCH).
 *  Derived fields (totals, health, digestion, burn, daily %) recompute. */
export function scaleMealAnalysis(analysis = {}, factor = 1, opts = {}) {
  const f = clampNum(factor, 0.05, 10, 1);
  const profile =
    opts.profile ||
    { calorieGoal: analysis.dailyContext?.dailyGoalKcal, weightKg: opts.weightKg };
  return buildMealAnalysis({
    items: (analysis.items || []).map((i) => scaleMealItem(normalizeMealItem(i), f)),
    mealName: analysis.mealName,
    aiDescription: analysis.aiDescription,
    userDescription: analysis.userDescription,
    positives: analysis.positives,
    watchOuts: analysis.watchOuts,
    healthierSwap: analysis.healthierSwap,
    nextMealSuggestion: analysis.nextMealSuggestion,
    note: analysis.note,
    source: analysis.source,
    savedMealId: analysis.savedMealId ?? null,
    profile,
    applyMultiplier: false,
    portionMultiplier:
      opts.portionMultiplier ??
      Math.round((analysis.portionMultiplier || 1) * f * 100) / 100,
  });
}

const DEFAULT_GRAMS = {
  chai: 200, "green-tea": 250, "lassi-sweet": 250, milk: 200, roti: 60,
  naan: 90, paratha: 80, samosa: 80, pakora: 100, "egg-boiled": 50,
  omelette: 100, banana: 120, apple: 150, mango: 150, dates: 30,
  almonds: 30, honey: 20, "peanut-butter": 30, salad: 150, raita: 80,
  "gulab-jamun": 60, kheer: 150, yogurt: 150,
};

/** Best food-database match mentioned in free text, or null. */
export function matchFoodInText(text) {
  const hay = ` ${String(text || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ")} `;
  let best = null;
  let bestScore = 0;
  for (const food of FOODS) {
    const phrases = [
      food.name.toLowerCase().replace(/\([^)]*\)/g, "").trim(),
      food.id.replace(/-/g, " "),
      food.name.toLowerCase().split("/")[0].trim(),
    ];
    for (const phrase of phrases) {
      if (phrase && hay.includes(` ${phrase} `) && phrase.length > bestScore) {
        best = food;
        bestScore = phrase.length;
      }
    }
    if (!best) {
      const tokens = food.id.split("-").filter((w) => w.length > 3);
      const hits = tokens.filter((w) => hay.includes(` ${w} `)).length;
      if (hits && hits === tokens.length && hits > bestScore) {
        best = food;
        bestScore = hits;
      }
    }
  }
  return best;
}

/**
 * Rule-based fallback with the exact same shape as the Gemini analysis.
 * Uses the user's description + the 46-food database when possible; with
 * no usable description it is honest that this is a typical-plate guess
 * (it cannot see the photo without AI vision).
 */
export function rulesMealAnalysis({ description = "", profile = {}, portionMultiplier = 1 } = {}) {
  const desc = cleanStr(description, 500);
  const segments = desc
    .split(/,|\+|\band\b|\bwith\b|\bplus\b/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  const items = [];
  const seen = new Set();
  for (const segment of segments) {
    const food = matchFoodInText(segment);
    if (!food || seen.has(food.id)) continue;
    seen.add(food.id);
    const gramsMatch = segment.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/i);
    const grams = gramsMatch ? Number(gramsMatch[1]) : DEFAULT_GRAMS[food.id] || 250;
    const n = nutritionFor(food, grams);
    items.push({
      name: food.name, portionGrams: n.grams, kcal: n.kcal,
      protein: n.protein, carbs: n.carbs, fat: n.fat, confidence: "medium",
    });
  }
  if (items.length) {
    return buildMealAnalysis({
      items,
      mealName: items.map((i) => i.name).join(" + "),
      aiDescription:
        "Estimated from your description using VitalHive's desi food database (AI vision was unavailable). Add grams like “300g” in the description for a closer estimate.",
      userDescription: desc,
      profile,
      portionMultiplier,
      source: "rules",
      note: "Rule-based estimate from your description — AI vision unavailable right now.",
    });
  }
  return buildMealAnalysis({
    items: [{
      name: desc || "Mixed meal", portionGrams: 350, kcal: 560, protein: 22,
      carbs: 62, fat: 23, fiber: 5, sugar: 10, sodiumMg: 850, waterMl: 190,
      confidence: "low",
    }],
    mealName: desc || "Your meal",
    aiDescription:
      "AI vision is unavailable and the description didn't match a known dish, so this is a rough typical-plate estimate. Describe the meal (e.g. “chicken biryani 300g with raita”) or search the dish for a better number.",
    userDescription: desc,
    profile,
    portionMultiplier,
    source: "rules",
    note: "Rough rule-based estimate — describe the meal for a better one.",
  });
}
