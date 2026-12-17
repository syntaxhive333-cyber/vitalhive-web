"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo, Icon, PHOTOS } from "../../components/brand.js";
import { api, ScoreRing, PhotoBanner, SectionTitle, ProgressBar, StatTile } from "../../components/ui.js";
import { computeHealthScore, computeMissions, computeBadges, computeStreak, normalizeProfile, scoreLabel } from "../../lib/health.js";
import { morningPlan, eveningReview, coachReply } from "../../lib/coach.js";
import { searchFoods, nutritionFor } from "../../lib/foods.js";

const todayStr = () => new Date().toISOString().slice(0, 10);
const GOALS = [
  { id: "weight-loss", icon: "scale", grad: "linear-gradient(145deg,#fb7185,#e11d48)", title: "Lose weight", ur: "وزن کم کریں" },
  { id: "muscle", icon: "dumbbell", grad: "linear-gradient(145deg,#38bdf8,#0284c7)", title: "Build muscle", ur: "عضلات بنائیں" },
  { id: "energy", icon: "sun", grad: "linear-gradient(145deg,#f59e0b,#f97316)", title: "More energy", ur: "زیادہ توانائی" },
  { id: "sleep", icon: "moon", grad: "linear-gradient(145deg,#8b7cf6,#6d28d9)", title: "Sleep better", ur: "بہتر نیند" },
  { id: "stress", icon: "leaf", grad: "linear-gradient(145deg,#14c38e,#0b6b5c)", title: "Less stress", ur: "کم دباؤ" },
  { id: "fitness", icon: "heart", grad: "linear-gradient(145deg,#a3e635,#65a30d)", title: "General fitness", ur: "عمومی فٹنس" },
];
const WORKOUTS = [
  { id: "walk", title: "Brisk Walk", minutes: 20, kcal: 90, level: "Easy", photo: PHOTOS.walk, steps: ["Warm up with an easy 3-minute stroll", "Walk briskly — you can talk, but not sing", "Cool down slowly for 2 minutes"] },
  { id: "bodyweight", title: "Bodyweight Circuit", minutes: 25, kcal: 180, level: "Medium", photo: PHOTOS.workout, steps: ["12 squats, 10 push-ups (wall if needed)", "30-second plank, 12 lunges", "Repeat 3 rounds with 1-minute rests"] },
  { id: "yoga", title: "Morning Yoga Flow", minutes: 15, kcal: 60, level: "Easy", photo: PHOTOS.yoga, steps: ["Cat-cow and gentle neck rolls", "Sun salutation x 4, slow breathing", "Child's pose and deep breaths to finish"] },
  { id: "stretch", title: "Full-Body Stretch", minutes: 12, kcal: 40, level: "Easy", photo: PHOTOS.stretch, steps: ["Hamstring and calf stretches, 30s each", "Chest opener and shoulder rolls", "Seated forward fold, breathe out slowly"] },
  { id: "run", title: "Easy Run Intervals", minutes: 22, kcal: 240, level: "Hard", photo: PHOTOS.run, steps: ["5-minute easy jog warm-up", "1 minute fast / 2 minutes easy x 5", "Walk 3 minutes to cool down"] },
  { id: "meditate", title: "Guided Breathing", minutes: 8, kcal: 10, level: "Easy", photo: PHOTOS.meditate, steps: ["Sit comfortably, shoulders relaxed", "Box breathing: in 4, hold 4, out 4, hold 4", "Let thoughts pass, return to the breath"] },
];
const T = {
  en: { today: "Today", activity: "Activity", food: "Food", profile: "Profile", coach: "AI Coach", morningPlan: "AI Morning Plan", missions: "Today's missions", streak: "day streak", log: "Log", save: "Save" },
  ur: { today: "آج", activity: "سرگرمی", food: "کھانا", profile: "پروفائل", coach: "AI کوچ", morningPlan: "صبح کا پلان", missions: "آج کے اہداف", streak: "دن کا سلسلہ", log: "درج کریں", save: "محفوظ کریں" },
};

