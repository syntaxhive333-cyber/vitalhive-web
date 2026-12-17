// Shared API helpers: JSON envelope, honest database-pending state, auth.
import { NextResponse } from "next/server";
import { ensureDb, dbConfigured } from "./db.js";
import { hashToken, verifyAdminToken } from "./auth.js";
import { normalizeProfile, summarize } from "./health.js";

export const ok = (data = {}, status = 200) => NextResponse.json({ ok: true, ...data }, { status });
export const fail = (error, status = 400, extra = {}) =>
  NextResponse.json({ ok: false, error, ...extra }, { status });

export const DB_PENDING_MESSAGE =
  "Database connection pending — set DATABASE_URL (Neon) in Vercel env";

export function dbPending() {
  return fail("database_pending", 503, { message: DB_PENDING_MESSAGE });
}

/** Returns { sql } or { response } (503) — routes: const {sql,response}=await requireDb(); if(response) return response; */
export async function requireDb() {
  if (!dbConfigured()) return { sql: null, response: dbPending() };
  try {
    const sql = await ensureDb();
    return { sql, response: null };
  } catch (err) {
    console.error("db connect failed", err?.message);
    return { sql: null, response: fail("database_unavailable", 503, { message: "Database is configured but unreachable right now." }) };
  }
}

export function tokenFromRequest(req) {
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const cookie = req.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)vh_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function setAuthCookie(res, token) {
  res.cookies.set("vh_token", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}

export function setAdminCookie(res, token) {
  res.cookies.set("vh_admin", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}

export function clearAuthCookie(res) {
  res.cookies.set("vh_token", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    platform: row.platform,
    createdAt: new Date(row.created_at).toISOString(),
    lastActiveAt: new Date(row.last_active_at).toISOString(),
    profile: normalizeProfile(row.profile || {}),
  };
}

export async function getAuthUser(req, sql) {
  const token = tokenFromRequest(req);
  if (!token) return null;
  const rows = await sql`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now() LIMIT 1`;
  return rows[0] || null;
}

export async function touchUser(sql, userId, platform) {
  try {
    if (platform && ["android", "ios"].includes(platform)) {
      await sql`UPDATE users SET last_active_at = now(), platform = ${platform} WHERE id = ${userId}`;
    } else {
      await sql`UPDATE users SET last_active_at = now() WHERE id = ${userId}`;
    }
  } catch { /* last-active is best-effort */ }
}

export async function logEvent(sql, userId, type, metadata = {}) {
  try {
    await sql`INSERT INTO activity_events (user_id, type, metadata)
              VALUES (${userId}, ${String(type).slice(0, 80)}, ${JSON.stringify(metadata || {})}::jsonb)`;
  } catch { /* events are best-effort */ }
}

export function mapDay(row) {
  if (!row) return null;
  const date = row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10);
  return {
    date,
    steps: row.steps ?? 0,
    distanceKm: Number(row.distance_km ?? 0),
    calories: row.calories ?? 0,
    activeMinutes: row.active_minutes ?? 0,
    waterMl: row.water_ml ?? 0,
    sleepMinutes: row.sleep_minutes ?? 0,
    mood: row.mood ?? null,
    weightKg: row.weight_kg == null ? null : Number(row.weight_kg),
    workouts: Array.isArray(row.workouts) ? row.workouts : [],
    healthScore: row.health_score ?? 0,
    avgSpeedKmh: Number(row.avg_speed_kmh ?? 0),
    maxSpeedKmh: Number(row.max_speed_kmh ?? 0),
    trackingSource: row.tracking_source ?? null,
  };
}

export async function activitySummary(sql, user, days = 7) {
  const n = Math.min(90, Math.max(1, Number(days) || 7));
  const rows = await sql`
    SELECT * FROM daily_activity WHERE user_id = ${user.id}
    AND date >= (CURRENT_DATE - (${n - 1} || ' days')::interval)
    ORDER BY date ASC`;
  const mapped = rows.map(mapDay);
  const todayStr = new Date().toISOString().slice(0, 10);
  // Streak needs a wider window than the requested chart range.
  const streakRows = await sql`
    SELECT * FROM daily_activity WHERE user_id = ${user.id}
    AND date >= (CURRENT_DATE - interval '60 days') ORDER BY date ASC`;
  const summary = summarize(streakRows.map(mapDay), user.profile, todayStr);
  return { days: mapped, ...summary };
}

export function isAdminRequest(req) {
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ") && verifyAdminToken(auth.slice(7).trim())) return true;
  const cookie = req.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)vh_admin=([^;]+)/);
  return match ? verifyAdminToken(decodeURIComponent(match[1])) : false;
}

export async function readJson(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

export function validDateStr(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}
