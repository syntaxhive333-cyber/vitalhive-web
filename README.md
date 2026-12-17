# VitalHive Web + API + Admin

VitalHive by **Syntax Hive** — AI health companion. Architecture (user-directed,
ConvertHive pattern):

| Surface | Where | Who |
| --- | --- | --- |
| Android app | Expo app (separate repo) | Users |
| iOS app | **`/app`** here — installable PWA (Safari → Share → Add to Home Screen), offline shell + queued sync | Users |
| Web | **`/`** landing + **`/admin`** dashboard | **Admin only** — there is no user web dashboard |
| API | **`/api/*`** here — shared by Android + iOS | Apps |
| Database | Neon Postgres via Vercel env | — |

## Design

Approved glossy Apple-style frosted glass: ink `#0a2e28`, Deep Teal `#0b6b5c`,
Emerald `#10b981`, Lime `#a3e635`, Amber `#f59e0b→#f97316`, coral/sky/violet
accents, white frosted cards (58%/78%, blur 20px saturate 1.65), Night Glass
dark cards, mint gradient-mesh background, Sora headings + Plus Jakarta Sans UI,
cards 26px / tiles 19px, hexagon-hive + ECG-pulse logo, floating tab bar with
raised centre AI button (amber when Coach is active), animated Health Score
ring, biryani scanline, water wave, breathing orb. Screens: Welcome & Goals,
Today, Activity, AI Coach, Food & Water, Sleep & Mind, Workouts (player),
Progress/Profile (weight graph, badges, medicine reminders, English/Urdu).
Photography: Unsplash (URLs verified HTTP 200 at build time).

Honesty rules baked in: Health Score is computed server-side from logged data
(empty day = 0); no fake GPS/HealthKit/Health Connect; no demo users anywhere.
Wellness only — not medical advice/diagnosis.

## AI (Google Gemini free tier)

Real AI in v1, server-side only (`lib/ai.js`): AI Coach chat with logged
context + conversation history (English/Urdu), Morning Plan / Evening Review
(cached once per user per day in `ai_cache`), and food-photo recognition
(`POST /api/food-scan`, desi-aware, structured JSON estimate the user confirms
before logging). Model IDs verified against official Gemini docs 2026-12-17:
default `gemini-3.1-flash-lite` (stable, multimodal, free tier) for both chat
and vision; override with `GEMINI_MODEL_CHAT` / `GEMINI_MODEL_VISION`.
Safety system prompt: wellness only, no diagnosis/treatment, red flags →
professional help, no extreme diets. Model JSON is validated/clamped.
Per-user daily limits (coach 30, plans 6, food scans 10), 20–30s timeouts, and
graceful fallback to the rule-based coach (`lib/coach.js`) when the key is
absent, quota is hit, or Gemini errors — API responses label
`source:"gemini"|"rules"` and the UI shows it. Usage is logged to
`activity_events` (`ai_usage`: feature, model, success/fallback, tokens) and
reported in the admin dashboard. **Privacy:** only necessary health context is
sent — never name or email. Per Google's terms, free-tier prompts may be used
to improve Google's products; the app discloses this. No billing/paid tier.

**One user step to switch AI on:** create a free key at
https://aistudio.google.com/apikey signed in as syntaxhive333@gmail.com, then
add `GEMINI_API_KEY` in Vercel → vitalhive-web → Settings → Environment
Variables (Production) and redeploy. Never paste the key in chat. Until then
`/api/health` reports `ai:"rules-fallback"` and everything still works.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string. Provisioned automatically by the Neon–Vercel integration; `POSTGRES_URL` is also accepted. **Never** put it in chat/code/git. |
| `ADMIN_EMAIL` | Admin dashboard login email. Prefilled and locked on the first-time setup screen. |
| `ADMIN_PASSWORD_HASH` | **Optional, legacy fallback only.** Normally not needed: the admin password is created once on the `/admin` setup screen and stored as a scrypt hash in Neon (`admin_users`). If set (`ADMIN_PW='strong-password' npm run hash-admin`), it is used only when no DB credential exists, and setup is disabled. |
| `SESSION_SECRET` | Long random string signing the admin session cookie. Required for admin setup/login. |
| `GEMINI_API_KEY` | Google Gemini free-tier key (AI Studio). Server-side only; without it AI falls back to rules. |
| `GEMINI_MODEL_CHAT` | Optional. Default `gemini-3.1-flash-lite`. |
| `GEMINI_MODEL_VISION` | Optional. Default `gemini-3.1-flash-lite`. |

