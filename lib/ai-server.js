// Server-side AI bookkeeping: per-user daily limits, usage logging, plan cache.
// Usage events land in activity_events (type 'ai_usage') so admin can report them.
import { logEvent } from "./server.js";
import { exceedsDailyLimit } from "./ai.js";

export async function aiUsedToday(sql, userId, feature) {
  const rows = await sql`
    SELECT COUNT(*)::int AS n FROM activity_events
    WHERE user_id = ${userId} AND type = 'ai_usage'
      AND metadata->>'feature' = ${feature}
      AND metadata->>'success' = 'true'
      AND created_at >= CURRENT_DATE`;
  return rows[0]?.n || 0;
}

export async function aiLimitReached(sql, userId, feature) {
  return exceedsDailyLimit(feature, await aiUsedToday(sql, userId, feature));
}

export async function logAiUsage(sql, userId, { feature, model, success, fallback, usage }) {
  await logEvent(sql, userId, "ai_usage", {
    feature,
    model: model || null,
    success: Boolean(success),
    fallback: Boolean(fallback),
    promptTokens: usage?.promptTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
    totalTokens: usage?.totalTokens ?? null,
  });
}

export async function getCachedPlan(sql, userId, kind, date) {
  const rows = await sql`
    SELECT payload, source FROM ai_cache
    WHERE user_id = ${userId} AND kind = ${kind} AND date = ${date} LIMIT 1`;
  return rows[0] ? { payload: rows[0].payload, source: rows[0].source } : null;
}

export async function cachePlan(sql, userId, kind, date, payload, source) {
  try {
    await sql`
      INSERT INTO ai_cache (user_id, kind, date, payload, source)
      VALUES (${userId}, ${kind}, ${date}, ${JSON.stringify(payload)}::jsonb, ${source})
      ON CONFLICT (user_id, kind, date) DO UPDATE
        SET payload = EXCLUDED.payload, source = EXCLUDED.source, created_at = now()`;
  } catch { /* cache is best-effort */ }
}
