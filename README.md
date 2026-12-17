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
(cached once per user per day in `ai_cache`), and AI Food Scan + Meal Journal (`POST /api/food-scan`, desi-aware: the user
captures/uploads a food photo, optionally describes it, and gets calories,
full macros, a meal health score, digestion estimate, burn equivalents and
swaps — saved with the photo to their private Meal Journal, see below). Model IDs verified against official Gemini docs 2026-12-17:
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
- `POST /api/activity {date,steps,distanceKm,calories,activeMinutes,waterMl,sleepMinutes,mood,weightKg,workouts:[{type,minutes,calories}],avgSpeedKmh?,maxSpeedKmh?,trackingSource?}` (partial merge, upsert) → `{ok,day,streak,missions,badges}` — `day.healthScore` computed server-side; `day` also returns `avgSpeedKmh,maxSpeedKmh,trackingSource` (see Automatic tracking below)
- `POST /api/events {type,metadata}` → `{ok}`
- `GET /api/coach?kind=morning|evening` → `{ok,title,plan,suggestions,source}` (cached daily) · `POST /api/coach {message,history?}` → `{ok,reply,suggestions,source:"gemini"|"rules"}`
- `GET /api/foods?q=biryani` → `{ok,foods:[{id,name,kcalPer100g,protein,carbs,fat}]}` (46 desi + everyday items; works even while DB pending)
- `POST /api/food-log {date,foodId|name,grams}` → `{ok,entry,totalKcal}` · `GET /api/food-log?date=`
- `GET|POST /api/medicines {name,dose,times:[]}` · `DELETE /api/medicines?id=`
- `POST /api/food-scan` (auth; JSON `{imageBase64,thumbBase64?,mimeType,description?,save?,portionMultiplier?,date?}` or multipart `image` file + same fields; ≤4 MB JPEG/PNG/WebP for analysis) → full meal analysis:
  `{ok,mealName,aiDescription,userDescription,items:[{name,portionGrams,kcal,protein,carbs,fat,fiber,sugar,sodiumMg,waterMl,confidence}],totals:{kcal,protein,carbs,fat,fiber,sugar,sodiumMg,waterMl},totalKcal,healthScore,healthVerdict,digestion:{estimatedTime,estimatedHours,heaviness:"light"|"moderate"|"heavy",notes,tips[]},burnEquivalents:{walkingMinutes,runningMinutes,cyclingMinutes},dailyContext:{percentOfDailyGoal,dailyGoalKcal},positives[],watchOuts[],healthierSwap,nextMealSuggestion,portionMultiplier,estimate:true,source:"gemini"|"rules",savedMealId,note}`
  (backward compatible: `items[].{name,portionGrams,kcal,protein,carbs,fat,confidence}`, `totalKcal`, `note` unchanged).
  `description` (optional, e.g. "chicken biryani 300g with raita") is passed to Gemini as a hint and improves detection; without it the dish is auto-detected. `dailyGoalKcal` is `profile.calorieGoal` when set, else 2000. Health score, digestion and burn equivalents are computed deterministically from the macros in `lib/ai.js` (shared pure functions), so Gemini and fallback agree. When Gemini is unconfigured, over the per-user daily limit (10/day, `aiLimitReached:true`), or errors/quota, the **same shape** returns from the rule-based fallback (`source:"rules"`, description matched against the 46-food database; a vague/no description yields an honest low-confidence typical-plate estimate). With `save:true` the photo + analysis are stored in the Meal Journal and `savedMealId` is set; a save failure (journal full / photo >~1 MB decoded) still returns the analysis with `savedMealId:null` + `saveError:{error,message}`. Clients should compress before sending (iOS PWA: max 1024px JPEG + 320px thumb via canvas; Android: do the same).
