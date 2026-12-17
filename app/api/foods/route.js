import { ok } from "../../../lib/server.js";
import { searchFoods } from "../../../lib/foods.js";

export const dynamic = "force-dynamic";

// Food database is static reference data, so search works even while the
// user database connection is pending (logging still requires the DB).
export async function GET(req) {
  const q = new URL(req.url).searchParams.get("q") || "";
  return ok({ foods: searchFoods(q) });
}
