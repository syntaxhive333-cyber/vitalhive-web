import Link from "next/link";
import { Logo, Icon, PHOTOS } from "../components/brand.js";

const FEATURES = [
  { icon: "activity", grad: "linear-gradient(145deg,#14c38e,#0b6b5c)", title: "Daily Health Score", text: "One honest score from your steps, sleep, water, activity and mood — computed from what you actually log." },
  { icon: "sparkle", grad: "linear-gradient(145deg,#f59e0b,#f97316)", title: "AI Coach, morning & evening", text: "A morning plan and evening review generated from your own data, plus chat answers about sleep, food and workouts." },
  { icon: "food", grad: "linear-gradient(145deg,#fb7185,#e11d48)", title: "Desi food, understood", text: "Biryani, karahi, daal, roti, chai — calorie and macro estimates for 40+ desi and everyday foods." },
  { icon: "moon", grad: "linear-gradient(145deg,#8b7cf6,#6d28d9)", title: "Sleep & mind", text: "Sleep tracking, mood check-ins and a breathing orb to wind down properly." },
  { icon: "dumbbell", grad: "linear-gradient(145deg,#38bdf8,#0284c7)", title: "Home workouts", text: "Guided sessions with a player timer — no equipment, no gym required." },
  { icon: "trophy", grad: "linear-gradient(145deg,#a3e635,#65a30d)", title: "Streaks, missions, badges", text: "Daily missions and streaks that keep the habit alive, day after day." },
];

export default function Landing() {
  return (
    <main className="landing">
      <nav className="landing-nav glass fade-rise">
        <Logo size={40} />
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/admin" className="btn btn-ghost" style={{ padding: "10px 18px" }}>
            <Icon name="shield" size={17} /> Admin
          </Link>
          <Link href="/app" className="btn btn-primary" style={{ padding: "10px 20px" }}>
            Open the app
          </Link>
        </div>
      </nav>

      <section className="hero-grid">
        <div className="glass glass-strong fade-rise" style={{ padding: "clamp(26px,4vw,44px)" }}>
          <span className="chip on"><Icon name="sparkle" size={14} /> AI health companion by Syntax Hive</span>
          <h1 style={{ fontSize: "clamp(34px,5.4vw,56px)", lineHeight: 1.05, margin: "18px 0 14px" }}>
            Your health,<br />one honest score<br />every day.
          </h1>
          <p className="muted" style={{ fontSize: 17, lineHeight: 1.6, maxWidth: 480 }}>
            VitalHive turns your steps, sleep, water, food and workouts into a Daily Health Score
            and a personal AI coach plan — built for desi food, real routines, English and Urdu.
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 26, flexWrap: "wrap" }}>
            <Link href="/app" className="btn btn-primary"><Icon name="phone" size={18} /> iPhone / iOS app</Link>
            <Link href="/admin" className="btn btn-ghost"><Icon name="chart" size={18} /> Admin dashboard</Link>
          </div>
          <div className="notice-box" style={{ marginTop: 24 }}>
            <strong>How VitalHive is organised:</strong> users use the Android app and the iOS app
            (this site&apos;s <strong>/app</strong>, installable to your home screen). The web itself is
            <strong> admin-only</strong> — <strong>/admin</strong> shows all accounts, Android vs iOS
            split and activity for the VitalHive team. There is no public user dashboard on web.
          </div>
          <p className="muted small" style={{ marginTop: 16, lineHeight: 1.55 }}>
            Wellness only: VitalHive helps with everyday healthy habits. It does not diagnose,
            treat or replace medical advice — please see a qualified doctor for health concerns.
          </p>
        </div>

        <div className="photo-card fade-rise" style={{ animationDelay: ".08s" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={PHOTOS.run} alt="Runner at sunrise" />
          <div className="shade" />
          <div className="caption">
            <div className="num" style={{ fontSize: 15, fontWeight: 700, opacity: 0.9 }}>TODAY</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
              <span className="num" style={{ fontSize: 64, fontWeight: 800 }}>82</span>
              <span style={{ fontWeight: 700 }}>Health Score<br /><span style={{ opacity: 0.85, fontWeight: 600 }}>Great — keep the streak alive</span></span>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <span className="chip">8,420 steps</span>
              <span className="chip">7h 20m sleep</span>
              <span className="chip">1.8 L water</span>
            </div>
            <p className="small" style={{ opacity: 0.75, marginTop: 10 }}>Illustrative preview — your score is computed from your own logged data.</p>
          </div>
        </div>
      </section>

      <section className="feature-grid">
        {FEATURES.map((f, i) => (
          <article key={f.title} className="glass fade-rise" style={{ padding: 22, animationDelay: `${i * 0.05}s` }}>
            <div className="icon-tile" style={{ background: f.grad }}><Icon name={f.icon} size={23} /></div>
            <h3 style={{ margin: "15px 0 7px", fontSize: 17.5 }}>{f.title}</h3>
            <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>{f.text}</p>
          </article>
        ))}
      </section>

      <section className="night fade-rise" style={{ marginTop: 26, padding: "clamp(26px,4vw,40px)", display: "flex", justifyContent: "space-between", gap: 22, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <h2 style={{ fontSize: 27, marginBottom: 8 }}>Start your first Health Score today</h2>
          <p style={{ opacity: 0.85, lineHeight: 1.55, maxWidth: 520 }}>
            Create your account in the app, pick your goals, and log your first day.
            On iPhone: open /app in Safari → Share → Add to Home Screen.
          </p>
        </div>
        <Link href="/app" className="btn btn-amber">Open VitalHive app <Icon name="chevron" size={17} /></Link>
      </section>

      <footer className="muted small" style={{ textAlign: "center", marginTop: 34, lineHeight: 1.7 }}>
        VitalHive by <a href="https://www.syntaxhive.site/">Syntax Hive</a> · Wellness guidance only, not medical advice ·
        Photos via Unsplash
      </footer>
    </main>
  );
}
