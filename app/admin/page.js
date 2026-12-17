"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Logo, Icon } from "../../components/brand.js";
import { api, ProgressBar } from "../../components/ui.js";

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const fmtAgo = (iso) => {
  if (!iso) return "—";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
};

export const SOURCE_LABELS = {
  health_connect: "Health Connect", pedometer: "Pedometer", gps: "GPS",
  motion: "Motion sensor", manual: "Manual",
};
const sourceLabel = (src) => SOURCE_LABELS[src] || "—";
const speedLabel = (d) => (d && (d.avgSpeedKmh > 0 || d.maxSpeedKmh > 0)
  ? `avg ${Number(d.avgSpeedKmh || 0).toFixed(1)} · max ${Number(d.maxSpeedKmh || 0).toFixed(1)} km/h`
  : "no speed yet");

export default function AdminPage() {
  const [state, setState] = useState("loading"); // loading|setup|login|db-pending|ready
  const [adminEmail, setAdminEmail] = useState("");
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [view, setView] = useState("overview"); // overview|users
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("");
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async (q = search, p = platform) => {
    const res = await api(`/api/admin/users?search=${encodeURIComponent(q)}&platform=${encodeURIComponent(p)}`);
    if (res.ok) setUsers(res.users);
    return res;
  }, [search, platform]);

  const load = useCallback(async () => {
    // First-time setup check: no DB credential and no legacy env hash yet.
    const setup = await api("/api/admin/setup");
    if (setup.error === "database_pending" || setup.error === "database_unavailable") {
      setState("db-pending");
      return;
    }
    if (setup.ok && setup.email) setAdminEmail(setup.email);
    if (setup.ok && setup.setupRequired) {
      setState("setup");
      return;
    }
    const res = await api("/api/admin/overview");
    if (res.ok) {
      setOverview(res.overview);
      setState("ready");
      loadUsers("", "");
    } else if (res.error === "database_pending") setState("db-pending");
    else setState("login");
  }, [loadUsers]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") {
    return <div className="center-shell"><div className="splash"><Logo size={72} /><div className="spinner" style={{ borderColor: "rgba(11,107,92,.25)", borderTopColor: "#0b6b5c" }} /></div></div>;
  }
  if (state === "db-pending") {
    return (
      <div className="center-shell">
        <div className="glass glass-strong fade-rise" style={{ padding: 34, maxWidth: 520, width: "100%" }}>
          <Logo size={46} />
          <h1 style={{ fontSize: 25, margin: "20px 0 10px" }}>Admin dashboard</h1>
          <div className="notice-box">
            Database connection pending — connect Neon to the vitalhive-web Vercel project so DATABASE_URL is provisioned, then redeploy. No user data exists until then; nothing here is faked.
          </div>
          <p className="muted" style={{ marginTop: 16, lineHeight: 1.6, fontSize: 14.5 }}>
            This web dashboard is admin-only. Users use the Android app and the iOS app at <Link href="/app">/app</Link>.
          </p>
          <button className="btn btn-primary" style={{ marginTop: 18 }} onClick={() => { setState("loading"); load(); }}>Check again</button>
        </div>
      </div>
    );
  }
  if (state === "setup") {
    return <AdminSetup email={adminEmail} onDone={load} />;
  }
  if (state === "login") {
    return <AdminLogin onDone={load} error={error} setError={setError} initialEmail={adminEmail} />;
  }

  const o = overview || {};
  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <div style={{ padding: "2px 6px 20px" }}><Logo size={40} light /></div>
        <div className="small" style={{ opacity: 0.7, fontWeight: 800, letterSpacing: ".08em", padding: "0 14px 8px" }}>ADMIN</div>
        <button className={`side-link ${view === "overview" ? "on" : ""}`} onClick={() => { setView("overview"); setSelected(null); }}>
          <Icon name="chart" size={19} /> Overview
        </button>
        <button className={`side-link ${view === "users" ? "on" : ""}`} onClick={() => { setView("users"); setSelected(null); }}>
          <Icon name="users" size={19} /> All users
          <span className="chip" style={{ marginLeft: "auto", padding: "2px 10px", fontSize: 12 }}>{o.total_users ?? 0}</span>
        </button>
        <div style={{ marginTop: "auto", display: "grid", gap: 8 }}>
          <Link href="/app" className="side-link"><Icon name="phone" size={19} /> Open iOS app</Link>
          <Link href="/" className="side-link"><Icon name="home" size={19} /> Landing page</Link>
          <div className="small" style={{ opacity: 0.65, padding: "10px 14px", lineHeight: 1.55 }}>
            Web is admin-only. Real accounts only — no demo users.
          </div>
        </div>
      </aside>

      <main className="admin-main">
        {selected ? (
          <UserDetail id={selected} onBack={() => setSelected(null)} />
        ) : view === "overview" ? (
          <Overview o={o} onSelectUser={(id) => setSelected(id)} goUsers={() => setView("users")} />
        ) : (
          <>
            <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
              <div>
                <h1 style={{ fontSize: 30 }}>All users</h1>
                <p className="muted" style={{ marginTop: 4 }}>{users.length} account{users.length === 1 ? "" : "s"} shown · Android + iOS</p>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div className="glass glass-strong" style={{ display: "flex", gap: 8, padding: 7, borderRadius: 999, alignItems: "center" }}>
                  <span style={{ paddingLeft: 8, color: "var(--muted)" }}><Icon name="search" size={17} /></span>
                  <input value={search} placeholder="Search name or email"
                    onChange={(e) => { setSearch(e.target.value); loadUsers(e.target.value, platform); }}
                    style={{ border: "none", outline: "none", background: "transparent", fontFamily: "inherit", fontSize: 14.5, width: 190 }} />
                </div>
                {[["", "All"], ["android", "Android"], ["ios", "iOS"]].map(([p, label]) => (
                  <button key={p} className={`chip ${platform === p ? "on" : ""}`}
                    onClick={() => { setPlatform(p); loadUsers(search, p); }}>{label}</button>
                ))}
              </div>
            </header>
            <UsersTable users={users} onSelect={setSelected} />
          </>
        )}
      </main>
    </div>
  );
}

