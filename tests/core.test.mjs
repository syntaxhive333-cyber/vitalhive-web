import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, validateSignup, validateLogin, verifyAdmin, adminConfigured, signAdminToken, verifyAdminToken, hashToken } from "../lib/auth.js";
import { computeHealthScore, computeStreak, computeMissions, computeBadges, normalizeProfile } from "../lib/health.js";
import { FOODS, searchFoods, findFood, nutritionFor } from "../lib/foods.js";
import { morningPlan, eveningReview, coachReply } from "../lib/coach.js";

test("password hashing round-trips and rejects wrong password", () => {
  const h = hashPassword("correct horse battery");
  assert.match(h, /^scrypt\$/);
  assert.equal(verifyPassword("correct horse battery", h), true);
  assert.equal(verifyPassword("wrong", h), false);
  assert.equal(verifyPassword("x", "garbage"), false);
  assert.notEqual(hashPassword("same"), hashPassword("same")); // salted
});

test("token hashing is stable and not the raw token", () => {
  assert.equal(hashToken("abc"), hashToken("abc"));
  assert.notEqual(hashToken("abc"), "abc");
});

test("signup/login validation", () => {
  assert.equal(validateSignup({ name: "Ahmed Khan", email: "a@b.com", password: "12345678", platform: "ios" }), null);
  assert.match(validateSignup({ name: "", email: "a@b.com", password: "12345678" }), /name/i);
  assert.match(validateSignup({ name: "A B", email: "nope", password: "12345678" }), /email/i);
  assert.match(validateSignup({ name: "A B", email: "a@b.com", password: "short" }), /8 characters/);
  assert.match(validateSignup({ name: "A B", email: "a@b.com", password: "12345678", platform: "web" }), /android or ios/);
  assert.equal(validateLogin({ email: "a@b.com", password: "x" }), null);
  assert.match(validateLogin({ email: "bad", password: "" }), /email/i);
});

test("admin guard: configured, hash verify, signed token expiry", () => {
  const env = { ADMIN_EMAIL: "admin@vitalhive.app", ADMIN_PASSWORD_HASH: hashPassword("s3cret-admin"), SESSION_SECRET: "test-secret" };
  assert.equal(adminConfigured(env), true);
  assert.equal(adminConfigured({}), false);
  assert.equal(verifyAdmin("admin@vitalhive.app", "s3cret-admin", env), true);
  assert.equal(verifyAdmin("ADMIN@vitalhive.app", "s3cret-admin", env), true);
  assert.equal(verifyAdmin("admin@vitalhive.app", "wrong", env), false);
  assert.equal(verifyAdmin("other@vitalhive.app", "s3cret-admin", env), false);
  const token = signAdminToken(env, 1_000_000);
  assert.equal(verifyAdminToken(token, env, 1_000_001), true);
  assert.equal(verifyAdminToken(token, env, 1_000_000 + 13 * 3600 * 1000), false); // expired
  assert.equal(verifyAdminToken(token + "x", env, 1_000_001), false);
  assert.equal(verifyAdminToken(token, {}, 1_000_001), false);
});

test("health score: empty day is 0, full day is 100, partial scales", () => {
  assert.equal(computeHealthScore({}), 0);
  assert.equal(computeHealthScore({ steps: 10000, sleepMinutes: 480, waterMl: 2500, activeMinutes: 30, mood: 5 }), 100);
  const half = computeHealthScore({ steps: 5000, sleepMinutes: 240, waterMl: 1250, activeMinutes: 15, mood: 0 });
  assert.equal(half, 45); // 15 + 12.5 + 10 + 7.5
  assert.ok(computeHealthScore({ steps: 999999 }) <= 30); // capped per component
  assert.equal(computeHealthScore({ workouts: [{ type: "Yoga", minutes: 30 }] }), 15);
});

test("profile normalization clamps goals", () => {
  const p = normalizeProfile({ stepGoal: 5, waterGoalMl: 99999, language: "xx", goals: "nope" });
  assert.equal(p.stepGoal, 1000);
  assert.equal(p.waterGoalMl, 8000);
  assert.equal(p.language, "en");
  assert.deepEqual(p.goals, []);
});

test("streak counts consecutive active days, tolerates today not yet logged", () => {
  const days = [
    { date: "2026-12-14", steps: 5000 },
    { date: "2026-12-15", waterMl: 1000 },
    { date: "2026-12-16", steps: 8000 },
  ];
  assert.equal(computeStreak(days, "2026-12-16"), 3);
  assert.equal(computeStreak(days, "2026-12-17"), 3);
  assert.equal(computeStreak(days, "2026-12-19"), 0);
  assert.equal(computeStreak([], "2026-12-16"), 0);
});

test("missions and badges derive from real data", () => {
  const missions = computeMissions({ steps: 10000, waterMl: 1000 }, {});
  assert.equal(missions.find((m) => m.id === "steps").done, true);
  assert.equal(missions.find((m) => m.id === "water").progress, 40);
  const badges = computeBadges([{ date: "2026-12-16", steps: 60000, healthScore: 85, workouts: [{}] }], 7);
  assert.equal(badges.find((b) => b.id === "streak-7").earned, true);
  assert.equal(badges.find((b) => b.id === "steps-50k").earned, true);
  assert.equal(badges.find((b) => b.id === "steps-100k").earned, false);
});

test("food database: 30+ desi items, search and nutrition math", () => {
  assert.ok(FOODS.length >= 30);
  for (const q of ["biryani", "roti", "daal", "karahi", "chai", "samosa"]) {
    assert.ok(searchFoods(q).length >= 1, `search ${q}`);
  }
  const biryani = findFood("chicken-biryani");
  const n = nutritionFor(biryani, 300);
  assert.equal(n.kcal, Math.round(biryani.kcalPer100g * 3));
  assert.equal(findFood("Chicken Biryani").id, "chicken-biryani");
  assert.equal(findFood("unicorn steak"), null);
});

test("coach: morning/evening plans and rule replies use user data", () => {
  const user = { name: "Ahmed Khan", profile: { goals: ["weight-loss"] } };
  const mp = morningPlan(user, {}, { sleepMinutes: 300, steps: 2000 });
  assert.match(mp.title, /Ahmed/);
  assert.ok(mp.plan.some((s) => /slept 5h/.test(s)));
  const er = eveningReview(user, { healthScore: 62, steps: 12000, waterMl: 2600 });
  assert.ok(er.plan.some((s) => /62/.test(s)));
  assert.match(coachReply(user, "how much water left?", { waterMl: 1000 }).reply, /1500 ml/);
  assert.match(coachReply(user, "biryani calories?", {}).reply, /164 kcal/);
  assert.match(coachReply(user, "I have chest pain", {}).reply, /doctor/);
  assert.ok(coachReply(user, "suggest a workout", {}).reply.length > 40);
});
