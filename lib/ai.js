// Google Gemini (free tier) integration — server-side only.
// Model IDs verified against official docs 2026-12-17:
// gemini-3.1-flash-lite is stable, multimodal (text/image in), free tier.
// Env overrides: GEMINI_MODEL_CHAT, GEMINI_MODEL_VISION. Key: GEMINI_API_KEY
// (Vercel env only — never client, code, chat or memory).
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

export function parseFoodScanJson(text) {
  const obj = parseJsonLoose(text);
  if (!obj || !Array.isArray(obj.items)) return null;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, num(v)));
  const items = obj.items.slice(0, 8).map((it) => ({
    name: cleanStr(it.name, 80),
    portionGrams: Math.round(clamp(it.portionGrams ?? it.grams, 10, 2000)),
    kcal: Math.round(clamp(it.kcal, 0, 5000)),
    protein: Math.round(clamp(it.protein, 0, 300) * 10) / 10,
    carbs: Math.round(clamp(it.carbs, 0, 600) * 10) / 10,
    fat: Math.round(clamp(it.fat, 0, 300) * 10) / 10,
    confidence: ["high", "medium", "low"].includes(it.confidence) ? it.confidence : "medium",
  })).filter((it) => it.name);
  if (!items.length) return null;
  return {
    items,
    totalKcal: items.reduce((s, i) => s + i.kcal, 0),
    note: cleanStr(obj.note, 240) || "AI estimate — please confirm the dish and portion before logging.",
  };
}

/**
 * One Gemini generateContent call. fetchImpl is injectable for tests.
 * Returns { text, usage, model } or throws with .status set (429 = quota).
 */
export async function callGemini({ model, system, contents, json = true, env = process.env, fetchImpl = fetch, timeoutMs = 20000 }) {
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
            maxOutputTokens: 900,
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

export function foodScanContents({ imageBase64, mimeType }) {
  return [{
    role: "user",
    parts: [
      { inlineData: { mimeType, data: imageBase64 } },
      { text: `Identify the food in this photo, including desi dishes (biryani, karahi, daal, roti, naan, samosa, chai, haleem, nihari, kebab, etc.).
Estimate each item's portion in grams and nutrition for that portion. Be honest about uncertainty; if no food is visible, return {"items":[],"note":"No food recognised"}.
Respond ONLY as JSON: {"items":[{"name":"...","portionGrams":300,"kcal":490,"protein":25,"carbs":63,"fat":16,"confidence":"high|medium|low"}],"note":"short note"}` },
    ],
  }];
}
