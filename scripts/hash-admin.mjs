// Generate ADMIN_PASSWORD_HASH for Vercel env without putting the password in code.
// Usage: ADMIN_PW='your-strong-password' npm run hash-admin
// Then set ADMIN_EMAIL + ADMIN_PASSWORD_HASH (+ SESSION_SECRET) in Vercel →
// Project → Settings → Environment Variables, and redeploy.
import { hashPassword } from "../lib/auth.js";

const pw = process.env.ADMIN_PW;
if (!pw || pw.length < 10) {
  console.error("Set ADMIN_PW to a strong password (10+ chars): ADMIN_PW='...' npm run hash-admin");
  process.exit(1);
}
console.log(hashPassword(pw));