function loadLocal(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

export default function VitalHiveApp() {
  const [phase, setPhase] = useState("splash"); // splash|auth|onboarding|main
  const [tab, setTab] = useState("today"); // today|activity|coach|food|profile|sleep|workouts
  const [user, setUser] = useState(null);
  const [localMode, setLocalMode] = useState(false);
  const [dbState, setDbState] = useState("checking"); // connected|pending|unavailable|checking
  const [days, setDays] = useState(() => []);
  const [serverSummary, setServerSummary] = useState(null);
  const [queue, setQueue] = useState([]);
  const [notice, setNotice] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showInstall, setShowInstall] = useState(false);

  const profile = useMemo(() => normalizeProfile(user?.profile || {}), [user]);
  const lang = profile.language === "ur" ? "ur" : "en";
  const t = T[lang];
  const today = useMemo(() => days.find((d) => d.date === todayStr()) || { date: todayStr(), steps: 0, waterMl: 0, sleepMinutes: 0, activeMinutes: 0, workouts: [], healthScore: 0 }, [days]);
  const score = today.healthScore ?? computeHealthScore(today, profile);
  const streak = serverSummary?.streak ?? computeStreak(days, todayStr());
  const missions = serverSummary?.missions ?? computeMissions(today, profile);
  const badges = serverSummary?.badges ?? computeBadges(days, streak);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e) => { e.preventDefault(); setInstallPrompt(e); setShowInstall(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    if (isIos && !standalone && !loadLocal("vh_install_dismissed", false)) setShowInstall(true);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const refreshActivity = useCallback(async () => {
    const res = await api("/api/activity?days=30");
    if (res.ok) {
      setDays(res.days || []);
      setServerSummary({ streak: res.streak, missions: res.missions, badges: res.badges });
      saveLocal("vh_days_cache", res.days || []);
      return true;
    }
    return false;
  }, []);

  const flushQueue = useCallback(async () => {
    const q = loadLocal("vh_queue", []);
    if (!q.length) { setQueue([]); return; }
    const remaining = [];
    for (const item of q) {
      const res = await api(item.path, { method: item.method || "POST", body: item.body }).catch(() => ({ ok: false }));
      if (!res.ok) remaining.push(item);
    }
    saveLocal("vh_queue", remaining);
    setQueue(remaining);
    if (remaining.length < q.length) { setNotice("Offline logs synced to your account."); refreshActivity(); }
  }, [refreshActivity]);

  useEffect(() => {
    const boot = async () => {
      setQueue(loadLocal("vh_queue", []));
      const health = await api("/api/health").catch(() => ({ db: "unavailable" }));
      setDbState(health.db || "unavailable");
      const me = await api("/api/auth/me").catch(() => ({ ok: false }));
      await new Promise((r) => setTimeout(r, 1300)); // splash
      if (me.ok && me.user) {
        setUser(me.user);
        setPhase("main");
        await refreshActivity();
        flushQueue();
      } else {
        const cached = loadLocal("vh_days_cache", []);
        if (cached.length) setDays(cached);
        setPhase("auth");
      }
    };
    boot();
    const onOnline = () => flushQueue();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enqueue = (item) => {
    const q = [...loadLocal("vh_queue", []), item];
    saveLocal("vh_queue", q);
    setQueue(q);
  };

  /** Optimistic activity log; queues offline / while DB pending. */
  const logActivity = async (patch) => {
    const merged = { ...today, ...patch, date: todayStr() };
    merged.healthScore = computeHealthScore(merged, profile);
    setDays((prev) => {
      const rest = prev.filter((d) => d.date !== merged.date);
      const next = [...rest, merged].sort((a, b) => a.date.localeCompare(b.date));
      saveLocal("vh_days_cache", next);
      return next;
    });
    setServerSummary(null);
    if (localMode || dbState !== "connected") {
      enqueue({ path: "/api/activity", method: "POST", body: { date: merged.date, ...patch } });
      setNotice(localMode
        ? "Saved on this device only — not synced. Create an account once the database is connected to sync."
        : "Saved on this device — will sync when the database connection is ready.");
      return;
    }
    const res = await api("/api/activity", { method: "POST", body: { date: merged.date, ...patch } }).catch(() => ({ ok: false }));
    if (res.ok) {
      setServerSummary({ streak: res.streak, missions: res.missions, badges: res.badges });
      setDays((prev) => prev.map((d) => (d.date === res.day.date ? res.day : d)));
    } else {
      enqueue({ path: "/api/activity", method: "POST", body: { date: merged.date, ...patch } });
      setNotice("You're offline — log saved on this device and will sync automatically.");
    }
  };

  const onAuthed = async (authedUser, isNew) => {
    setUser(authedUser);
    setLocalMode(false);
    setDbState("connected");
    if (isNew || !(authedUser.profile?.goals?.length)) setPhase("onboarding");
    else setPhase("main");
    await refreshActivity();
    flushQueue();
  };

  const signOut = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null); setLocalMode(false); setDays([]); setServerSummary(null); setPhase("auth"); setTab("today");
  };

  if (phase === "splash") {
    return (
      <div className="phone-wrap"><div className="phone">
        <div className="splash fade-rise">
          <Logo size={86} />
          <p className="muted" style={{ fontWeight: 700 }}>Your AI health companion</p>
          <div className="spinner" style={{ borderColor: "rgba(11,107,92,.25)", borderTopColor: "#0b6b5c" }} />
        </div>
      </div></div>
    );
  }

  return (
    <div className="phone-wrap">
      <div className="phone" dir={lang === "ur" && phase === "main" ? "rtl" : "ltr"}>
        {phase === "auth" && (
          <AuthScreen dbState={dbState} onAuthed={onAuthed}
            onLocal={() => { setLocalMode(true); setUser({ name: "Guest", email: "", platform: "ios", profile: loadLocal("vh_local_profile", {}) }); setDays(loadLocal("vh_days_cache", [])); setPhase("main"); }} />
        )}
        {phase === "onboarding" && user && (
          <Onboarding user={user} localMode={localMode}
            onDone={async (newProfile) => {
              if (localMode) { saveLocal("vh_local_profile", newProfile); setUser({ ...user, profile: newProfile }); }
              else {
                const res = await api("/api/profile", { method: "PUT", body: { profile: newProfile } });
                if (res.ok) setUser(res.user);
              }
              setPhase("main");
            }} />
        )}
        {phase === "main" && user && (
          <>
            {dbState === "pending" && (
              <div className="notice-box" style={{ marginBottom: 14 }}>
                Database connection pending — accounts &amp; sync switch on once Neon is connected.
                Logs are saved on this device and marked not-yet-synced.
              </div>
            )}
            {queue.length > 0 && (
              <div className="notice-box" style={{ marginBottom: 14 }}>
                {queue.length} log{queue.length > 1 ? "s" : ""} saved on this device, not yet synced.
                <button onClick={flushQueue} style={{ fontWeight: 800, color: "#92400e", marginLeft: 8, textDecoration: "underline" }}>Sync now</button>
              </div>
            )}
            {notice && (
              <div className="ok-box" style={{ marginBottom: 14 }} onClick={() => setNotice("")}>{notice}</div>
            )}
            {showInstall && tab === "today" && (
              <div className="glass glass-strong" style={{ padding: 16, marginBottom: 14, display: "flex", gap: 13, alignItems: "center" }}>
                <div className="icon-tile" style={{ background: "linear-gradient(145deg,#14c38e,#0b6b5c)" }}><Icon name="phone" size={22} /></div>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 14.5 }}>Install VitalHive</strong>
                  <div className="muted small" style={{ lineHeight: 1.45 }}>
                    {installPrompt ? "Add it to your home screen for the full app feel, offline too." : "In Safari tap Share, then “Add to Home Screen”."}
                  </div>
                </div>
                {installPrompt && (
                  <button className="btn btn-primary" style={{ padding: "9px 15px", fontSize: 13.5 }}
                    onClick={async () => { installPrompt.prompt(); await installPrompt.userChoice; setShowInstall(false); }}>Install</button>
                )}
                <button aria-label="Dismiss" onClick={() => { setShowInstall(false); saveLocal("vh_install_dismissed", true); }} style={{ fontWeight: 800, color: "var(--muted)" }}>✕</button>
              </div>
            )}

            {tab === "today" && (
              <TodayScreen user={user} profile={profile} today={today} score={score} streak={streak}
                missions={missions} t={t} go={setTab} logActivity={logActivity} localMode={localMode} dbState={dbState} />
            )}
            {tab === "activity" && (
              <ActivityScreen days={days} today={today} profile={profile} logActivity={logActivity} go={setTab} />
            )}
            {tab === "coach" && (
              <CoachScreen user={user} profile={profile} today={today} days={days} localMode={localMode} dbState={dbState} />
            )}
            {tab === "food" && (
              <FoodScreen today={today} profile={profile} logActivity={logActivity} localMode={localMode} dbState={dbState} enqueue={enqueue} />
            )}
            {tab === "sleep" && (
              <SleepScreen today={today} profile={profile} logActivity={logActivity} go={setTab} />
            )}
            {tab === "workouts" && (
              <WorkoutsScreen today={today} logActivity={logActivity} go={setTab} />
            )}
            {tab === "profile" && (
              <ProfileScreen user={user} profile={profile} days={days} badges={badges} streak={streak}
                localMode={localMode} queueCount={queue.length}
                onUser={setUser} onSignOut={signOut} go={setTab} />
            )}

            <nav className="tabbar" aria-label="VitalHive">
              <button className={`tab ${tab === "today" ? "on" : ""}`} onClick={() => setTab("today")}><Icon name="home" size={22} />{t.today}</button>
              <button className={`tab ${tab === "activity" ? "on" : ""}`} onClick={() => setTab("activity")}><Icon name="activity" size={22} />{t.activity}</button>
              <button className={`tab-ai ${tab === "coach" ? "amber" : ""}`} onClick={() => setTab("coach")} aria-label="AI Coach"><Icon name="sparkle" size={27} /></button>
              <button className={`tab ${tab === "food" ? "on" : ""}`} onClick={() => setTab("food")}><Icon name="food" size={22} />{t.food}</button>
              <button className={`tab ${tab === "profile" ? "on" : ""}`} onClick={() => setTab("profile")}><Icon name="user" size={22} />{t.profile}</button>
            </nav>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Auth (sign-in / create account FIRST) ---------------- */
function AuthScreen({ dbState, onAuthed, onLocal }) {
  const [mode, setMode] = useState("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setBusy(true);
    const path = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const res = await api(path, { method: "POST", body: { name, email, password, platform: "ios" } }).catch(() => ({ ok: false, error: "Network error — check your connection." }));
    setBusy(false);
    if (res.ok) onAuthed(res.user, mode === "signup");
    else if (res.error === "database_pending") setError("Database connection pending — accounts switch on once Neon is connected. You can explore and log on this device meanwhile.");
    else setError(res.error || "Something went wrong. Please try again.");
  };

  return (
    <div className="fade-rise">
      <PhotoBanner src={PHOTOS.meditate} alt="Morning meditation by the sea" height={230}
        title="Welcome to VitalHive" subtitle="Daily Health Score · AI coach · desi food tracking" />
      <div style={{ display: "flex", justifyContent: "center", margin: "-30px 0 6px", position: "relative" }}>
        <div className="glass glass-strong" style={{ padding: "10px 18px", borderRadius: 999 }}><Logo size={36} /></div>
      </div>
      <div className="glass glass-strong" style={{ padding: 22, marginTop: 12 }}>
        <div style={{ display: "flex", background: "rgba(11,107,92,.1)", borderRadius: 999, padding: 4, marginBottom: 18 }}>
          {[["signup", "Create account"], ["login", "Sign in"]].map(([m, label]) => (
            <button key={m} onClick={() => { setMode(m); setError(""); }}
              style={{ flex: 1, padding: "10px 0", borderRadius: 999, fontWeight: 800, fontSize: 14,
                background: mode === m ? "#fff" : "transparent", color: mode === m ? "var(--teal)" : "var(--muted)",
                boxShadow: mode === m ? "0 6px 16px rgba(7,60,50,.14)" : "none" }}>{label}</button>
          ))}
        </div>
        {dbState === "pending" && (
          <div className="notice-box" style={{ marginBottom: 14 }}>
            Database connection pending — account creation switches on once Neon is connected to VitalHive.
          </div>
        )}
        {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}
        <form onSubmit={submit}>
          {mode === "signup" && (
            <div className="field"><label className="label" htmlFor="vh-name">Your name</label>
              <input id="vh-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ahmed Khan" autoComplete="name" required /></div>
          )}
          <div className="field"><label className="label" htmlFor="vh-email">Email</label>
            <input id="vh-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required /></div>
          <div className="field"><label className="label" htmlFor="vh-pass">Password</label>
            <input id="vh-pass" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"} required /></div>
          <button className="btn btn-primary btn-block" disabled={busy} type="submit">
            {busy ? <span className="spinner" /> : mode === "signup" ? "Create my account" : "Sign in"}
          </button>
        </form>
        <button className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={onLocal}>
          Explore &amp; log on this device
        </button>
        <p className="muted small" style={{ textAlign: "center", marginTop: 14, lineHeight: 1.55 }}>
          Same account works on Android and iOS. Wellness only — not medical advice or diagnosis.
        </p>
      </div>
    </div>
  );
}

/* ---------------- Onboarding: Welcome & Goals ---------------- */
function Onboarding({ user, onDone }) {
  const [goals, setGoals] = useState(user.profile?.goals || []);
  const [age, setAge] = useState(user.profile?.age || "");
  const [heightCm, setHeightCm] = useState(user.profile?.heightCm || "");
  const [weightKg, setWeightKg] = useState(user.profile?.weightKg || "");
  const [stepGoal, setStepGoal] = useState(user.profile?.stepGoal || 10000);
  const toggle = (id) => setGoals((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));
  return (
    <div className="fade-rise">
      <PhotoBanner src={PHOTOS.yoga} alt="Sunrise yoga" height={200}
        title={`Assalam-o-Alaikum, ${(user.name || "friend").split(" ")[0]}`}
        subtitle="Pick your goals — your AI coach plan adapts to them." />
      <SectionTitle>Welcome &amp; goals</SectionTitle>
      <div className="goal-grid">
        {GOALS.map((g) => (
          <button key={g.id} className={`glass goal-card ${goals.includes(g.id) ? "on" : ""}`} onClick={() => toggle(g.id)} aria-pressed={goals.includes(g.id)}>
            <div className="icon-tile" style={{ background: g.grad }}><Icon name={g.icon} size={22} /></div>
            <div style={{ fontWeight: 800, marginTop: 11 }}>{g.title}</div>
            <div className="muted small">{g.ur}</div>
          </button>
        ))}
      </div>
      <div className="glass glass-strong" style={{ padding: 20, marginTop: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <div><label className="label">Age</label><input className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} placeholder="28" /></div>
          <div><label className="label">Height cm</label><input className="input" inputMode="numeric" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="172" /></div>
          <div><label className="label">Weight kg</label><input className="input" inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="74" /></div>
        </div>
        <label className="label" style={{ marginTop: 16 }}>Daily step goal · <span className="num">{Number(stepGoal).toLocaleString()}</span></label>
        <input type="range" min="4000" max="16000" step="500" value={stepGoal} onChange={(e) => setStepGoal(Number(e.target.value))} style={{ width: "100%", accentColor: "#0b6b5c" }} />
        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} disabled={!goals.length}
          onClick={() => onDone(normalizeProfile({ ...(user.profile || {}), goals, age: age || null, heightCm: heightCm || null, weightKg: weightKg || null, stepGoal }))}>
          {goals.length ? "Start my VitalHive" : "Pick at least one goal"}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Today ---------------- */
function TodayScreen({ user, profile, today, score, streak, missions, t, go, logActivity, localMode, dbState }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const localPlan = useMemo(() => (hour >= 18 ? eveningReview(user, today) : morningPlan(user, today, {})), [user, today, hour]);
  const [serverPlan, setServerPlan] = useState(null);
  useEffect(() => {
    if (localMode || dbState !== "connected") return;
    api(`/api/coach?kind=${hour >= 18 ? "evening" : "morning"}`)
      .then((res) => { if (res.ok && res.plan) setServerPlan(res); }).catch(() => {});
  }, [localMode, dbState, hour]);
  const plan = serverPlan || localPlan;
  return (
    <div className="fade-rise">
      <header className="screen-head">
        <div>
          <div className="muted small" style={{ fontWeight: 700 }}>{greeting}</div>
          <h1 style={{ fontSize: 24 }}>{(user.name || "Friend").split(" ")[0]} <span style={{ color: "var(--teal)" }}>· {t.today}</span></h1>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button className="glass" style={{ width: 44, height: 44, borderRadius: "50%", display: "grid", placeItems: "center" }} aria-label="Notifications" onClick={() => go("coach")}><Icon name="bell" size={20} /></button>
          <button className="avatar" onClick={() => go("profile")} aria-label="Profile">{(user.name || "V").trim()[0]?.toUpperCase()}</button>
        </div>
      </header>

      <section className="glass glass-strong" style={{ padding: 22, display: "flex", gap: 18, alignItems: "center" }}>
        <ScoreRing score={score} label={scoreLabel(score)} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="chip on"><Icon name="flame" size={14} /> {streak} {t.streak}</div>
          <p style={{ marginTop: 12, lineHeight: 1.55, fontSize: 14.5 }}>
            {score === 0
              ? "Log steps, water or sleep to earn today's first score points."
              : score >= 70 ? "Strong day — your habits are compounding. Keep going."
              : "Good start. Water and a short walk lift this fastest."}
          </p>
          <button className="btn btn-primary" style={{ marginTop: 14, padding: "10px 18px", fontSize: 14 }} onClick={() => go("activity")}>
            Log activity
          </button>
        </div>
      </section>

      <SectionTitle action={<button className="small" style={{ fontWeight: 800, color: "var(--teal)" }} onClick={() => go("coach")}>Ask coach</button>}>
        {hour >= 18 ? "AI Evening Review" : t.morningPlan}
      </SectionTitle>
      <section className="night" style={{ padding: 20 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}>
          <div className="icon-tile" style={{ background: "linear-gradient(145deg,#f59e0b,#f97316)", width: 38, height: 38 }}><Icon name="sparkle" size={19} /></div>
          <strong>{plan.title}</strong>
        </div>
        <ul style={{ listStyle: "none", display: "grid", gap: 10 }}>
          {plan.plan.map((line, i) => (
            <li key={i} style={{ display: "flex", gap: 10, lineHeight: 1.5, fontSize: 14.5 }}>
              <span style={{ color: "#a3e635", flex: "none", marginTop: 1 }}><Icon name="check" size={16} /></span>{line}
            </li>
          ))}
        </ul>
        <div className="small" style={{ opacity: 0.75, marginTop: 13 }}>
          {serverPlan?.source === "gemini" ? "Generated by Gemini AI from your logged data (no name/email shared)." : "AI coach suggestions generated from your logged data."}
        </div>
      </section>

      <SectionTitle>{t.today} at a glance</SectionTitle>
      <div className="stat-tiles">
        <StatTile icon="steps" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Steps" value={(today.steps || 0).toLocaleString()} sub={`goal ${profile.stepGoal.toLocaleString()}`} onClick={() => go("activity")} />
        <StatTile icon="water" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Water" value={`${((today.waterMl || 0) / 1000).toFixed(1)} L`} sub={`goal ${(profile.waterGoalMl / 1000).toFixed(1)} L`} onClick={() => go("food")} />
        <StatTile icon="moon" grad="linear-gradient(145deg,#8b7cf6,#6d28d9)" label="Sleep" value={today.sleepMinutes ? `${Math.floor(today.sleepMinutes / 60)}h ${today.sleepMinutes % 60}m` : "—"} sub={`goal ${(profile.sleepGoalMinutes / 60).toFixed(1)}h`} onClick={() => go("sleep")} />
        <StatTile icon="flame" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="Active" value={`${today.activeMinutes || 0} min`} sub="goal 30 min" onClick={() => go("workouts")} />
      </div>

      <SectionTitle>{t.missions}</SectionTitle>
      <section className="glass" style={{ padding: "8px 18px" }}>
        {missions.map((m) => (
          <div key={m.id} className="list-row">
            <span style={{ color: m.done ? "var(--emerald)" : "var(--muted)" }}><Icon name={m.done ? "check" : "target"} size={20} /></span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>{m.title}</div>
              <div style={{ marginTop: 6 }}><ProgressBar value={m.progress} /></div>
            </div>
            <span className="num small muted" style={{ fontWeight: 800 }}>{m.progress}%</span>
          </div>
        ))}
      </section>

      <div style={{ display: "grid", gap: 14, marginTop: 20 }}>
        <button onClick={() => go("workouts")} style={{ textAlign: "left", padding: 0 }}>
          <PhotoBanner src={PHOTOS.workout} alt="Home workout" height={165} title="Today's workout" subtitle="Bodyweight circuit · 25 min · no equipment" />
        </button>
        <button onClick={() => go("sleep")} style={{ textAlign: "left", padding: 0 }}>
          <PhotoBanner src={PHOTOS.sleep} alt="Restful sleep" height={165} title="Sleep & Mind" subtitle="Wind down, breathe, log last night" />
        </button>
      </div>
      <QuickWater today={today} logActivity={logActivity} />
    </div>
  );
}

function QuickWater({ today, logActivity }) {
  return (
    <section className="glass glass-strong" style={{ padding: 18, marginTop: 16, display: "flex", alignItems: "center", gap: 14 }}>
      <div className="icon-tile" style={{ background: "linear-gradient(145deg,#38bdf8,#0284c7)" }}><Icon name="water" size={22} /></div>
      <div style={{ flex: 1 }}>
        <strong>Quick water</strong>
        <div className="muted small">{((today.waterMl || 0) / 1000).toFixed(2)} L today</div>
      </div>
      <button className="btn btn-ghost" style={{ padding: "10px 16px" }} onClick={() => logActivity({ waterMl: (today.waterMl || 0) + 250 })}>+ 250 ml</button>
    </section>
  );
}

/* ---------------- Activity ---------------- */
function ActivityScreen({ days, today, profile, logActivity, go }) {
  const [steps, setSteps] = useState(today.steps || 0);
  const [distanceKm, setDistanceKm] = useState(today.distanceKm || 0);
  const [activeMinutes, setActiveMinutes] = useState(today.activeMinutes || 0);
  useEffect(() => { setSteps(today.steps || 0); setDistanceKm(today.distanceKm || 0); setActiveMinutes(today.activeMinutes || 0); }, [today.steps, today.distanceKm, today.activeMinutes]);
  const week = useMemo(() => {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const found = days.find((x) => x.date === key);
      out.push({ key, label: "SMTWTFS"[d.getDay()], steps: found?.steps || 0, score: found?.healthScore || 0, isToday: i === 0 });
    }
    return out;
  }, [days]);
  const max = Math.max(profile.stepGoal, ...week.map((d) => d.steps), 1);
  return (
    <div className="fade-rise">
      <header className="screen-head"><h1 style={{ fontSize: 26 }}>Activity</h1><span className="chip on"><Icon name="steps" size={14} /> {(today.steps || 0).toLocaleString()} today</span></header>

      <section className="glass glass-strong" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ fontSize: 17 }}>This week</h2>
          <span className="muted small" style={{ fontWeight: 700 }}>goal {profile.stepGoal.toLocaleString()} steps/day</span>
        </div>
        <div className="week-chart">
          {week.map((d, i) => (
            <div key={d.key} className="week-col">
              <span className="num small" style={{ fontWeight: 800, color: d.isToday ? "#ea580c" : "var(--muted)" }}>{d.steps ? `${Math.round(d.steps / 100) / 10}k` : "·"}</span>
              <div className={`week-bar ${d.isToday ? "today" : ""}`} style={{ height: `${Math.max(4, (d.steps / max) * 78)}%`, animationDelay: `${i * 0.06}s` }} />
              <span className="small muted" style={{ fontWeight: 800 }}>{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      <div style={{ marginTop: 16 }}>
        <PhotoBanner src={PHOTOS.walk} alt="Morning walk in nature" height={190} title="Morning route" subtitle="Route illustration — GPS tracking isn't enabled in the web app; log your distance below.">
          <svg viewBox="0 0 320 60" style={{ width: "100%", marginTop: 8 }} aria-hidden="true">
            <path d="M8 48 C 70 10, 130 58, 190 26 S 290 18, 312 30" fill="none" stroke="#a3e635" strokeWidth="3.5" strokeDasharray="7 7" strokeLinecap="round" />
            <circle cx="8" cy="48" r="6" fill="#fff" /><circle cx="312" cy="30" r="6" fill="#f59e0b" />
          </svg>
        </PhotoBanner>
      </div>

      <SectionTitle>Log today</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 20, display: "grid", gap: 16 }}>
        <StepperRow icon="steps" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Steps" value={steps} step={500} format={(v) => v.toLocaleString()} onChange={setSteps} />
        <StepperRow icon="route" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Distance" value={distanceKm} step={0.5} format={(v) => `${Number(v).toFixed(1)} km`} onChange={setDistanceKm} />
        <StepperRow icon="flame" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="Active minutes" value={activeMinutes} step={5} format={(v) => `${v} min`} onChange={setActiveMinutes} />
        <button className="btn btn-primary btn-block" onClick={() => logActivity({ steps, distanceKm, activeMinutes })}>Save activity</button>
        <p className="muted small" style={{ lineHeight: 1.5 }}>Health Connect / Apple Health sync arrives with the store apps — for now, logging takes five seconds here.</p>
      </section>

      <SectionTitle action={<button className="small" style={{ fontWeight: 800, color: "var(--teal)" }} onClick={() => go("workouts")}>All workouts</button>}>Workouts today</SectionTitle>
      <section className="glass" style={{ padding: "8px 18px" }}>
        {(today.workouts || []).length === 0 && <p className="muted" style={{ padding: "14px 0", fontSize: 14.5 }}>No workout logged yet today. A 15-minute yoga flow counts.</p>}
        {(today.workouts || []).map((w, i) => (
          <div key={i} className="list-row">
            <div className="icon-tile" style={{ background: "linear-gradient(145deg,#14c38e,#0b6b5c)", width: 40, height: 40 }}><Icon name="dumbbell" size={19} /></div>
            <div style={{ flex: 1 }}><strong>{w.type}</strong><div className="muted small">{w.minutes} min · ~{w.calories} kcal</div></div>
            <span style={{ color: "var(--emerald)" }}><Icon name="check" size={20} /></span>
          </div>
        ))}
      </section>
    </div>
  );
}

function StepperRow({ icon, grad, label, value, step, format, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
      <div className="icon-tile" style={{ background: grad, width: 42, height: 42 }}><Icon name={icon} size={20} /></div>
      <div style={{ flex: 1, fontWeight: 700 }}>{label}</div>
      <div className="stepper">
        <button aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(0, Math.round((Number(value) - step) * 10) / 10))}>−</button>
        <span className="num" style={{ minWidth: 74, textAlign: "center", fontWeight: 800 }}>{format(value)}</span>
        <button aria-label={`Increase ${label}`} onClick={() => onChange(Math.round((Number(value) + step) * 10) / 10)}>+</button>
      </div>
    </div>
  );
}

/* ---------------- AI Coach chat ---------------- */
function CoachScreen({ user, profile, today, days, localMode, dbState }) {
  const [messages, setMessages] = useState(() => {
    const plan = morningPlan(user, today, {});
    return [{ from: "coach", text: `${plan.title}! ${plan.plan[0]} Ask me anything about your steps, sleep, water, food or workouts.` }];
  });
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState(["Morning plan", "How is my sleep?", "Suggest a workout", "Biryani calories?"]);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(null);
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setMessages((m) => [...m, { from: "me", text: message }]);
    setBusy(true);
    let reply = null;
    if (!localMode && dbState === "connected") {
      const history = messages.slice(-10).map((m) => ({ role: m.from === "me" ? "user" : "coach", text: m.text }));
      const res = await api("/api/coach", { method: "POST", body: { message, history } }).catch(() => ({ ok: false }));
      if (res.ok) reply = res;
    }
    if (!reply) reply = { ...coachReply(user, message, today, days), source: "rules" };
    setSource(reply.source || "rules");
    setBusy(false);
    setMessages((m) => [...m, { from: "coach", text: reply.reply }]);
    if (reply.suggestions?.length) setSuggestions(reply.suggestions);
  };

  const voice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setMessages((m) => [...m, { from: "coach", text: "Voice input isn't supported in this browser — typing works great though." }]); return; }
    const rec = new SR();
    rec.lang = profile.language === "ur" ? "ur-PK" : "en-US";
    rec.onresult = (e) => send(e.results[0][0].transcript);
    rec.start();
  };

  return (
    <div className="fade-rise">
      <header className="screen-head">
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div className="icon-tile" style={{ background: "linear-gradient(145deg,#f59e0b,#f97316)", width: 48, height: 48, borderRadius: 17 }}><Icon name="sparkle" size={24} /></div>
          <div><h1 style={{ fontSize: 23 }}>AI Coach</h1><div className="muted small" style={{ fontWeight: 700 }}>{source === "gemini" ? "Powered by Gemini AI · from your data" : "Suggestions generated from your data"}</div></div>
        </div>
        <span className="chip on">Score {today.healthScore ?? 0}</span>
      </header>
      <div className="chat-scroll">
        {messages.map((m, i) => <div key={i} className={`bubble ${m.from}`}>{m.text}</div>)}
        {busy && <div className="bubble coach"><span className="spinner" style={{ borderColor: "rgba(11,107,92,.25)", borderTopColor: "#0b6b5c" }} /></div>}
        <div ref={endRef} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
        {suggestions.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="glass glass-strong"
        style={{ display: "flex", gap: 9, padding: 9, borderRadius: 999, alignItems: "center" }}>
        <button type="button" aria-label="Voice input" onClick={voice} style={{ width: 42, height: 42, borderRadius: "50%", display: "grid", placeItems: "center", color: "var(--teal)", flex: "none" }}><Icon name="mic" size={21} /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your coach…"
          style={{ flex: 1, border: "none", outline: "none", background: "transparent", fontSize: 15, fontFamily: "inherit", minWidth: 0 }} />
        <button type="submit" aria-label="Send" className="btn btn-primary" style={{ width: 44, height: 44, padding: 0, borderRadius: "50%", flex: "none" }}><Icon name="send" size={19} /></button>
      </form>
      <p className="muted small" style={{ textAlign: "center", marginTop: 12, lineHeight: 1.55 }}>
        Wellness guidance only — not medical advice; for symptoms, please see a doctor.
        When Gemini AI is on, only your health logs (never name/email) are sent to Google,
        and free-tier prompts may be used by Google to improve its products.
      </p>
    </div>
  );
}

/* ---------------- Food & Water ---------------- */
function FoodScreen({ today, profile, logActivity, localMode, dbState, enqueue }) {
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState(() => searchFoods("biryani"));
  const [selected, setSelected] = useState(null);
  const [grams, setGrams] = useState(300);
  const [entries, setEntries] = useState(() => loadLocal("vh_food_today", { date: todayStr(), entries: [] }).date === todayStr()
    ? loadLocal("vh_food_today", { entries: [] }).entries : []);
  const [photo, setPhoto] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [scan, setScan] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [msg, setMsg] = useState("");

  const runScan = async () => {
    if (!photoFile) return;
    if (localMode || dbState !== "connected") {
      setMsg("AI food scan needs your account + database connection. Search the dish below for an estimate meanwhile.");
      return;
    }
    setScanning(true); setScan(null);
    const imageBase64 = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.readAsDataURL(photoFile);
    });
    const res = await api("/api/food-scan", { method: "POST", body: { imageBase64, mimeType: photoFile.type } })
      .catch(() => ({ ok: false, message: "Network error — search the dish instead." }));
    setScanning(false);
    if (res.ok) setScan(res);
    else setMsg(res.message || "AI scan unavailable — search the dish below for an estimate.");
  };

  const confirmScanItem = async (item) => {
    const entry = { id: `scan-${Date.now()}`, name: item.name, grams: item.portionGrams, kcal: item.kcal, protein: item.protein, carbs: item.carbs, fat: item.fat };
    const next = [...entries, entry];
    setEntries(next);
    saveLocal("vh_food_today", { date: todayStr(), entries: next });
    if (!localMode && dbState === "connected") {
      const res = await api("/api/food-log", { method: "POST", body: { date: todayStr(), name: item.name, grams: item.portionGrams, kcal: item.kcal, protein: item.protein, carbs: item.carbs, fat: item.fat } }).catch(() => ({ ok: false }));
      setMsg(res.ok ? `${item.name} logged — ${item.kcal} kcal (AI estimate).` : "Saved on this device — will sync when you're back online.");
    } else {
      setMsg(`${item.name} saved on this device (not yet synced) — ${item.kcal} kcal (AI estimate).`);
    }
    setScan((prev) => prev ? { ...prev, items: prev.items.filter((i) => i !== item) } : prev);
  };

  useEffect(() => {
    if (localMode || dbState !== "connected") return;
    api(`/api/food-log?date=${todayStr()}`).then((res) => { if (res.ok) setEntries(res.entries); }).catch(() => {});
  }, [localMode, dbState]);

  const search = async (q) => {
    setQuery(q);
    const res = await api(`/api/foods?q=${encodeURIComponent(q)}`).catch(() => ({ ok: false }));
    setFoods(res.ok ? res.foods : searchFoods(q));
  };

  const addFood = async () => {
    if (!selected) return;
    const n = nutritionFor(selected, grams);
    const entry = { id: `local-${Date.now()}`, name: selected.name, ...n };
    const next = [...entries, entry];
    setEntries(next);
    saveLocal("vh_food_today", { date: todayStr(), entries: next });
    if (!localMode && dbState === "connected") {
      const res = await api("/api/food-log", { method: "POST", body: { date: todayStr(), foodId: selected.id, grams } }).catch(() => ({ ok: false }));
      setMsg(res.ok ? `${selected.name} logged — ${n.kcal} kcal.` : "Saved on this device — will sync when you're back online.");
      if (!res.ok) enqueue({ path: "/api/food-log", method: "POST", body: { date: todayStr(), foodId: selected.id, grams } });
    } else {
      enqueue({ path: "/api/food-log", method: "POST", body: { date: todayStr(), foodId: selected.id, grams } });
      setMsg(`${selected.name} saved on this device (not yet synced) — ${n.kcal} kcal.`);
    }
    setSelected(null);
  };

  const totalKcal = entries.reduce((s, e) => s + (e.kcal || 0), 0);
  const waterPct = Math.min(100, ((today.waterMl || 0) / profile.waterGoalMl) * 100);

  return (
    <div className="fade-rise">
      <header className="screen-head"><h1 style={{ fontSize: 26 }}>Food &amp; Water</h1><span className="chip on">{totalKcal} kcal today</span></header>

      <section className="glass glass-strong" style={{ padding: 16 }}>
        <div className="scan-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo || PHOTOS.biryani} alt="Chicken biryani" />
          <div className="scanline" />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 10 }}>
          <div>
            <strong>Chicken Biryani</strong>
            <div className="muted small">~164 kcal / 100g · 300g plate ≈ 492 kcal</div>
          </div>
          <button className="btn btn-primary" style={{ padding: "10px 16px", fontSize: 13.5 }}
            onClick={() => { setSelected(searchFoods("chicken biryani")[0]); setGrams(300); }}>Log 300g</button>
        </div>
        <label className="btn btn-ghost btn-block" style={{ marginTop: 12, cursor: "pointer" }}>
          <Icon name="camera" size={18} /> Add your meal photo
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) { setPhoto(URL.createObjectURL(f)); setPhotoFile(f); setScan(null); }
          }} />
        </label>
        {photoFile && (
          <button className="btn btn-amber btn-block" style={{ marginTop: 12 }} onClick={runScan} disabled={scanning}>
            {scanning ? <span className="spinner" /> : <><Icon name="sparkle" size={17} /> AI scan this meal</>}
          </button>
        )}
        <p className="muted small" style={{ marginTop: 10, lineHeight: 1.5 }}>
          AI scan (Gemini) estimates the dish and portion — you confirm or edit before anything is logged.
          The photo is sent to Google for recognition; free-tier prompts may be used by Google to improve its products.
          No AI key yet? Search the dish below instead.
        </p>
        {scan && (
          <div className="night fade-rise" style={{ padding: 16, marginTop: 12 }}>
            <strong>AI estimate · ~{scan.totalKcal} kcal total</strong>
            <div className="small" style={{ opacity: 0.85, margin: "5px 0 12px", lineHeight: 1.5 }}>{scan.note}</div>
            {scan.items.map((item, i) => (
              <div key={i} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 0", borderTop: i ? "1px solid rgba(255,255,255,.16)" : "none" }}>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 14.5 }}>{item.name}</strong>
                  <div className="small" style={{ opacity: 0.85 }}>~{item.portionGrams}g · {item.kcal} kcal · P {item.protein}g C {item.carbs}g F {item.fat}g · {item.confidence} confidence</div>
                </div>
                <button className="btn btn-primary" style={{ padding: "9px 15px", fontSize: 13, flex: "none" }} onClick={() => confirmScanItem(item)}>Log it</button>
              </div>
            ))}
            {scan.items.length === 0 && <div className="small">All items logged. Search below to add anything else.</div>}
          </div>
        )}
      </section>

      <SectionTitle>Search desi &amp; everyday food</SectionTitle>
      <div className="glass glass-strong" style={{ display: "flex", gap: 9, padding: 8, borderRadius: 999, alignItems: "center" }}>
        <span style={{ paddingLeft: 10, color: "var(--muted)" }}><Icon name="search" size={19} /></span>
        <input value={query} onChange={(e) => search(e.target.value)} placeholder="Biryani, roti, daal, karahi, chai…"
          style={{ flex: 1, border: "none", outline: "none", background: "transparent", fontSize: 15, fontFamily: "inherit", minWidth: 0 }} />
      </div>
      <section className="glass" style={{ padding: "6px 18px", marginTop: 12 }}>
        {foods.slice(0, 8).map((f) => (
          <button key={f.id} className="list-row" style={{ width: "100%", textAlign: "left" }} onClick={() => setSelected(f)}>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: 15 }}>{f.name}</strong>
              <div className="muted small">P {f.protein}g · C {f.carbs}g · F {f.fat}g per 100g</div>
            </div>
            <span className="chip">{f.kcalPer100g} kcal</span>
          </button>
        ))}
        {foods.length === 0 && <p className="muted" style={{ padding: "14px 0" }}>No match — try “biryani” or “daal”.</p>}
      </section>

      {selected && (
        <section className="night fade-rise" style={{ padding: 20, marginTop: 14 }}>
          <strong style={{ fontSize: 17 }}>{selected.name}</strong>
          <div style={{ opacity: 0.85, fontSize: 13.5, margin: "4px 0 14px" }}>Estimate: {nutritionFor(selected, grams).kcal} kcal · P {nutritionFor(selected, grams).protein}g · C {nutritionFor(selected, grams).carbs}g · F {nutritionFor(selected, grams).fat}g</div>
          <label className="label" style={{ color: "#fff" }}>Portion · {grams}g</label>
          <input type="range" min="50" max="800" step="10" value={grams} onChange={(e) => setGrams(Number(e.target.value))} style={{ width: "100%", accentColor: "#a3e635" }} />
          <button className="btn btn-amber btn-block" style={{ marginTop: 12 }} onClick={addFood}>Add to today</button>
        </section>
      )}
      {msg && <div className="ok-box" style={{ marginTop: 12 }}>{msg}</div>}

      {entries.length > 0 && (
        <>
          <SectionTitle>Logged today · {totalKcal} kcal</SectionTitle>
          <section className="glass" style={{ padding: "6px 18px" }}>
            {entries.map((e) => (
              <div key={e.id} className="list-row">
                <div style={{ flex: 1 }}><strong style={{ fontSize: 14.5 }}>{e.name}</strong><div className="muted small">{e.grams}g</div></div>
                <span className="num" style={{ fontWeight: 800 }}>{e.kcal} kcal</span>
              </div>
            ))}
          </section>
        </>
      )}

      <SectionTitle>Water</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 18 }}>
        <div className="water-vessel">
          <div className="water-fill" style={{ height: `${waterPct}%` }}>
            <svg className="water-wave" viewBox="0 0 600 16" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 10 Q 37 2 75 10 T 150 10 T 225 10 T 300 10 T 375 10 T 450 10 T 525 10 T 600 10 V16 H0 Z" fill="rgba(56,189,248,.75)" />
            </svg>
          </div>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <span className="num" style={{ fontSize: 38, fontWeight: 800 }}>{((today.waterMl || 0) / 1000).toFixed(1)} L</span>
            <span className="muted small" style={{ fontWeight: 700 }}>of {(profile.waterGoalMl / 1000).toFixed(1)} L goal</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          {[250, 500].map((ml) => (
            <button key={ml} className="btn btn-ghost" style={{ flex: 1 }} onClick={() => logActivity({ waterMl: (today.waterMl || 0) + ml })}>+ {ml} ml</button>
          ))}
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => logActivity({ waterMl: Math.max(0, (today.waterMl || 0) - 250) })}>− 250 ml</button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- Sleep & Mind ---------------- */
function SleepScreen({ today, profile, logActivity, go }) {
  const [hours, setHours] = useState(Math.round(((today.sleepMinutes || 420) / 60) * 2) / 2);
  const [mood, setMood] = useState(today.mood || 0);
  const [breathing, setBreathing] = useState(false);
  const moods = ["Rough", "Low", "Okay", "Good", "Great"];
  return (
    <div className="fade-rise">
      <header className="screen-head">
        <button onClick={() => go("today")} aria-label="Back" style={{ color: "var(--teal)" }}><Icon name="back" size={24} /></button>
        <h1 style={{ fontSize: 24 }}>Sleep &amp; Mind</h1><span style={{ width: 24 }} />
      </header>
      <PhotoBanner src={PHOTOS.sleep} alt="Peaceful sleep" height={200} title="Rest is training too"
        subtitle={`Goal ${(profile.sleepGoalMinutes / 60).toFixed(1)}h — consistent wake time beats weekend catch-up.`} />
      <section className="night" style={{ padding: 22, marginTop: 16, textAlign: "center" }}>
        <div className={breathing ? "breathing-orb" : ""} style={{
          width: 118, height: 118, margin: "6px auto 14px", borderRadius: "50%",
          background: "radial-gradient(circle at 35% 30%, #bae6fd, #8b7cf6 55%, #6d28d9)",
          boxShadow: "0 18px 44px rgba(139,124,246,.55), inset 0 2px 10px rgba(255,255,255,.6)",
        }} />
        <strong>{breathing ? "Breathe in… hold… out… hold…" : "4-minute breathing break"}</strong>
        <p style={{ opacity: 0.85, fontSize: 13.5, margin: "7px 0 15px", lineHeight: 1.5 }}>Box breathing: in 4s, hold 4s, out 4s, hold 4s.</p>
        <button className="btn btn-amber" onClick={() => setBreathing((b) => !b)}>{breathing ? "Stop" : "Start breathing"}</button>
      </section>
      <SectionTitle>Log last night</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 20 }}>
        <StepperRow icon="moon" grad="linear-gradient(145deg,#8b7cf6,#6d28d9)" label="Sleep" value={hours} step={0.5}
          format={(v) => `${Number(v).toFixed(1)} h`} onChange={setHours} />
        <div className="label" style={{ marginTop: 18 }}>How do you feel today?</div>
        <div style={{ display: "flex", gap: 8 }}>
          {moods.map((label, i) => (
            <button key={label} onClick={() => setMood(i + 1)} className={`chip ${mood === i + 1 ? "on" : ""}`} style={{ flex: 1, justifyContent: "center", padding: "10px 2px", fontSize: 12.5 }}>{label}</button>
          ))}
        </div>
        <button className="btn btn-primary btn-block" style={{ marginTop: 18 }}
          onClick={() => logActivity({ sleepMinutes: Math.round(hours * 60), mood: mood || undefined })}>
          Save sleep &amp; mood
        </button>
      </section>
      <SectionTitle>Wind-down checklist</SectionTitle>
      <section className="glass" style={{ padding: "6px 18px" }}>
        {["Dim lights an hour before bed", "No chai or coffee after 4pm", "Phone on Do Not Disturb", "Cool, dark, quiet room"].map((item) => (
          <div key={item} className="list-row"><span style={{ color: "var(--violet)" }}><Icon name="moon" size={18} /></span><span style={{ fontWeight: 600, fontSize: 14.5 }}>{item}</span></div>
        ))}
      </section>
    </div>
  );
}

