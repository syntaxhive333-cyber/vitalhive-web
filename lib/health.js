// Daily Health Score, streaks, missions, badges — computed from real logged data only.

export const DEFAULT_PROFILE = {
  goals: [],
  age: null,
  heightCm: null,
  weightKg: null,
  stepGoal: 10000,
  waterGoalMl: 2500,
  sleepGoalMinutes: 480,
  calorieGoal: null, // optional daily kcal goal; meal analysis defaults to 2000
  language: "en",
};

export function normalizeProfile(profile = {}) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) };
  p.goals = Array.isArray(p.goals) ? p.goals.slice(0, 8).map(String) : [];
  p.stepGoal = clampNum(p.stepGoal, 1000, 50000, DEFAULT_PROFILE.stepGoal);
  p.waterGoalMl = clampNum(p.waterGoalMl, 500, 8000, DEFAULT_PROFILE.waterGoalMl);
  p.sleepGoalMinutes = clampNum(p.sleepGoalMinutes, 240, 720, DEFAULT_PROFILE.sleepGoalMinutes);
  p.age = p.age == null ? null : clampNum(p.age, 5, 120, null);
  p.heightCm = p.heightCm == null ? null : clampNum(p.heightCm, 80, 250, null);
  p.weightKg = p.weightKg == null ? null : clampNum(p.weightKg, 20, 400, null);
  p.calorieGoal = p.calorieGoal == null ? null : clampNum(p.calorieGoal, 1000, 6000, null);
  p.language = ["en", "ur"].includes(p.language) ? p.language : "en";
  return p;
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

const ratio = (v, goal) => (goal > 0 ? Math.min(1, Math.max(0, (Number(v) || 0) / goal)) : 0);

/**
 * Health Score 0–100.
 * steps 30 · sleep 25 · water 20 · active minutes 15 · mood 10.
 * A day with nothing logged scores 0 — never a made-up number.
 */
export function computeHealthScore(day = {}, profile = DEFAULT_PROFILE) {
  const p = normalizeProfile(profile);
  const workoutMinutes = Array.isArray(day.workouts)
    ? day.workouts.reduce((s, w) => s + (Number(w.minutes) || 0), 0)
    : 0;
  const active = Math.max(Number(day.activeMinutes) || 0, workoutMinutes);
  const mood = Number(day.mood) || 0; // 1–5
  const score =
    ratio(day.steps, p.stepGoal) * 30 +
    ratio(day.sleepMinutes, p.sleepGoalMinutes) * 25 +
    ratio(day.waterMl, p.waterGoalMl) * 20 +
    ratio(active, 30) * 15 +
    (mood >= 1 && mood <= 5 ? (mood / 5) * 10 : 0);
  return Math.round(score);
}

export function scoreLabel(score) {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Great";
  if (score >= 50) return "Good";
  if (score >= 30) return "Getting started";
  if (score > 0) return "Light day";
  return "No data yet";
}

function dayHasActivity(d) {
  return Boolean(
    d && ((d.steps || 0) > 0 || (d.waterMl || 0) > 0 || (d.sleepMinutes || 0) > 0 ||
      (d.activeMinutes || 0) > 0 || (Array.isArray(d.workouts) && d.workouts.length > 0))
  );
}

/** Consecutive active days ending today (or yesterday, so today doesn't break it early). */
export function computeStreak(days = [], todayStr) {
  const active = new Set(days.filter(dayHasActivity).map((d) => d.date));
  const cursor = new Date(`${todayStr}T00:00:00Z`);
  if (!active.has(todayStr)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  for (;;) {
    const key = cursor.toISOString().slice(0, 10);
    if (!active.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function computeMissions(today = {}, profile = DEFAULT_PROFILE) {
  const p = normalizeProfile(profile);
  const workoutMinutes = Array.isArray(today.workouts)
    ? today.workouts.reduce((s, w) => s + (Number(w.minutes) || 0), 0)
    : 0;
  const defs = [
    { id: "steps", title: `Walk ${p.stepGoal.toLocaleString()} steps`, current: today.steps || 0, target: p.stepGoal, unit: "steps" },
    { id: "water", title: `Drink ${(p.waterGoalMl / 1000).toFixed(1)} L water`, current: today.waterMl || 0, target: p.waterGoalMl, unit: "ml" },
    { id: "active", title: "Move for 30 active minutes", current: Math.max(today.activeMinutes || 0, workoutMinutes), target: 30, unit: "min" },
    { id: "sleep", title: `Sleep ${(p.sleepGoalMinutes / 60).toFixed(1)} hours`, current: today.sleepMinutes || 0, target: p.sleepGoalMinutes, unit: "min" },
  ];
  return defs.map((m) => ({
    ...m,
    progress: Math.round(ratio(m.current, m.target) * 100),
    done: m.current >= m.target,
  }));
}

export function computeBadges(days = [], streak = 0) {
  const totalSteps = days.reduce((s, d) => s + (d.steps || 0), 0);
  const workoutDays = days.filter((d) => Array.isArray(d.workouts) && d.workouts.length > 0).length;
  const bestScore = days.reduce((s, d) => Math.max(s, d.healthScore || 0), 0);
  const defs = [
    { id: "first-steps", title: "First Steps", detail: "Log your first activity", earned: days.some(dayHasActivity) },
    { id: "streak-3", title: "3-Day Streak", detail: "Active 3 days in a row", earned: streak >= 3 },
    { id: "streak-7", title: "Week Warrior", detail: "Active 7 days in a row", earned: streak >= 7 },
    { id: "steps-50k", title: "50K Steps", detail: "50,000 total steps logged", earned: totalSteps >= 50000 },
    { id: "steps-100k", title: "100K Club", detail: "100,000 total steps logged", earned: totalSteps >= 100000 },
    { id: "workouts-5", title: "Workout Regular", detail: "5 days with a workout", earned: workoutDays >= 5 },
    { id: "score-80", title: "Score 80+", detail: "Reach a Health Score of 80", earned: bestScore >= 80 },
    { id: "hydration", title: "Hydration Hero", detail: "Hit your water goal", earned: days.some((d) => (d.waterMl || 0) >= 2500) },
  ];
  return defs;
}

export function summarize(days = [], profile, todayStr) {
  const streak = computeStreak(days, todayStr);
  const today = days.find((d) => d.date === todayStr) || {};
  return {
    streak,
    missions: computeMissions(today, profile),
    badges: computeBadges(days, streak),
  };
}
