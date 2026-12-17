import { ok, fail, requireDb, getAuthUser, readJson, logEvent, touchUser } from "../../../lib/server.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  const body = await readJson(req);
  if (!body.type) return fail("type is required.", 400);
  await logEvent(sql, user.id, body.type, body.metadata || {});
  await touchUser(sql, user.id);
  return ok({});
}