function AdminSetup({ email: lockedEmail, onDone }) {
  const [email, setEmail] = useState(lockedEmail || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 10) { setError("Admin password must be at least 10 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setBusy(true); setError("");
    const res = await api("/api/admin/setup", {
      method: "POST",
      body: { email: lockedEmail || email, password, confirmPassword },
    }).catch(() => ({ ok: false, error: "Network error." }));
    setBusy(false);
    if (res.ok) onDone();
    else if (res.status === 409) onDone(); // already created — go to login/dashboard
    else setError(res.message || res.error || "Setup failed.");
  };
  return (
    <div className="center-shell">
      <form onSubmit={submit} className="glass glass-strong fade-rise" style={{ padding: 34, maxWidth: 440, width: "100%" }}>
        <Logo size={46} />
        <h1 style={{ fontSize: 26, margin: "20px 0 6px" }}>Create admin password</h1>
        <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.55, marginBottom: 20 }}>
          One-time setup for the VitalHive admin dashboard. Choose a strong password
          you will remember — it is stored only as a secure hash, and this setup
          screen disappears permanently once created.
        </p>
        {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}
        <div className="field"><label className="label" htmlFor="setup-email">Admin email</label>
          <input id="setup-email" className="input" type="email" value={lockedEmail || email}
            onChange={(e) => setEmail(e.target.value)} autoComplete="username"
            readOnly={Boolean(lockedEmail)} required /></div>
        <div className="field"><label className="label" htmlFor="setup-pass">Create password</label>
          <input id="setup-pass" className="input" type="password" value={password}
            onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"
            minLength={10} required placeholder="At least 10 characters" /></div>
        <div className="field"><label className="label" htmlFor="setup-pass2">Confirm password</label>
          <input id="setup-pass2" className="input" type="password" value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password"
            minLength={10} required /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? <span className="spinner" /> : "Create admin password"}</button>
        <p className="muted small" style={{ textAlign: "center", marginTop: 15 }}>
          Do this now, before sharing the dashboard link — setup can only be done once.
        </p>
      </form>
    </div>
  );
}

