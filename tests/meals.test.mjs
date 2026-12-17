import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseFoodScanJson, rulesMealAnalysis, buildMealAnalysis, scaleMealAnalysis,
  computeDigestion, computeBurnEquivalents, computeMealHealthScore, dailyGoalKcal,
  foodScanContents,
} from "../lib/ai.js";
import {
  saveMeal, listMeals, getOwnedMeal, patchMeal, deleteMeal,
  validateMealImage, base64Bytes, MEAL_CAP_PER_USER, MealError,
} from "../lib/meals.js";

const ANALYSIS_KEYS = [
  "mealName", "aiDescription", "userDescription", "items", "totals", "totalKcal",
  "healthScore", "healthVerdict", "digestion", "burnEquivalents", "dailyContext",
  "positives", "watchOuts", "healthierSwap", "nextMealSuggestion",
  "portionMultiplier", "estimate", "source", "savedMealId", "note",
];

function assertAnalysisShape(a, source) {
  for (const k of ANALYSIS_KEYS) assert.ok(k in a, `missing ${k}`);
  assert.equal(a.source, source);
  assert.equal(a.estimate, true);
  assert.equal(a.totalKcal, a.totals.kcal);
  for (const k of ["kcal", "protein", "carbs", "fat", "fiber", "sugar", "sodiumMg", "waterMl"])
    assert.equal(typeof a.totals[k], "number", `totals.${k}`);
  for (const item of a.items)
    for (const k of ["name", "portionGrams", "kcal", "protein", "carbs", "fat", "fiber", "sugar", "sodiumMg", "confidence"])
      assert.ok(k in item, `item missing ${k}`);
  assert.ok(a.healthScore >= 0 && a.healthScore <= 100);
  assert.match(a.digestion.estimatedTime, /hours$/);
  assert.ok(["light", "moderate", "heavy"].includes(a.digestion.heaviness));
  assert.ok(Array.isArray(a.digestion.tips) && a.digestion.tips.length);
  for (const k of ["walkingMinutes", "runningMinutes", "cyclingMinutes"])
    assert.equal(typeof a.burnEquivalents[k], "number");
  assert.equal(typeof a.dailyContext.percentOfDailyGoal, "number");
  assert.ok(a.dailyContext.dailyGoalKcal >= 1000);
}

test("Gemini scan JSON -> full rich analysis, backward compatible", () => {
  const a = parseFoodScanJson(JSON.stringify({
    mealName: "Chicken Biryani + Raita",
    aiDescription: "Fragrant layered rice with chicken, raita on the side.",
    items: [
      { name: "Chicken Biryani", portionGrams: 300, kcal: 492, protein: 25.5, carbs: 63, fat: 15.6, fiber: 4, sugar: 6, sodiumMg: 720, waterMl: 180, confidence: "high" },
      { name: "Raita", portionGrams: 60, kcal: 35, protein: 1.8, carbs: 2.9, fat: 1.7, confidence: "medium" },
    ],
    positives: ["Good protein"], watchOuts: ["Salty"],
    healthierSwap: "Brown rice", nextMealSuggestion: "Light daal",
    digestion: { notes: "Filling but balanced.", tips: ["Walk after"] },
    note: "Estimate only",
  }), { description: "biryani lunch", profile: { calorieGoal: 1800, weightKg: 70 } });
  assertAnalysisShape(a, "gemini");
  assert.equal(a.mealName, "Chicken Biryani + Raita");
  assert.equal(a.userDescription, "biryani lunch");
  assert.equal(a.totalKcal, 527);
  assert.equal(a.totals.sodiumMg, 720 + Math.round(35 * 1.4)); // missing sodium estimated
  assert.equal(a.dailyContext.dailyGoalKcal, 1800);
  assert.equal(a.dailyContext.percentOfDailyGoal, Math.round((527 / 1800) * 100));
  assert.deepEqual(a.positives, ["Good protein"]);
  assert.equal(a.digestion.notes, "Filling but balanced.");
  assert.equal(a.savedMealId, null);
});

