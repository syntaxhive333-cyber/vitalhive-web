// Neon Postgres access. Connection string comes ONLY from Vercel env
// (DATABASE_URL, or POSTGRES_URL which the Neon–Vercel integration also sets).
// When unset, every API returns an honest 503 database_pending — no fake data.
import { neon } from "@neondatabase/serverless";

export function databaseUrl(env = process.env) {
  return env.DATABASE_URL || env.POSTGRES_URL || "";
}

export function dbConfigured(env = process.env) {
  return Boolean(databaseUrl(env));
}

let _sql = null;
let _schemaReady = null;

export function getSql() {
  if (!dbConfigured()) return null;
  if (!_sql) _sql = neon(databaseUrl());
  return _sql;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     name TEXT NOT NULL,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     platform TEXT NOT NULL DEFAULT 'ios' CHECK (platform IN ('android','ios')),
     profile JSONB NOT NULL DEFAULT '{}'::jsonb,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     last_active_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     platform TEXT,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days')
   )`,
  `CREATE TABLE IF NOT EXISTS daily_activity (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     date DATE NOT NULL,
     steps INT NOT NULL DEFAULT 0,
     distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
     calories INT NOT NULL DEFAULT 0,
     active_minutes INT NOT NULL DEFAULT 0,
     water_ml INT NOT NULL DEFAULT 0,
     sleep_minutes INT NOT NULL DEFAULT 0,
     mood INT,
     weight_kg DOUBLE PRECISION,
     workouts JSONB NOT NULL DEFAULT '[]'::jsonb,
     health_score INT NOT NULL DEFAULT 0,
     avg_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
     max_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
     tracking_source TEXT CHECK (tracking_source IN ('health_connect','pedometer','gps','motion','manual')),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (user_id, date)
   )`,
  `CREATE TABLE IF NOT EXISTS activity_events (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
     type TEXT NOT NULL,
     metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS food_log (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     date DATE NOT NULL,
     food_id TEXT,
     name TEXT NOT NULL,
     grams DOUBLE PRECISION NOT NULL DEFAULT 100,
     kcal INT NOT NULL DEFAULT 0,
     protein DOUBLE PRECISION NOT NULL DEFAULT 0,
     carbs DOUBLE PRECISION NOT NULL DEFAULT 0,
     fat DOUBLE PRECISION NOT NULL DEFAULT 0,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS meal_photos (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     image_data TEXT NOT NULL,
     thumb_data TEXT,
     mime TEXT NOT NULL DEFAULT 'image/jpeg',
     description TEXT,
     ai JSONB NOT NULL DEFAULT '{}'::jsonb,
     total_kcal INT NOT NULL DEFAULT 0,
     health_score INT,
     food_log_id TEXT REFERENCES food_log(id) ON DELETE SET NULL,
     portion_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS medicines (
     id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     dose TEXT NOT NULL DEFAULT '',
     times JSONB NOT NULL DEFAULT '[]'::jsonb,
     active BOOLEAN NOT NULL DEFAULT true,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  // Singleton admin credential (id pinned to 1): created once via the
  // /admin first-time setup flow; only the scrypt hash is stored.
  `CREATE TABLE IF NOT EXISTS admin_users (
     id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS ai_cache (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     date DATE NOT NULL,
     payload JSONB NOT NULL,
     source TEXT NOT NULL DEFAULT 'gemini',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (user_id, kind, date)
   )`,
  // Automatic-tracking columns on pre-existing databases (idempotent).
  `ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS avg_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS max_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE daily_activity ADD COLUMN IF NOT EXISTS tracking_source TEXT`,
  `DO $$ BEGIN
     ALTER TABLE daily_activity ADD CONSTRAINT daily_activity_tracking_source_check
       CHECK (tracking_source IN ('health_connect','pedometer','gps','motion','manual'));
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `CREATE INDEX IF NOT EXISTS idx_activity_user_date ON daily_activity(user_id, date DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_events_user_created ON activity_events(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_food_user_date ON food_log(user_id, date DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_meals_user_created ON meal_photos(user_id, created_at DESC)`,
];

/** Idempotent auto-create on first connect. Returns sql or null when pending. */
export async function ensureDb() {
  const sql = getSql();
  if (!sql) return null;
  if (!_schemaReady) {
    _schemaReady = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) await sql.query(stmt);
      return true;
    })().catch((err) => {
      _schemaReady = null; // allow retry on next request
      throw err;
    });
  }
  await _schemaReady;
  return sql;
}
