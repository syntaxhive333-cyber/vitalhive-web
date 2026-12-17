import { ok, fail, requireDb, getAuthUser, readJson, touchUser, logEvent } from "../../../lib/server.js";

export const dynamic = "force-dynamic";

const mapMed = (r) => ({
  id: r.id,
  name: r.name,
  dose: r.dose,
  times: Array.isArray(r.times) ? r.times : [],
  active: r.active,
  createdAt: new Date(r.created_at).toISOString(),
});

export async function GET(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const rows = await sql`SELECT * FROM medicines WHERE user_id = ${user.id} AND active = true ORDER BY created_at ASC`;
  return ok({ medicines: rows.map(mapMed) });
}

export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const body = await readJson(req);
  if (!body.name || String(body.name).trim().length < 1) return fail("Medicine name is required.", 400);
  const times = Array.isArray(body.times)
    ? body.times.filter((t) => /^\d{2}:\d{2}$/.test(String(t))).slice(0, 6)
    : [];
  const rows = await sql`
    INSERT INTO medicines (user_id, name, dose, times)
    VALUES (${user.id}, ${String(body.name).trim().slice(0, 80)}, ${String(body.dose || "").slice(0, 60)},
      ${JSON.stringify(times)}::jsonb)
    RETURNING *`;
  await touchUser(sql, user.id);
  await logEvent(sql, user.id, "medicine_added", {});
  return ok({ medicine: mapMed(rows[0]) }, 201);
}

export async function DELETE(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return fail("id is required.", 400);
  await sql`UPDATE medicines SET active = false WHERE id = ${id} AND user_id = ${user.id}`;
  return ok({});
}