test("rules fallback: same shape, description matched to desi database", () => {
  const a = rulesMealAnalysis({ description: "chicken biryani 300g with raita" });
  assertAnalysisShape(a, "rules");
  assert.equal(a.items.length, 2);
  assert.equal(a.totals.kcal, 492 + 46);
  assert.match(a.aiDescription, /food database/);
  const vague = rulesMealAnalysis({ description: "" });
  assertAnalysisShape(vague, "rules");
  assert.equal(vague.items[0].confidence, "low");
  assert.match(vague.aiDescription, /typical-plate/);
  const chai = rulesMealAnalysis({ description: "chai and samosa" });
  assert.equal(chai.items.length, 2);
});

test("digestion + burn + health are deterministic from macros", () => {
  const light = computeDigestion({ kcal: 250, protein: 10, fat: 6, fiber: 5 });
  const heavy = computeDigestion({ kcal: 950, protein: 35, fat: 48, fiber: 3 });
  assert.equal(light.heaviness, "light");
  assert.equal(heavy.heaviness, "heavy");
  assert.ok(heavy.estimatedHours > light.estimatedHours);
  assert.deepEqual(computeDigestion({ kcal: 500, protein: 25, fat: 18, fiber: 5 }),
    computeDigestion({ kcal: 500, protein: 25, fat: 18, fiber: 5 }));
  const burn = computeBurnEquivalents(420, 70);
  assert.equal(burn.walkingMinutes, 100);
  assert.ok(burn.runningMinutes < burn.cyclingMinutes && burn.cyclingMinutes < burn.walkingMinutes);
  assert.ok(computeBurnEquivalents(420, 100).walkingMinutes < burn.walkingMinutes);
  assert.equal(computeBurnEquivalents(0).walkingMinutes, 0);
  const healthy = computeMealHealthScore({ kcal: 500, protein: 40, carbs: 45, fat: 14, fiber: 10, sugar: 6, sodiumMg: 500 });
  const treat = computeMealHealthScore({ kcal: 600, protein: 5, carbs: 80, fat: 30, fiber: 1, sugar: 55, sodiumMg: 900 });
  assert.ok(healthy > treat + 25, `${healthy} vs ${treat}`);
  assert.equal(dailyGoalKcal({}), 2000);
  assert.equal(dailyGoalKcal({ calorieGoal: 1600 }), 1600);
  assert.equal(dailyGoalKcal({ calorieGoal: 50 }), 2000);
});

test("portion rescaling recomputes totals/digestion/burn, no double-apply", () => {
  const base = rulesMealAnalysis({ description: "chicken biryani 300g" });
  const big = scaleMealAnalysis(base, 1.5, { portionMultiplier: 1.5 });
  assert.equal(big.totals.kcal, Math.round(base.totals.kcal * 1.5));
  assert.equal(big.portionMultiplier, 1.5);
  assert.ok(big.burnEquivalents.walkingMinutes > base.burnEquivalents.walkingMinutes);
  const back = scaleMealAnalysis(big, 1 / 1.5, { portionMultiplier: 1 });
  assert.ok(Math.abs(back.totals.kcal - base.totals.kcal) <= 1);
  const half = rulesMealAnalysis({ description: "chicken biryani 300g", portionMultiplier: 0.5 });
  assert.equal(half.totals.kcal, Math.round(base.totals.kcal / 2));
});

test("scan prompt carries the user description hint", () => {
  const parts = foodScanContents({ imageBase64: "AAAA", mimeType: "image/jpeg", description: "haleem with lemon" })[0].parts;
  assert.match(parts[1].text, /haleem with lemon/);
  assert.match(parts[1].text, /mealName/);
  assert.match(parts[1].text, /sodiumMg/);
});