Without `DATABASE_URL`, auth/activity/admin return
`503 {ok:false,error:"database_pending",…}`, `/api/health` reports
`db:"pending"`, and the UI shows that state honestly while still rendering the
design with on-device logging queued for sync.

**First-time admin setup:** with `DATABASE_URL`, `ADMIN_EMAIL` and
`SESSION_SECRET` set (no password hash needed), open `/admin` — it shows a
one-time "Create admin password" screen (email locked to `ADMIN_EMAIL`,
password + confirm, 10+ characters). The scrypt hash is stored in Neon
(`admin_users`, singleton row), you are signed straight in, and the setup
endpoint permanently refuses afterwards (`409`). Do this promptly after
deploying, before sharing the dashboard link. Login then checks the DB hash
first and falls back to `ADMIN_PASSWORD_HASH` if present. Login/setup
attempts are rate-limited per IP.

## Connect Neon (one-time)

1. Vercel dashboard → team `syntaxhive333-2211` → project `vitalhive-web`
   (must be linked to the GitHub repo `syntaxhive333-cyber/vitalhive-web`).
2. Storage / Marketplace → **Neon** → Install → create/select a free Neon
   project → connect it to `vitalhive-web`. This injects `DATABASE_URL`
   (and friends) into the project env automatically.
3. Add `ADMIN_EMAIL` and `SESSION_SECRET` env vars (no password hash needed).
4. Redeploy. Tables auto-create idempotently on first API call
   (`schema.sql` mirrors them). Verify `GET /api/health` → `db:"connected"`.
5. Open `/admin` and create the admin password on the one-time setup screen.

## API contract (Android + iOS)

JSON envelope `{ok:true,…}` / `{ok:false,error:"…"}`. Auth: httpOnly cookie
`vh_token` **and** `Authorization: Bearer <token>` (Android uses Bearer).

- `POST /api/auth/signup {name,email,password,platform:"android"|"ios"}` → `{ok,token,user}`
- `POST /api/auth/login {email,password,platform}` → `{ok,token,user}` · `POST /api/auth/logout` · `GET /api/auth/me`
- `user = {id,name,email,platform,createdAt,lastActiveAt,profile:{goals,age,heightCm,weightKg,stepGoal,waterGoalMl,sleepGoalMinutes,language}}`
- `PUT /api/profile {profile fields}` → `{ok,user}`
- `GET /api/activity?days=7` → `{ok,days,streak,missions,badges}`
- `POST /api/activity {date,steps,distanceKm,calories,activeMinutes,waterMl,sleepMinutes,mood,weightKg,workouts:[{type,minutes,calories}]}` (partial merge, upsert) → `{ok,day,streak,missions,badges}` — `day.healthScore` computed server-side
- `POST /api/events {type,metadata}` → `{ok}`
- `GET /api/coach?kind=morning|evening` → `{ok,title,plan,suggestions,source}` (cached daily) · `POST /api/coach {message,history?}` → `{ok,reply,suggestions,source:"gemini"|"rules"}`
- `GET /api/foods?q=biryani` → `{ok,foods:[{id,name,kcalPer100g,protein,carbs,fat}]}` (46 desi + everyday items; works even while DB pending)
- `POST /api/food-log {date,foodId|name,grams}` → `{ok,entry,totalKcal}` · `GET /api/food-log?date=`
- `GET|POST /api/medicines {name,dose,times:[]}` · `DELETE /api/medicines?id=`
- `POST /api/food-scan` (auth; JSON `{imageBase64,mimeType}` or multipart `image`, ≤4 MB JPEG/PNG/WebP) → `{ok,items:[{name,portionGrams,kcal,protein,carbs,fat,confidence}],totalKcal,note,source:"gemini",estimate:true}` — user confirms, then logs via `/api/food-log`
- `GET /api/health` → `{ok,db:"connected"|"pending",ai:"gemini"|"rules-fallback",version}`
- Admin: `GET /api/admin/setup` → `{setupRequired,configured,email}`,
  `POST /api/admin/setup {email,password,confirmPassword}` (once only, then `409`),
  `POST /api/admin/login {email,password}`, `GET /api/admin/overview`,
  `GET /api/admin/users?search=&platform=`, `GET /api/admin/users/[id]`

Passwords are scrypt-hashed; session tokens are stored SHA-256-hashed at rest.
Every user tracks platform, created and last-active; login/activity update
last-active and log events (visible in admin user detail).

## Develop

```bash
npm install
npm test        # node test runner: auth, health score, validation, admin guard, foods, coach
npm run build
npm start
```

Local dev without a database runs in honest database-pending mode. To test
with a real DB, set `DATABASE_URL` in `.env.local` (gitignored) yourself.
