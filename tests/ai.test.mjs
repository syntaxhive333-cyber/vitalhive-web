import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aiConfigured, chatModel, visionModel, exceedsDailyLimit, AI_LIMITS,
  buildHealthContext, parseCoachJson, parsePlanJson, parseFoodScanJson,
  callGemini, coachContents, extractUsage,
} from "../lib/ai.js";

test("AI config: key gates Gemini, models env-configurable with verified defaults", () => {
  assert.equal(aiConfigured({}), false);
  assert.equal(aiConfigured({ GEMINI_API_KEY: "x" }), true);
  assert.equal(chatModel({}), "gemini-3.1-flash-lite");
  assert.equal(visionModel({}), "gemini-3.1-flash-lite");
  assert.equal(chatModel({ GEMINI_MODEL_CHAT: "gemini-3.5-flash-lite" }), "gemini-3.5-flash-lite");
  assert.equal(visionModel({ GEMINI_MODEL_VISION: "custom" }), "custom");
});

test("health context contains logs but never name/email/id", () => {
  const ctx = buildHealthContext(
    { goals: ["weight-loss"], age: 30, stepGoal: 9000, waterGoalMl: 2500, sleepGoalMinutes: 480 },
    { date: "2026-12-17", steps: 6000, waterMl: 1500, sleepMinutes: 420, healthScore: 64, workouts: [] },
    [{ date: "2026-12-16", steps: 8000, waterMl: 2000, sleepMinutes: 450, healthScore: 72 }]
  );
  assert.match(ctx, /6000 steps/);
  assert.match(ctx, /weight-loss/);
  assert.doesNotMatch(ctx, /@|Ahmed|user-/i);
});

test("coach/plan JSON parsing sanitizes and rejects garbage (fallback trigger)", () => {
  const coach = parseCoachJson('```json\n{"reply":"  Walk 10 minutes after lunch. ","suggestions":["Water?","Sleep?","x","y","z"]}\n```');
  assert.equal(coach.reply, "Walk 10 minutes after lunch.");
  assert.equal(coach.suggestions.length, 4);
  assert.equal(parseCoachJson("not json at all"), null);
  assert.equal(parseCoachJson('{"suggestions":[]}'), null);
  const plan = parsePlanJson('{"title":"Good morning","plan":["Drink water","Walk 9000 steps"],"suggestions":["Ask coach"]}');
  assert.equal(plan.plan.length, 2);
  assert.equal(parsePlanJson('{"title":"x","plan":[]}'), null);
});

test("food scan JSON: desi items clamped, totals computed, garbage rejected", () => {
  const scan = parseFoodScanJson(JSON.stringify({
    items: [
      { name: "Chicken Biryani", portionGrams: 300, kcal: 492, protein: 25.5, carbs: 63, fat: 15.6, confidence: "high" },
      { name: "Raita", portionGrams: 60, kcal: 35, protein: 1.8, carbs: 2.9, fat: 1.7, confidence: "surely" },
      { name: "Absurd", portionGrams: 99999, kcal: 99999, protein: 0, carbs: 0, fat: 0 },
    ],
    note: "Estimate only",
  }));
  assert.equal(scan.items[0].name, "Chicken Biryani");
  assert.equal(scan.items[1].confidence, "medium"); // invalid confidence normalised
  assert.equal(scan.items[2].portionGrams, 2000); // clamped
  assert.equal(scan.totalKcal, 492 + 35 + 5000);
  assert.equal(parseFoodScanJson('{"items":[]}'), null);
  assert.equal(parseFoodScanJson("sorry, no"), null);
});

test("per-user daily AI limits", () => {
  assert.equal(exceedsDailyLimit("coach", AI_LIMITS.coach - 1), false);
  assert.equal(exceedsDailyLimit("coach", AI_LIMITS.coach), true);
  assert.equal(exceedsDailyLimit("food_scan", AI_LIMITS.food_scan), true);
  assert.equal(exceedsDailyLimit("plan", 0), false);
});

test("callGemini with mock provider: sends key header, parses text + usage", async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url, opts };
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"reply":"Assalam-o-Alaikum! 6000 steps — 3000 to go.","suggestions":["Water?"]}' }] } }],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40, totalTokenCount: 160 },
      }),
    };
  };
  const { text, usage, model } = await callGemini({
    model: "gemini-3.1-flash-lite",
    system: "wellness only",
    contents: coachContents({ context: "6000 steps", history: [], message: "how am I doing?", language: "en" }),
    env: { GEMINI_API_KEY: "test-key-not-real" },
    fetchImpl,
  });
  assert.match(seen.url, /models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.equal(seen.opts.headers["x-goog-api-key"], "test-key-not-real");
  assert.equal(parseCoachJson(text).suggestions[0], "Water?");
  assert.equal(usage.totalTokens, 160);
  assert.equal(model, "gemini-3.1-flash-lite");
});

test("callGemini fallback signals: no key, quota 429, empty response", async () => {
  await assert.rejects(
    () => callGemini({ model: "m", contents: [], env: {}, fetchImpl: async () => ({}) }),
    (err) => err.code === "ai_not_configured"
  );
  await assert.rejects(
    () => callGemini({
      model: "m", contents: [], env: { GEMINI_API_KEY: "x" },
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { message: "quota" } }) }),
    }),
    (err) => err.code === "ai_quota" && err.status === 429
  );
  await assert.rejects(
    () => callGemini({
      model: "m", contents: [], env: { GEMINI_API_KEY: "x" },
      fetchImpl: async () => ({ ok: true, json: async () => ({ candidates: [] }) }),
    }),
    (err) => err.code === "ai_empty"
  );
  assert.deepEqual(extractUsage({}), { promptTokens: null, outputTokens: null, totalTokens: null });
});

test("food-scan route requires auth before doing anything (source check)", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../app/api/food-scan/route.js", import.meta.url), "utf8");
  const authAt = src.indexOf("getAuthUser");
  const aiAt = src.indexOf("callGemini");
  assert.ok(authAt > 0 && aiAt > authAt, "auth check precedes Gemini call");
  assert.match(src, /MAX_BYTES/);
  assert.match(src, /image\/jpeg/);
});
