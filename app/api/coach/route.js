import { ok, fail, requireDb, getAuthUser, readJson, publicUser, activitySummary } from "../../../lib/server.js";
import { morningPlan, eveningReview, coachReply } from "../../../lib/coach.js";
import {
  aiConfigured, chatModel, callGemini, SAFETY_PROMPT, buildHealthContext,
  coachContents, planContents, parseCoachJson, parsePlanJson,
} from "../../../lib/ai.js";
import { aiLimitReached, logAiUsage, getCachedPlan, cachePlan } from "../../../lib/ai-server.js";

export const dynamic = "force-dynamic";

async function context(req) {
  const { sql, response } = await requireDb();
  if (response) return { response };
  const user = await getAuthUser(req, sql);
  if (!user) return { response: fail("Not signed in.", 401) };
  const summary = await activitySummary(sql, user, 7);
  const todayStr = new Date().toISOString().slice(0, 10);
  const today = summary.days.find((d) => d.date === todayStr) || { date: todayStr, healthScore: 0 };
  const yesterday = summary.days.filter((d) => d.date < todayStr).pop() || {};
  return { sql, user: publicUser(user), today, yesterday, week: summary.days, todayStr };
}

export async function GET(req) {
  const ctx = await context(req);
  if (ctx.response) return ctx.response;
  const kind = new URL(req.url).searchParams.get("kind") === "evening" ? "evening" : "morning";
  const rules = () => (kind === "evening"
    ? eveningReview(ctx.user, ctx.today)
    : morningPlan(ctx.user, ctx.today, ctx.yesterday));

  // Cached once per user per day (Gemini plans only; rules are instant anyway).
  const cached = await getCachedPlan(ctx.sql, ctx.user.id, kind, ctx.todayStr).catch(() => null);
  if (cached) return ok({ kind, ...cached.payload, source: cached.source, cached: true });

  if (aiConfigured() && !(await aiLimitReached(ctx.sql, ctx.user.id, "plan").catch(() => true))) {
    try {
      const healthContext = buildHealthContext(ctx.user.profile, ctx.today, ctx.week);
      const { text, usage, model } = await callGemini({
        model: chatModel(),
        system: SAFETY_PROMPT,
        contents: planContents({ context: healthContext, kind, language: ctx.user.profile?.language }),
      });
      const parsed = parsePlanJson(text);
      if (!parsed) throw Object.assign(new Error("Unparseable plan"), { code: "ai_parse" });
      await logAiUsage(ctx.sql, ctx.user.id, { feature: "plan", model, success: true, fallback: false, usage });
      await cachePlan(ctx.sql, ctx.user.id, kind, ctx.todayStr, parsed, "gemini");
      return ok({ kind, ...parsed, source: "gemini" });
    } catch (err) {
      await logAiUsage(ctx.sql, ctx.user.id, { feature: "plan", model: chatModel(), success: false, fallback: true });
      console.error("coach plan fallback:", err.code || err.message);
    }
  }
  return ok({ kind, ...rules(), source: "rules" });
}

export async function POST(req) {
  const ctx = await context(req);
  if (ctx.response) return ctx.response;
  const body = await readJson(req);
  const message = String(body.message || "").slice(0, 1000);
  if (!message.trim()) return fail("message is required.", 400);

  if (aiConfigured() && !(await aiLimitReached(ctx.sql, ctx.user.id, "coach").catch(() => true))) {
    try {
      const healthContext = buildHealthContext(ctx.user.profile, ctx.today, ctx.week);
      const { text, usage, model } = await callGemini({
        model: chatModel(),
        system: SAFETY_PROMPT,
        contents: coachContents({
          context: healthContext,
          history: body.history,
          message,
          language: ctx.user.profile?.language,
        }),
      });
      const parsed = parseCoachJson(text);
      if (!parsed) throw Object.assign(new Error("Unparseable reply"), { code: "ai_parse" });
      await logAiUsage(ctx.sql, ctx.user.id, { feature: "coach", model, success: true, fallback: false, usage });
      return ok({ ...parsed, source: "gemini" });
    } catch (err) {
      await logAiUsage(ctx.sql, ctx.user.id, { feature: "coach", model: chatModel(), success: false, fallback: true });
      console.error("coach chat fallback:", err.code || err.message);
    }
  }
  const result = coachReply(ctx.user, message, ctx.today, ctx.week);
  return ok({ ...result, source: "rules" });
}