/* In-memory repo implementing the lib/meals.js interface. */
function fakeRepo() {
  const meals = new Map();
  const foodLog = new Map();
  let seq = 0;
  return {
    meals, foodLog,
    async countMeals(userId) { return [...meals.values()].filter((m) => m.user_id === userId).length; },
    async insertFoodLog(userId, date, v) {
      const id = `food-${++seq}`;
      foodLog.set(id, { id, user_id: userId, date, ...v });
      return id;
    },
    async insertMeal(m) {
      const row = {
        id: `meal-${++seq}`, user_id: m.userId, image_data: m.imageData,
        thumb_data: m.thumbData, mime: m.mime, description: m.description,
        ai: m.ai, total_kcal: m.totalKcal, health_score: m.healthScore,
        food_log_id: m.foodLogId, portion_multiplier: m.portionMultiplier,
        created_at: new Date(),
      };
      meals.set(row.id, row);
      return row;
    },
    async listMeals(userId, { date, limit, offset }) {
      const all = [...meals.values()]
        .filter((m) => m.user_id === userId)
        .filter((m) => !date || m.created_at.toISOString().slice(0, 10) === date)
        .sort((a, b) => b.created_at - a.created_at);
      return { rows: all.slice(offset, offset + limit), total: all.length };
    },
    async todayStats(userId, dateStr) {
      const todays = [...meals.values()].filter(
        (m) => m.user_id === userId && m.created_at.toISOString().slice(0, 10) === dateStr);
      return { count: todays.length, kcal: todays.reduce((s, m) => s + m.total_kcal, 0) };
    },
    async getMeal(id) { return meals.get(id) || null; },
    async updateMeal(id, f) {
      const row = meals.get(id);
      if (f.description !== undefined) row.description = f.description;
      if (f.ai) row.ai = f.ai;
      if (f.totalKcal != null) row.total_kcal = f.totalKcal;
      if (f.healthScore != null) row.health_score = f.healthScore;
      if (f.portionMultiplier != null) row.portion_multiplier = f.portionMultiplier;
      return row;
    },
    async updateFoodLog(id, v) { Object.assign(foodLog.get(id), v); },
    async deleteFoodLog(id, userId) {
      if (foodLog.get(id)?.user_id === userId) foodLog.delete(id);
    },
    async deleteMeal(id, userId) {
      if (meals.get(id)?.user_id === userId) meals.delete(id);
    },
  };
}

const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");

test("save/list/patch/delete with linked food_log (no double counting)", async () => {
  const repo = fakeRepo();
  const analysis = rulesMealAnalysis({ description: "chicken biryani 300g with raita" });
  const row = await saveMeal(repo, "user-a", {
    imageBase64: TINY_JPEG, thumbBase64: TINY_JPEG, mimeType: "image/jpeg",
    description: "biryani lunch", analysis,
  });
  assert.equal(repo.foodLog.size, 1); // exactly one linked entry
  const linked = [...repo.foodLog.values()][0];
  assert.equal(linked.kcal, analysis.totals.kcal);
  assert.equal(row.food_log_id, linked.id);

  const list = await listMeals(repo, "user-a", {});
  assert.equal(list.total, 1);
  assert.equal(list.todayCount, 1);
  assert.equal(list.todayKcal, analysis.totals.kcal);
  assert.match(list.meals[0].thumbDataUrl, /^data:image\/jpeg;base64,/);
  assert.equal(list.meals[0].mealName, analysis.mealName);

  // Portion PATCH rescales analysis + linked food_log together.
  const patched = await patchMeal(repo, "user-a", row.id, { portionMultiplier: 0.5 });
  assert.equal(patched.total_kcal, Math.round(analysis.totals.kcal / 2));
  assert.equal(repo.foodLog.get(linked.id).kcal, patched.total_kcal);
  assert.equal(repo.foodLog.size, 1);
  // Absolute multiplier: back to 1 restores the original, not 0.5x again.
  const restored = await patchMeal(repo, "user-a", row.id, { portionMultiplier: 1, description: "edited" });
  assert.ok(Math.abs(restored.total_kcal - analysis.totals.kcal) <= 1);
  assert.equal(restored.description, "edited");

  // Delete removes meal AND its linked calories.
  assert.equal(await deleteMeal(repo, "user-a", row.id), true);
  assert.equal(repo.meals.size, 0);
  assert.equal(repo.foodLog.size, 0);
});