- `GET /api/meals?date=&limit=&offset=` (auth, own meals only, newest first; `date` filters by save day) → `{ok,total,todayCount,todayKcal,meals:[{id,thumbDataUrl,mealName,description,kcal,healthScore,createdAt}]}`
- `GET /api/meals/[id]` → `{ok,meal:{id,imageDataUrl,thumbDataUrl,mealName,description,kcal,healthScore,portionMultiplier,ai,createdAt}}` (`ai` = the full analysis above)
- `PATCH /api/meals/[id] {description?,portionMultiplier?}` → `{ok,meal}` — `portionMultiplier` is absolute vs the original scan (0.5/1/1.5/2); the stored analysis rescales and derived fields recompute.
- `DELETE /api/meals/[id]` → `{ok,deleted:true,id}`. Ownership on every verb: another user's meal is `404`, same as missing.
- `GET /api/health` → `{ok,db:"connected"|"pending",ai:"gemini"|"rules-fallback",version}`
- Admin overview also returns `auto_tracked_today, avg_speed_today, max_speed_today, tracking_sources_today:[{source,users}]`; admin user list `latest` and user-detail `days[]` include `distanceKm,avgSpeedKmh,maxSpeedKmh,trackingSource`
- Admin: `GET /api/admin/setup` → `{setupRequired,configured,email}`,
  `POST /api/admin/setup {email,password,confirmPassword}` (once only, then `409`),
  `POST /api/admin/login {email,password}`, `GET /api/admin/overview`
  (includes `total_meals,meals_today,meal_users,avg_meal_kcal`),
  `GET /api/admin/users?search=&platform=` and `GET /api/admin/users/[id]`
  (both include per-user `mealsCount` + `avgMealKcal` — counts only,
  admin never receives meal photos)

### Automatic activity tracking (steps / distance / speed)

`daily_activity` carries `avg_speed_kmh`, `max_speed_kmh` (default 0) and
`tracking_source` (`health_connect|pedometer|gps|motion|manual`, null =
legacy/unknown) — added idempotently in `lib/db.js` + `schema.sql`.
Clients always send **day totals, never deltas**, with `trackingSource`:

- **Auto source** (`health_connect` Android background, `pedometer`, `gps`,
  `motion` iOS foreground): `steps/distanceKm/calories/activeMinutes`
  merge with `max(existing, incoming)` — devices never double-count and a
  lower total from a closed app never regresses the day. `trackingSource`
  becomes the latest auto source.
- **`manual`**: provided totals set exactly (correction may lower them);
  an existing auto source label is kept.
- **No source** (legacy / water-only patches): exact-set as before.
- **Speeds**: `avgSpeedKmh` takes the latest value > 0; `maxSpeedKmh`
  keeps `max(existing, incoming max, incoming avg)`. Invalid source or a
  speed outside 0–60 km/h is a `400`. Merge/validation live in
  `lib/tracking.js` (pure, unit-tested) and are shared by API + clients.
  Health Score logic is unchanged.

iOS PWA (`/app`): "Start automatic tracking" requests
`DeviceMotionEvent.requestPermission()` from the tap (iOS Safari
requirement), counts steps from acceleration magnitude (peak detection,
gravity-baseline removal, 300 ms refractory, shake rejection — pure
`createStepDetector` in `lib/tracking.js`), derives distance from stride
(0.415 × height, else 0.75 m) and current speed from cadence, and uses
`geolocation.watchPosition` for GPS distance/speed when granted (labelled
`gps`, else `motion`). Totals auto-save every 30 s or 50 steps (and on
stop/background), persist in `localStorage` so reopening continues today,
and merge with server totals via `max()`. **Honest limit:** Safari
suspends motion/GPS in the background, so iOS tracking is foreground-only
and the UI says so — background counting needs the native iOS app
(HealthKit), coming later. Nothing is faked.

### Meal Journal storage & calorie counting (no double counting)

`meal_photos` (auto-created idempotently + `schema.sql`): `id, user_id,
image_data` (base64, server cap ~1 MB decoded), `thumb_data` (≤256 KB),
`mime, description, ai` JSONB (full analysis), `total_kcal, health_score,
food_log_id, portion_multiplier, created_at`; index `(user_id, created_at
DESC)`; cap **300 meals/user** (`409 meal_journal_full` with a clear
message). Saving a meal inserts **one** linked `food_log` row
(`meal_photos.food_log_id`) for the meal totals on that date, so the day's
food total includes the meal exactly once — the journal is never summed
separately. `DELETE` removes the linked row (calories leave that day);
portion `PATCH` updates it in place. Manual `/api/food-log` entries are
unaffected, and clients must **not** also log scan items via
`/api/food-log` when `save:true` was used.

Passwords are scrypt-hashed; session tokens are stored SHA-256-hashed at rest.
Every user tracks platform, created and last-active; login/activity update
last-active and log events (visible in admin user detail).

## Develop

```bash
npm install
npm test        # node test runner: auth, health score, validation, admin guard, foods, coach, AI meal analysis + Meal Journal
npm run build
npm start
```

Local dev without a database runs in honest database-pending mode. To test
with a real DB, set `DATABASE_URL` in `.env.local` (gitignored) yourself.
