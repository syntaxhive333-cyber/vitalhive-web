// AI Coach — honest, rule-based personalisation from the user's own logged data.
// No external AI service is called; the UI labels it as suggestions generated
// from your data. Wellness guidance only, never diagnosis or treatment.
import { normalizeProfile, scoreLabel } from "./health.js";

const firstName = (user) => (user?.name || "there").split(" ")[0];

export function morningPlan(user, today = {}, yesterday = {}) {
  const p = normalizeProfile(user?.profile);
  const plan = [];
  if ((yesterday.sleepMinutes || 0) > 0 && yesterday.sleepMinutes < p.sleepGoalMinutes * 0.8) {
    plan.push(`You slept ${Math.round(yesterday.sleepMinutes / 60 * 10) / 10}h last night — aim for lights-out 30 minutes earlier tonight.`);
  } else if ((yesterday.sleepMinutes || 0) >= p.sleepGoalMinutes) {
    plan.push("Great sleep last night — that energy is perfect for a stronger workout today.");
  } else {
    plan.push("Log last night's sleep so your plan can adapt to your recovery.");
  }
  plan.push(`Walk ${p.stepGoal.toLocaleString()} steps — three 10-minute walks after meals gets you most of the way.`);
  plan.push(`Drink ${(p.waterGoalMl / 1000).toFixed(1)} L of water; start with a full glass now.`);
  if ((yesterday.steps || 0) > 0 && yesterday.steps < p.stepGoal * 0.5) {
    plan.push("Yesterday was a light movement day — a 20-minute morning walk will reset your streak energy.");
  } else {
    plan.push("Add one 20–30 minute workout: bodyweight circuit, yoga, or a brisk walk.");
  }
  if (p.goals.includes("weight-loss")) plan.push("Keep lunch protein-first (daal, chicken, yogurt) and swap sweet chai for green tea once today.");
  if (p.goals.includes("muscle")) plan.push("Hit protein at every meal today — eggs, chicken, daal or yogurt.");
  if (p.goals.includes("sleep")) plan.push("No screens 30 minutes before bed; keep the room cool and dark.");
  if (p.goals.includes("stress")) plan.push("Take a 4-minute breathing break mid-day — in for 4, hold 4, out for 4.");
  return {
    title: `Good morning, ${firstName(user)}`,
    plan: plan.slice(0, 5),
    suggestions: ["How is my sleep?", "Water reminder plan", "Suggest a workout", "Healthy desi lunch ideas"],
  };
}

export function eveningReview(user, today = {}) {
  const p = normalizeProfile(user?.profile);
  const plan = [];
  const score = today.healthScore ?? 0;
  plan.push(`Today's Health Score is ${score} (${scoreLabel(score)}).`);
  if ((today.steps || 0) >= p.stepGoal) plan.push(`Step goal smashed: ${(today.steps || 0).toLocaleString()} steps.`);
  else if ((today.steps || 0) > 0) plan.push(`${(p.stepGoal - today.steps).toLocaleString()} steps short of goal — a short evening walk closes the gap.`);
  else plan.push("No steps logged yet today — log your day before bed so your streak stays honest.");
  if ((today.waterMl || 0) >= p.waterGoalMl) plan.push("Hydration goal reached. Well done.");
  else plan.push(`Water is at ${((today.waterMl || 0) / 1000).toFixed(1)} L of ${(p.waterGoalMl / 1000).toFixed(1)} L — one more glass before dinner.`);
  plan.push(`Aim for ${(p.sleepGoalMinutes / 60).toFixed(1)}h sleep tonight; wind down without screens for the last 30 minutes.`);
  return {
    title: `Evening review, ${firstName(user)}`,
    plan,
    suggestions: ["How did I do this week?", "Tips to sleep better", "Plan tomorrow's workout"],
  };
}

const MEDICAL = /\b(pain|chest|dizz|faint|fever|bleed|diagnos|disease|diabetes|blood pressure|medicine dose|prescri|symptom|sick|ill|doctor|hospital|emergency)\b/i;