test("ownership: other users cannot read, patch or delete a meal", async () => {
  const repo = fakeRepo();
  const row = await saveMeal(repo, "user-a", {
    imageBase64: TINY_JPEG, mimeType: "image/jpeg",
    analysis: rulesMealAnalysis({ description: "daal 250g" }),
  });
  assert.equal(await getOwnedMeal(repo, "user-b", row.id), null);
  assert.equal(await patchMeal(repo, "user-b", row.id, { description: "hacked" }), null);
  assert.equal(await deleteMeal(repo, "user-b", row.id), false);
  assert.equal((await listMeals(repo, "user-b", {})).total, 0);
  assert.ok(await getOwnedMeal(repo, "user-a", row.id));
});

test("journal cap and image validation give clear errors", async () => {
  const repo = fakeRepo();
  const analysis = rulesMealAnalysis({ description: "roti" });
  for (let i = 0; i < MEAL_CAP_PER_USER; i++) {
    await saveMeal(repo, "user-a", { imageBase64: TINY_JPEG, mimeType: "image/jpeg", analysis });
  }
  await assert.rejects(
    () => saveMeal(repo, "user-a", { imageBase64: TINY_JPEG, mimeType: "image/jpeg", analysis }),
    (err) => err instanceof MealError && err.code === "meal_journal_full" && /Delete some older meals/.test(err.message)
  );
  // Another user is unaffected by user-a's cap.
  await saveMeal(repo, "user-b", { imageBase64: TINY_JPEG, mimeType: "image/jpeg", analysis });

  const big = Buffer.alloc(1024 * 1024 + 10).toString("base64");
  assert.ok(base64Bytes(big) > 1024 * 1024);
  assert.throws(
    () => validateMealImage({ imageBase64: big, mimeType: "image/jpeg" }),
    (err) => err.code === "image_too_large_to_save" && err.status === 413
  );
  assert.throws(
    () => validateMealImage({ imageBase64: TINY_JPEG, mimeType: "image/gif" }),
    (err) => err.status === 415
  );
  assert.throws(
    () => validateMealImage({ imageBase64: "not!!base64", mimeType: "image/jpeg" }),
    (err) => err.code === "invalid_image"
  );
  const okImg = validateMealImage({ imageBase64: `data:image/jpeg;base64,${TINY_JPEG}`, mimeType: "image/jpeg" });
  assert.equal(okImg.imageData, TINY_JPEG);
});

test("meal routes enforce auth + ownership (source check)", async () => {
  const { readFile } = await import("node:fs/promises");
  const list = await readFile(new URL("../app/api/meals/route.js", import.meta.url), "utf8");
  const detail = await readFile(new URL("../app/api/meals/[id]/route.js", import.meta.url), "utf8");
  const scan = await readFile(new URL("../app/api/food-scan/route.js", import.meta.url), "utf8");
  assert.match(list, /getAuthUser/);
  assert.match(detail, /getOwnedMeal|patchMeal|deleteMeal/);
  assert.ok(scan.indexOf("getAuthUser") < scan.indexOf("callGemini"), "auth before Gemini");
  assert.match(scan, /rulesMealAnalysis/); // fallback keeps the same shape
  assert.match(scan, /aiLimitReached/); // daily Gemini limit stays
  const admin = await readFile(new URL("../app/api/admin/users/route.js", import.meta.url), "utf8");
  assert.match(admin, /mealsCount/);
  assert.doesNotMatch(admin, /image_data|thumb_data/); // admin never gets photos
});
