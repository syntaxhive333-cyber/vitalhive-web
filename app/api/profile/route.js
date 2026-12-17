import { ok, fail, requireDb, publicUser, getAuthUser, readJson, touchUser, logEvent } from "../../../lib/server.js";
import { normalizeProfile } from "../../../lib/health.js";

export const dynamic = "force-dynamic";

export async function PUT(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const body = await readJson(req);
  const incoming = body.profile && typeof body.profile === "object" ? body.profile : body;
  const profile = normalizeProfile({ ...(user.profile || {}), ...incoming });
  const name = incoming.name ? String(incoming.name).trim().slice(0, 80) : user.name;
  const rows = await sql`
    UPDATE users SET profile = ${JSON.stringify(profile)}::jsonb, name = ${name}, last_active_at = now()
    WHERE id = ${user.id} RETURNING *`;
  await logEvent(sql, user.id, "profile_updated", { goals: profile.goals });
  return ok({ user: publicUser(rows[0]) });
}