export function coachReply(user, message, today = {}, week = []) {
  const p = normalizeProfile(user?.profile);
  const m = String(message || "").toLowerCase();
  const suggestions = ["Morning plan", "How is my sleep?", "Suggest a workout", "Water goal help"];
  if (!m.trim()) return { reply: "Ask me about your steps, sleep, water, food or workouts — I answer from your own logged data.", suggestions };
  if (MEDICAL.test(m)) {
    return {
      reply: "I can help with everyday wellness habits, but I can't diagnose or advise on symptoms or medication. Please talk to a qualified doctor — urgently if symptoms are severe. I can still help you log how you feel today.",
      suggestions: ["Log my mood", "Breathing exercise", "Sleep tips"],
    };
  }
  if (/morning plan|plan.*today|today.*plan/.test(m)) {
    const mp = morningPlan(user, today, week[week.length - 2] || {});
    return { reply: `${mp.title}. ${mp.plan.join(" ")}`, suggestions: mp.suggestions };
  }
  if (/sleep|tired|insomnia/.test(m)) {
    const slept = week.filter((d) => d.sleepMinutes > 0);
    const avg = slept.length ? Math.round(slept.reduce((s, d) => s + d.sleepMinutes, 0) / slept.length / 6) / 10 : null;
    return {
      reply: avg
        ? `Your average sleep this week is ${avg}h against a ${(p.sleepGoalMinutes / 60).toFixed(1)}h goal. Keep a fixed wake time, dim lights an hour before bed, and avoid chai/coffee after 4pm.`
        : `No sleep logged yet this week. Log last night in Sleep & Mind and I'll track your average against your ${(p.sleepGoalMinutes / 60).toFixed(1)}h goal.`,
      suggestions: ["Wind-down routine", "Breathing exercise"],
    };
  }
  if (/water|hydrat|drink/.test(m)) {
    const left = Math.max(0, p.waterGoalMl - (today.waterMl || 0));
    return {
      reply: left === 0
        ? `Hydration goal reached today (${(p.waterGoalMl / 1000).toFixed(1)} L). Keep sipping steadily rather than forcing more.`
        : `You've had ${((today.waterMl || 0) / 1000).toFixed(1)} L so far — ${left} ml to your goal. That's about ${Math.ceil(left / 250)} more glasses; one now, one with each meal.`,
      suggestions: ["Log a glass of water", "Morning plan"],
    };
  }
  if (/step|walk|active|activity/.test(m)) {
    const left = Math.max(0, p.stepGoal - (today.steps || 0));
    return {
      reply: left === 0
        ? `Step goal done: ${(today.steps || 0).toLocaleString()} steps today. Excellent consistency.`
        : `You're at ${(today.steps || 0).toLocaleString()} of ${p.stepGoal.toLocaleString()} steps. ${left.toLocaleString()} to go — roughly a ${Math.max(5, Math.round(left / 100))}-minute walk.`,
      suggestions: ["Suggest a workout", "How did I do this week?"],
    };
  }
  if (/workout|exercise|gym|train|yoga|run/.test(m)) {
    const goal = p.goals[0] || "general fitness";
    return {
      reply: `For ${goal.replace(/-/g, " ")}, try today: 5-min warm-up walk, 3 rounds of 12 squats, 10 push-ups (wall if needed), 30s plank, then a 5-min stretch. Log it in Workouts when done — 20–25 minutes total, no equipment.`,
      suggestions: ["Log a workout", "Protein ideas", "Stretch routine"],
    };
  }
  if (/food|eat|biryani|diet|calorie|lunch|dinner|breakfast|protein/.test(m)) {
    return {
      reply: "Desi plate that works: half salad/sabzi, quarter protein (daal, chicken karahi, tikka, yogurt), quarter roti or rice. Chicken biryani is roughly 164 kcal per 100g — a 300g plate is about 490 kcal. Search any dish in Food & Water for an estimate.",
      suggestions: ["Biryani calories", "Healthy desi lunch ideas", "Water goal help"],
    };
  }
  if (/weight|lose|fat/.test(m)) {
    const weights = week.filter((d) => d.weightKg > 0);
    const trend = weights.length >= 2
      ? ` Your logged weight moved from ${weights[0].weightKg} kg to ${weights[weights.length - 1].weightKg} kg this week.`
      : " Log your weight a few times a week to see a trend.";
    return {
      reply: `Sustainable pace beats crash diets: small calorie deficit, protein at each meal, daily walks, 7–8h sleep.${trend}`,
      suggestions: ["Morning plan", "Suggest a workout"],
    };
  }
  if (/week|progress|score|streak/.test(m)) {
    const scores = week.filter((d) => (d.healthScore || 0) > 0);
    const avg = scores.length ? Math.round(scores.reduce((s, d) => s + d.healthScore, 0) / scores.length) : 0;
    return {
      reply: scores.length
        ? `Your average Health Score over ${scores.length} logged day(s) is ${avg} (${scoreLabel(avg)}). Today's score is ${today.healthScore ?? 0}. Consistency on sleep + steps moves it fastest.`
        : "No scored days yet — log steps, water and sleep today and your first Health Score appears.",
      suggestions: ["Morning plan", "How is my sleep?"],
    };
  }
  if (/mood|stress|anxious|relax|breath/.test(m)) {
    return {
      reply: "Try box breathing for 2 minutes: inhale 4s, hold 4s, exhale 4s, hold 4s. Then a short walk outside. Log your mood in Sleep & Mind so we can spot patterns together.",
      suggestions: ["Breathing exercise", "Sleep tips"],
    };
  }
  if (/hello|hi|salam|assalam/.test(m)) {
    return { reply: `Wa alaikum assalam, ${firstName(user)}! Your Health Score today is ${today.healthScore ?? 0}. Ask me about steps, sleep, water, food or a workout.`, suggestions };
  }
  return {
    reply: `Here's what I see in your data: Health Score ${today.healthScore ?? 0}, ${(today.steps || 0).toLocaleString()} steps, ${((today.waterMl || 0) / 1000).toFixed(1)} L water today. Ask me about sleep, steps, water, food or workouts for a personalised suggestion.`,
    suggestions,
  };
}