function AdminLogin({ onDone, error, setError, initialEmail }) {
  const [email, setEmail] = useState(initialEmail || "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError("");
    const res = await api("/api/admin/login", { method: "POST", body: { email, password } }).catch(() => ({ ok: false, error: "Network error." }));
    setBusy(false);
    if (res.ok || res.setupRequired) onDone();
    else setError(res.message || res.error || "Sign-in failed.");
  };
  return (
    <div className="center-shell">
      <form onSubmit={submit} className="glass glass-strong fade-rise" style={{ padding: 34, maxWidth: 440, width: "100%" }}>
        <Logo size={46} />
        <h1 style={{ fontSize: 26, margin: "20px 0 6px" }}>Admin sign-in</h1>
        <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.55, marginBottom: 20 }}>
          VitalHive team only. This dashboard shows every Android and iOS account and their activity.
        </p>
        {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}
        <div className="field"><label className="label" htmlFor="adm-email">Admin email</label>
          <input id="adm-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></div>
        <div className="field"><label className="label" htmlFor="adm-pass">Password</label>
          <input id="adm-pass" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? <span className="spinner" /> : "Sign in to admin"}</button>
        <p className="muted small" style={{ textAlign: "center", marginTop: 15 }}>
          Not an admin? The app lives at <Link href="/app">/app</Link>.
        </p>
      </form>
    </div>
  );
}

