import { ok, fail, requireDb, publicUser, getAuthUser } from "../../../../lib/server.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { sql, response } = await requireDb();
  if (response) return response;
  const user = await getAuthUser(req, sql);
  if (!user) return fail("Not signed in.", 401);
  return ok({ user: publicUser(user) });
}