/* ---------------- Workouts with player ---------------- */
function WorkoutsScreen({ today, logActivity, go }) {
  const [active, setActive] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSecondsLeft((s) => {
      if (s <= 1) { setRunning(false); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [running]);
  const start = (w) => { setActive(w); setSecondsLeft(w.minutes * 60); setRunning(true); setDoneMsg(""); };
  const finish = () => {
    if (!active) return;
    const elapsedMin = Math.max(1, Math.round((active.minutes * 60 - secondsLeft) / 60));
    logActivity({
      workouts: [...(today.workouts || []), { type: active.title, minutes: elapsedMin, calories: Math.round(active.kcal * elapsedMin / active.minutes) }],
      activeMinutes: Math.max(today.activeMinutes || 0, elapsedMin),
    });
    setDoneMsg(`${active.title} logged — ${elapsedMin} minutes. Well done!`);
    setActive(null); setRunning(false);
  };
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  return (
    <div className="fade-rise">
      <header className="screen-head">
        <button onClick={() => go("today")} aria-label="Back" style={{ color: "var(--teal)" }}><Icon name="back" size={24} /></button>
        <h1 style={{ fontSize: 24 }}>Workouts</h1><span style={{ width: 24 }} />
      </header>
      {doneMsg && <div className="ok-box" style={{ marginBottom: 14 }}>{doneMsg}</div>}
      {active && (
        <section className="night fade-rise" style={{ padding: 22, marginBottom: 16, textAlign: "center" }}>
          <div className="small" style={{ opacity: 0.8, fontWeight: 800, letterSpacing: ".08em" }}>NOW PLAYING</div>
          <h2 style={{ fontSize: 23, margin: "6px 0 2px" }}>{active.title}</h2>
          <div className="num" style={{ fontSize: 62, fontWeight: 800, lineHeight: 1.15 }}>{mm}:{ss}</div>
          <div style={{ textAlign: "left", display: "grid", gap: 9, margin: "12px 0 18px" }}>
            {active.steps.map((s, i) => (
              <div key={i} style={{ display: "flex", gap: 10, fontSize: 14.5, lineHeight: 1.45 }}>
                <span className="chip" style={{ padding: "2px 9px", flex: "none" }}>{i + 1}</span>{s}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-amber" style={{ flex: 1 }} onClick={() => setRunning((r) => !r)}>
              <Icon name={running ? "pause" : "play"} size={18} /> {running ? "Pause" : "Resume"}
            </button>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={finish}><Icon name="check" size={18} /> Finish &amp; log</button>
          </div>
        </section>
      )}
      <div style={{ display: "grid", gap: 14 }}>
        {WORKOUTS.map((w) => (
          <article key={w.id} className="glass glass-strong" style={{ overflow: "hidden", padding: 0 }}>
            <div className="photo-card" style={{ minHeight: 150, height: 150, borderRadius: 0, boxShadow: "none" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.photo} alt={w.title} loading="lazy" />
              <div className="shade" />
              <div className="caption" style={{ left: 16, bottom: 13 }}>
                <div className="num" style={{ fontSize: 19, fontWeight: 800 }}>{w.title}</div>
                <div className="small" style={{ opacity: 0.92 }}>{w.minutes} min · ~{w.kcal} kcal · {w.level}</div>
              </div>
            </div>
            <div style={{ padding: "13px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <span className="muted small" style={{ lineHeight: 1.45 }}>{w.steps[0]}</span>
              <button className="btn btn-primary" style={{ padding: "10px 18px", fontSize: 13.5, flex: "none" }} onClick={() => start(w)}>
                <Icon name="play" size={15} /> Start
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Progress / Profile ---------------- */
function ProfileScreen({ user, profile, days, badges, streak, localMode, queueCount, onUser, onSignOut, go }) {
  const [weight, setWeight] = useState(profile.weightKg || "");
  const [meds, setMeds] = useState(() => loadLocal("vh_meds", []));
  const [medName, setMedName] = useState("");
  const [medDose, setMedDose] = useState("");
  const [medTime, setMedTime] = useState("08:00");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (localMode) return;
    api("/api/medicines").then((res) => { if (res.ok) { setMeds(res.medicines); saveLocal("vh_meds", res.medicines); } }).catch(() => {});
  }, [localMode]);

  const weights = days.filter((d) => d.weightKg > 0).slice(-14);
  const wMin = weights.length ? Math.min(...weights.map((d) => d.weightKg)) - 1 : 0;
  const wMax = weights.length ? Math.max(...weights.map((d) => d.weightKg)) + 1 : 1;
  const points = weights.map((d, i) => `${(i / Math.max(1, weights.length - 1)) * 300},${86 - ((d.weightKg - wMin) / (wMax - wMin)) * 72}`).join(" ");

  const saveProfile = async (patch) => {
    const next = normalizeProfile({ ...profile, ...patch });
    if (localMode) { saveLocal("vh_local_profile", next); onUser({ ...user, profile: next }); return; }
    const res = await api("/api/profile", { method: "PUT", body: { profile: next } }).catch(() => ({ ok: false }));
    if (res.ok) { onUser(res.user); setMsg("Profile saved."); }
    else setMsg("Couldn't save — check your connection.");
  };

  const addMed = async () => {
    if (!medName.trim()) return;
    const med = { id: `local-${Date.now()}`, name: medName.trim(), dose: medDose.trim(), times: [medTime] };
    if (!localMode) {
      const res = await api("/api/medicines", { method: "POST", body: med }).catch(() => ({ ok: false }));
      if (res.ok) med.id = res.medicine.id;
    }
    const next = [...meds, med];
    setMeds(next); saveLocal("vh_meds", next);
    setMedName(""); setMedDose("");
    setMsg("Medicine reminder saved. Reminders show here in the app; keep taking medicine exactly as your doctor prescribed.");
  };
  const removeMed = async (med) => {
    const next = meds.filter((m) => m.id !== med.id);
    setMeds(next); saveLocal("vh_meds", next);
    if (!localMode && !String(med.id).startsWith("local-")) {
      await api(`/api/medicines?id=${encodeURIComponent(med.id)}`, { method: "DELETE" }).catch(() => {});
    }
  };

  return (
    <div className="fade-rise">
      <header className="screen-head"><h1 style={{ fontSize: 26 }}>Progress</h1><span className="chip on"><Icon name="flame" size={14} /> {streak} day streak</span></header>
      <section className="glass glass-strong" style={{ padding: 20, display: "flex", gap: 15, alignItems: "center" }}>
        <div className="avatar" style={{ width: 58, height: 58, fontSize: 24 }}>{(user.name || "V").trim()[0]?.toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 18 }}>{user.name}</strong>
          <div className="muted small">{localMode ? "On this device only — not synced" : user.email}</div>
          <div style={{ display: "flex", gap: 7, marginTop: 8, flexWrap: "wrap" }}>
            {(profile.goals || []).map((g) => <span key={g} className="chip on">{GOALS.find((x) => x.id === g)?.title || g}</span>)}
          </div>
        </div>
      </section>
      {msg && <div className="ok-box" style={{ marginTop: 12 }}>{msg}</div>}

      <SectionTitle>Weight trend</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 20 }}>
        {weights.length >= 2 ? (
          <>
            <svg viewBox="0 0 300 96" style={{ width: "100%" }} aria-label="Weight graph">
              <polyline points={points} fill="none" stroke="#0b6b5c" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              {weights.map((d, i) => {
                const [x, y] = points.split(" ")[i].split(",");
                return <circle key={d.date} cx={x} cy={y} r="4.5" fill="#f59e0b" stroke="#fff" strokeWidth="2" />;
              })}
            </svg>
            <div className="muted small" style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{weights[0].weightKg} kg · {weights[0].date}</span>
              <strong style={{ color: "var(--ink)" }}>{weights[weights.length - 1].weightKg} kg today</strong>
            </div>
          </>
        ) : (
          <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>Log your weight on a few days and your trend graph appears here. One honest number beats a perfect guess.</p>
        )}
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <input className="input" inputMode="decimal" placeholder="Weight kg, e.g. 74.5" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <button className="btn btn-primary" style={{ flex: "none" }} onClick={() => weight && saveProfile({ weightKg: Number(weight) })}>Save</button>
        </div>
      </section>

      <SectionTitle>Badges</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {badges.map((b) => (
          <div key={b.id} className="glass" style={{ padding: 16, opacity: b.earned ? 1 : 0.55 }}>
            <div className="icon-tile" style={{ background: b.earned ? "linear-gradient(145deg,#f59e0b,#f97316)" : "linear-gradient(145deg,#94a3b8,#64748b)", width: 42, height: 42 }}>
              <Icon name="trophy" size={20} />
            </div>
            <div style={{ fontWeight: 800, marginTop: 10, fontSize: 14.5 }}>{b.title}</div>
            <div className="muted small">{b.earned ? "Earned" : b.detail}</div>
          </div>
        ))}
      </div>

      <SectionTitle>Medicine reminders</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 18 }}>
        {meds.length === 0 && <p className="muted small" style={{ lineHeight: 1.55, marginBottom: 12 }}>No reminders yet. Add a medicine and time — always follow your doctor&apos;s prescription.</p>}
        {meds.map((m) => (
          <div key={m.id} className="list-row">
            <div className="icon-tile" style={{ background: "linear-gradient(145deg,#fb7185,#e11d48)", width: 40, height: 40 }}><Icon name="pill" size={19} /></div>
            <div style={{ flex: 1 }}><strong style={{ fontSize: 14.5 }}>{m.name}</strong><div className="muted small">{m.dose} · {(m.times || []).join(", ")}</div></div>
            <button aria-label={`Remove ${m.name}`} onClick={() => removeMed(m)} style={{ color: "var(--coral)" }}><Icon name="trash" size={19} /></button>
          </div>
        ))}
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10, marginTop: 12 }}>
          <input className="input" placeholder="Medicine name" value={medName} onChange={(e) => setMedName(e.target.value)} />
          <input className="input" placeholder="Dose, e.g. 1 tablet" value={medDose} onChange={(e) => setMedDose(e.target.value)} />
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <input className="input" type="time" value={medTime} onChange={(e) => setMedTime(e.target.value)} />
          <button className="btn btn-primary" style={{ flex: "none" }} onClick={addMed}><Icon name="plus" size={16} /> Add</button>
        </div>
      </section>

      <SectionTitle>Settings</SectionTitle>
      <section className="glass glass-strong" style={{ padding: 18, display: "grid", gap: 15 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <strong style={{ fontSize: 14.5 }}>Language / زبان</strong>
          <div style={{ display: "flex", background: "rgba(11,107,92,.1)", borderRadius: 999, padding: 3 }}>
            {[["en", "English"], ["ur", "اردو"]].map(([code, label]) => (
              <button key={code} onClick={() => saveProfile({ language: code })}
                style={{ padding: "8px 16px", borderRadius: 999, fontWeight: 800, fontSize: 13.5,
                  background: profile.language === code ? "#fff" : "transparent",
                  color: profile.language === code ? "var(--teal)" : "var(--muted)" }}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="label">Daily step goal · {profile.stepGoal.toLocaleString()}</label>
          <input type="range" min="4000" max="16000" step="500" value={profile.stepGoal}
            onChange={(e) => saveProfile({ stepGoal: Number(e.target.value) })} style={{ width: "100%", accentColor: "#0b6b5c" }} />
        </div>
        <button className="btn btn-ghost btn-block" onClick={() => go("sleep")}><Icon name="moon" size={17} /> Sleep &amp; Mind</button>
        <button className="btn btn-ghost btn-block" onClick={() => go("workouts")}><Icon name="dumbbell" size={17} /> Workouts</button>
        <div className="muted small" style={{ lineHeight: 1.6 }}>
          Sync status: {localMode ? "on-device only" : queueCount > 0 ? `${queueCount} log(s) waiting to sync` : "all synced"}.
          Install: Safari → Share → Add to Home Screen. Works offline; logs queue and sync later.
        </div>
        <button className="btn btn-block" style={{ background: "rgba(251,113,133,.16)", color: "#9f1239" }} onClick={onSignOut}>
          <Icon name="logout" size={17} /> Sign out
        </button>
      </section>
      <p className="muted small" style={{ textAlign: "center", marginTop: 18, lineHeight: 1.6 }}>
        VitalHive is a wellness companion, not a medical device. It does not diagnose or treat
        any condition — please consult a qualified doctor for health concerns.
      </p>
    </div>
  );
}