function StatCard({ icon, grad, label, value, sub }) {
  return (
    <div className="glass glass-strong stat-card fade-rise">
      <div className="icon-tile" style={{ background: grad }}><Icon name={icon} size={22} /></div>
      <div className="num" style={{ fontSize: 34, fontWeight: 800, marginTop: 14 }}>{value}</div>
      <div style={{ fontWeight: 700, fontSize: 14 }}>{label}</div>
      {sub && <div className="muted small" style={{ marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

function Overview({ o, onSelectUser, goUsers }) {
  const total = o.total_users || 0;
  const androidPct = total ? Math.round(((o.android_users || 0) / total) * 100) : 0;
  const maxSignup = Math.max(1, ...(o.signups14d || []).map((d) => d.signups));
  const maxActive = Math.max(1, ...(o.activity14d || []).map((d) => d.active_users));
  return (
    <>
      <header style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 32 }}>VitalHive overview</h1>
        <p className="muted" style={{ marginTop: 5 }}>All accounts across Android and iOS, live from the database.</p>
      </header>
      <div className="stat-grid">
        <StatCard icon="users" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Total accounts" value={total} sub={`${o.new_today || 0} new today · ${o.new_this_week || 0} this week`} />
        <StatCard icon="phone" grad="linear-gradient(145deg,#a3e635,#65a30d)" label="Android users" value={o.android_users || 0} sub={`${androidPct}% of accounts`} />
        <StatCard icon="phone" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="iOS users" value={o.ios_users || 0} sub={`${total ? 100 - androidPct : 0}% of accounts`} />
        <StatCard icon="activity" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="Active (7 days)" value={o.active_7d || 0} sub={`${o.active_24h || 0} in last 24h · ${o.active_30d || 0} in 30d`} />
        <StatCard icon="heart" grad="linear-gradient(145deg,#fb7185,#e11d48)" label="Avg Health Score (7d)" value={o.avg_score_7d || 0} sub={`${o.logged_today || 0} users logged today`} />
        <StatCard icon="steps" grad="linear-gradient(145deg,#8b7cf6,#6d28d9)" label="Steps logged today" value={(o.steps_today || 0).toLocaleString()} sub="across all users" />
        <StatCard icon="route" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Auto-tracked today" value={o.auto_tracked_today || 0}
          sub={(o.tracking_sources_today || []).length
            ? o.tracking_sources_today.map((x) => `${sourceLabel(x.source)} ${x.users}`).join(" · ")
            : "no automatic tracking yet today"} />
        <StatCard icon="activity" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Speed today" value={o.avg_speed_today ? `${Number(o.avg_speed_today).toFixed(1)} km/h` : "—"}
          sub={o.max_speed_today ? `avg across auto-tracked users · fastest ${Number(o.max_speed_today).toFixed(1)} km/h` : "no speed recorded yet today"} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginTop: 16 }}>
        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 18, marginBottom: 16 }}>Android vs iOS</h2>
          <div className="donut-wrap">
            <Donut android={o.android_users || 0} ios={o.ios_users || 0} />
            <div style={{ display: "grid", gap: 12, flex: 1 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 14 }}><span>Android</span><span className="num">{o.android_users || 0}</span></div>
                <div style={{ marginTop: 6 }}><ProgressBar value={androidPct} color="linear-gradient(90deg,#a3e635,#65a30d)" /></div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 14 }}><span>iOS</span><span className="num">{o.ios_users || 0}</span></div>
                <div style={{ marginTop: 6 }}><ProgressBar value={total ? 100 - androidPct : 0} color="linear-gradient(90deg,#38bdf8,#0284c7)" /></div>
              </div>
              {total === 0 && <p className="muted small">No accounts yet — the split appears with the first sign-up.</p>}
            </div>
          </div>
        </section>

        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 18, marginBottom: 6 }}>New sign-ups · 14 days</h2>
          <div className="week-chart" style={{ height: 118 }}>
            {(o.signups14d || []).map((d, i) => (
              <div key={d.date} className="week-col" title={`${d.date}: ${d.signups} (Android ${d.android}, iOS ${d.ios})`}>
                <span className="num small" style={{ fontWeight: 800, color: "var(--muted)" }}>{d.signups || ""}</span>
                <div className="week-bar" style={{ height: `${Math.max(4, (d.signups / maxSignup) * 76)}%`, animationDelay: `${i * 0.04}s` }} />
                <span className="small muted">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 18, marginBottom: 6 }}>Active users · 14 days</h2>
          <div className="week-chart" style={{ height: 118 }}>
            {(o.activity14d || []).map((d, i) => (
              <div key={d.date} className="week-col" title={`${d.date}: ${d.active_users} active, avg score ${d.avg_score}`}>
                <span className="num small" style={{ fontWeight: 800, color: "var(--muted)" }}>{d.active_users || ""}</span>
                <div className="week-bar" style={{ height: `${Math.max(4, (d.active_users / maxActive) * 76)}%`, background: "linear-gradient(180deg,#fbbf24,#f97316)", animationDelay: `${i * 0.04}s` }} />
                <span className="small muted">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="glass glass-strong" style={{ padding: 22, marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>AI usage (Gemini free tier)</h2>
          <span className="chip on">{o.ai_source === "gemini" ? "Gemini connected" : "Rules fallback — GEMINI_API_KEY not set"}</span>
        </div>
        <div className="stat-grid" style={{ marginTop: 16 }}>
          <StatCard icon="sparkle" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="AI calls today" value={o.ai_today || 0} sub={`${o.ai_7d || 0} in last 7 days`} />
          <StatCard icon="check" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Gemini success (7d)" value={o.ai_success_7d || 0} sub={`${o.ai_fallback_7d || 0} fell back to rules`} />
          <StatCard icon="food" grad="linear-gradient(145deg,#fb7185,#e11d48)" label="Food scans (7d)" value={o.ai_food_scan_7d || 0} sub={`Coach ${o.ai_coach_7d || 0} · Plans ${o.ai_plan_7d || 0}`} />
          <StatCard icon="chart" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Tokens (7d)" value={(o.ai_tokens_7d || 0).toLocaleString()} sub="free tier, no billing" />
          <StatCard icon="camera" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Meal Journal" value={o.total_meals || 0} sub={`${o.meals_today || 0} today · avg ${o.avg_meal_kcal || 0} kcal · counts only, no photos`} />
        </div>
      </section>

      <section className="glass glass-strong" style={{ padding: 22, marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h2 style={{ fontSize: 18 }}>Newest accounts</h2>
          <button className="small" style={{ fontWeight: 800, color: "var(--teal)" }} onClick={goUsers}>View all users</button>
        </div>
        {(o.recentUsers || []).length === 0 && <p className="muted" style={{ padding: "12px 0" }}>No accounts yet. Share the app — first sign-ups will appear here live.</p>}
        {(o.recentUsers || []).map((u) => (
          <button key={u.id} className="list-row" style={{ width: "100%", textAlign: "left" }} onClick={() => onSelectUser(u.id)}>
            <div className="avatar" style={{ width: 40, height: 40, fontSize: 16 }}>{(u.name || "V")[0]?.toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ fontSize: 14.5 }}>{u.name}</strong>
              <div className="muted small">{u.email} · joined {fmtDate(u.createdAt)}</div>
            </div>
            <span className={`platform-pill ${u.platform}`}>{u.platform === "android" ? "Android" : "iOS"}</span>
          </button>
        ))}
      </section>
    </>
  );
}

function Donut({ android, ios }) {
  const total = android + ios;
  const r = 52, c = 2 * Math.PI * r;
  const androidLen = total ? (android / total) * c : 0;
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`${android} Android, ${ios} iOS`} style={{ flex: "none" }}>
      <circle cx="66" cy="66" r={r} fill="none" stroke="rgba(11,107,92,.12)" strokeWidth="17" />
      {total > 0 && (
        <>
          <circle cx="66" cy="66" r={r} fill="none" stroke="#38bdf8" strokeWidth="17"
            strokeDasharray={`${c - androidLen} ${androidLen}`} strokeDashoffset={-androidLen}
            transform="rotate(-90 66 66)" />
          <circle cx="66" cy="66" r={r} fill="none" stroke="#84cc16" strokeWidth="17"
            strokeDasharray={`${androidLen} ${c - androidLen}`} transform="rotate(-90 66 66)" />
        </>
      )}
      <text x="66" y="63" textAnchor="middle" fontFamily="Sora,sans-serif" fontWeight="800" fontSize="27" fill="#0a2e28">{total}</text>
      <text x="66" y="82" textAnchor="middle" fontSize="11" fontWeight="700" fill="#5b7a72">accounts</text>
    </svg>
  );
}

function UsersTable({ users, onSelect }) {
  if (!users.length) {
    return <section className="glass glass-strong" style={{ padding: 28 }}><p className="muted">No users match. Accounts appear here as soon as people sign up in the Android or iOS app.</p></section>;
  }
  return (
    <section className="glass glass-strong" style={{ padding: "8px 10px", overflowX: "auto" }}>
      <table className="users">
        <thead><tr>
          <th>User</th><th>Platform</th><th>Joined</th><th>Last active</th>
          <th>Health Score</th><th>Steps</th><th>Tracking</th><th>Water</th><th>Sleep</th><th>Workouts</th><th>Meals</th><th>Avg meal kcal</th>
        </tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="clickable" onClick={() => onSelect(u.id)}>
              <td>
                <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
                  <div className="avatar" style={{ width: 38, height: 38, fontSize: 15 }}>{(u.name || "V")[0]?.toUpperCase()}</div>
                  <div><strong>{u.name}</strong><div className="muted small">{u.email}</div></div>
                </div>
              </td>
              <td><span className={`platform-pill ${u.platform}`}>{u.platform === "android" ? "Android" : "iOS"}</span></td>
              <td>{fmtDate(u.createdAt)}</td>
              <td>{fmtAgo(u.lastActiveAt)}</td>
              <td className="num" style={{ fontWeight: 800 }}>{u.latest ? u.latest.healthScore : "—"}</td>
              <td>{u.latest ? u.latest.steps.toLocaleString() : "—"}</td>
              <td>{u.latest?.trackingSource ? (
                <><span className="chip on" style={{ padding: "3px 10px", fontSize: 12 }}>{sourceLabel(u.latest.trackingSource)}</span>
                <div className="muted small" style={{ marginTop: 4 }}>{speedLabel(u.latest)}</div></>
              ) : "—"}</td>
              <td>{u.latest ? `${(u.latest.waterMl / 1000).toFixed(1)} L` : "—"}</td>
              <td>{u.latest?.sleepMinutes ? `${Math.floor(u.latest.sleepMinutes / 60)}h ${u.latest.sleepMinutes % 60}m` : "—"}</td>
              <td>{u.latest ? u.latest.workouts : "—"}</td>
              <td>{u.mealsCount ?? 0}</td>
              <td>{u.avgMealKcal != null ? u.avgMealKcal : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function UserDetail({ id, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/api/admin/users/${id}`).then((res) => {
      if (res.ok) setData(res);
      else setError(res.error || "Could not load user.");
    }).catch(() => setError("Network error."));
  }, [id]);
  const days = useMemo(() => data?.days || [], [data]);
  if (error) return <div className="error-box">{error}</div>;
  if (!data) return <div className="spinner" style={{ borderColor: "rgba(11,107,92,.25)", borderTopColor: "#0b6b5c" }} />;
  const u = data.user;
  const maxSteps = Math.max(10000, ...days.map((d) => d.steps || 0));
  return (
    <div className="fade-rise">
      <button onClick={onBack} style={{ display: "flex", gap: 7, alignItems: "center", fontWeight: 800, color: "var(--teal)", marginBottom: 16 }}>
        <Icon name="back" size={19} /> All users
      </button>
      <section className="glass glass-strong" style={{ padding: 24, display: "flex", gap: 17, alignItems: "center", flexWrap: "wrap" }}>
        <div className="avatar" style={{ width: 64, height: 64, fontSize: 27 }}>{(u.name || "V")[0]?.toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ fontSize: 27 }}>{u.name}</h1>
          <div className="muted" style={{ marginTop: 3 }}>{u.email}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <span className={`platform-pill ${u.platform}`}>{u.platform === "android" ? "Android" : "iOS"}</span>
            <span className="chip">Joined {fmtDate(u.createdAt)}</span>
            <span className="chip">Last active {fmtAgo(u.lastActiveAt)}</span>
            <span className="chip on"><Icon name="flame" size={13} /> {data.streak} day streak</span>
            {days.length > 0 && days[days.length - 1].trackingSource && (
              <span className="chip on"><Icon name="route" size={13} /> {sourceLabel(days[days.length - 1].trackingSource)} · {speedLabel(days[days.length - 1])}</span>
            )}
            {(u.profile?.goals || []).map((g) => <span key={g} className="chip">{g.replace(/-/g, " ")}</span>)}
          </div>
        </div>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginTop: 16 }}>
        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 17.5, marginBottom: 6 }}>Steps · last {days.length || 0} logged days</h2>
          {days.length === 0 ? <p className="muted" style={{ paddingTop: 10 }}>No activity logged yet.</p> : (
            <div className="week-chart" style={{ height: 140 }}>
              {days.slice(-14).map((d, i) => (
                <div key={d.date} className="week-col" title={`${d.date}: ${d.steps} steps, score ${d.healthScore}${d.trackingSource ? `, ${sourceLabel(d.trackingSource)}, ${speedLabel(d)}` : ""}`}>
                  <span className="num small" style={{ fontWeight: 800, color: "var(--muted)" }}>{d.healthScore}</span>
                  <div className="week-bar" style={{ height: `${Math.max(4, ((d.steps || 0) / maxSteps) * 80)}%`, animationDelay: `${i * 0.04}s` }} />
                  <span className="small muted">{d.date.slice(8)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="muted small">Bar = steps · number = Health Score</p>
        </section>

        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 17.5, marginBottom: 10 }}>Recent days</h2>
          {days.slice(-7).reverse().map((d) => (
            <div key={d.date} className="list-row">
              <div style={{ flex: 1 }}>
                <strong style={{ fontSize: 14 }}>{fmtDate(d.date)}</strong>
                <div className="muted small">{d.steps.toLocaleString()} steps · {Number(d.distanceKm || 0).toFixed(2)} km · {(d.waterMl / 1000).toFixed(1)} L · {d.sleepMinutes ? `${Math.floor(d.sleepMinutes / 60)}h ${d.sleepMinutes % 60}m sleep` : "no sleep"} · {(d.workouts || []).length} workout(s)</div>
                <div className="muted small">{d.trackingSource ? `${sourceLabel(d.trackingSource)} · ${speedLabel(d)}` : "tracking source not recorded"}</div>
              </div>
              <span className="num" style={{ fontWeight: 800, fontSize: 18 }}>{d.healthScore}</span>
            </div>
          ))}
          {days.length === 0 && <p className="muted">Nothing logged yet.</p>}
        </section>

        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 17.5, marginBottom: 10 }}>Food &amp; medicines</h2>
          {data.recentFood.length === 0 && data.medicines.length === 0 && <p className="muted">No food or medicine entries yet.</p>}
          {data.recentFood.slice(0, 6).map((f, i) => (
            <div key={i} className="list-row"><div style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>{f.name}</strong><div className="muted small">{fmtDate(f.date)} · {f.grams}g</div></div><span className="num" style={{ fontWeight: 800 }}>{f.kcal} kcal</span></div>
          ))}
          {data.medicines.map((m, i) => (
            <div key={`med-${i}`} className="list-row">
              <span style={{ color: "var(--coral)" }}><Icon name="pill" size={18} /></span>
              <div style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>{m.name}</strong><div className="muted small">{m.dose} · {(m.times || []).join(", ")}</div></div>
            </div>
          ))}
        </section>

        <section className="glass glass-strong" style={{ padding: 22 }}>
          <h2 style={{ fontSize: 17.5, marginBottom: 10 }}>Badges &amp; recent events</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {data.badges.filter((b) => b.earned).map((b) => <span key={b.id} className="chip on"><Icon name="trophy" size={13} /> {b.title}</span>)}
            {data.badges.every((b) => !b.earned) && <span className="muted small">No badges earned yet.</span>}
          </div>
          {data.events.slice(0, 8).map((e, i) => (
            <div key={i} className="list-row">
              <div style={{ flex: 1, fontWeight: 600, fontSize: 14 }}>{e.type.replace(/_/g, " ")}</div>
              <span className="muted small">{fmtAgo(e.createdAt)}</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
