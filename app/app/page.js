"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo, Icon, PHOTOS } from "../../components/brand.js";
import { api, ScoreRing, PhotoBanner, SectionTitle, ProgressBar, StatTile } from "../../components/ui.js";
import { computeHealthScore, computeMissions, computeBadges, computeStreak, normalizeProfile, scoreLabel } from "../../lib/health.js";
import { morningPlan, eveningReview, coachReply } from "../../lib/coach.js";
import { searchFoods, nutritionFor } from "../../lib/foods.js";
import { scaleMealAnalysis } from "../../lib/ai.js";
import {
  createStepDetector, distanceKmForSteps, cadenceSpeedKmh, cadenceFromStepTimes,
  caloriesForSteps, gpsSegment, isAutoSource,
} from "../../lib/tracking.js";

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
  en: {
    today: "Today", activity: "Activity", food: "Food", profile: "Profile", coach: "AI Coach",
    morningPlan: "AI Morning Plan", missions: "Today's missions", streak: "day streak", log: "Log", save: "Save",
    autoTracking: "Automatic tracking", startTracking: "Start automatic tracking", stopTracking: "Stop tracking",
    trackingOn: "Tracking on — steps, distance and speed save automatically",
    permissionNeeded: "Permission needed — tap Start and allow motion access",
    motionUnavailable: "Motion sensor unavailable on this device/browser",
    motionNoData: "Waiting for motion sensor data — keep the phone with you while walking",
    motionDenied: "Motion permission denied — allow Motion & Orientation access for this site in Safari settings, then tap Start again",
    pausedBackground: "Paused in the background — tracking resumes while VitalHive is open",
    lastSynced: "Last synced", notSyncedYet: "Not synced yet — saved on this device",
    speed: "Speed", avgSpeed: "Avg speed", maxSpeed: "Max speed", distance: "Distance",
    calories: "Calories", active: "Active", steps: "Steps",
    gpsOn: "GPS on", motionOnly: "Motion sensor (GPS off or denied)",
    honestNote: "Keep VitalHive open while walking — iOS pauses tracking when the app is in the background. Background counting needs the native iOS app (HealthKit), coming later.",
    correctManually: "Correct manually",
    manualNote: "Only if the automatic count looks wrong. The next automatic sync may restore a higher auto-tracked total.",
  },
  ur: {
    today: "آج", activity: "سرگرمی", food: "کھانا", profile: "پروفائل", coach: "AI کوچ",
    morningPlan: "صبح کا پلان", missions: "آج کے اہداف", streak: "دن کا سلسلہ", log: "درج کریں", save: "محفوظ کریں",
    autoTracking: "خودکار ٹریکنگ", startTracking: "خودکار ٹریکنگ شروع کریں", stopTracking: "ٹریکنگ بند کریں",
    trackingOn: "ٹریکنگ جاری ہے — قدم، فاصلہ اور رفتار خود محفوظ ہوتے ہیں",
    permissionNeeded: "اجازت درکار ہے — Start دبائیں اور موشن کی اجازت دیں",
    motionUnavailable: "اس ڈیوائس/براؤزر میں موشن سینسر دستیاب نہیں",
    motionNoData: "موشن سینسر کے ڈیٹا کا انتظار ہے — چلتے وقت فون ساتھ رکھیں",
    motionDenied: "موشن کی اجازت مسترد ہوئی — Safari سیٹنگز میں اس سائٹ کے لیے Motion & Orientation کی اجازت دیں، پھر دوبارہ Start دبائیں",
    pausedBackground: "پس منظر میں رکی ہوئی — VitalHive کھلا رکھنے پر ٹریکنگ جاری ہوتی ہے",
    lastSynced: "آخری مطابقت", notSyncedYet: "ابھی مطابقت نہیں ہوئی — اس ڈیوائس پر محفوظ ہے",
    speed: "رفتار", avgSpeed: "اوسط رفتار", maxSpeed: "زیادہ سے زیادہ رفتار", distance: "فاصلہ",
    calories: "کیلوریز", active: "فعال وقت", steps: "قدم",
    gpsOn: "GPS جاری ہے", motionOnly: "موشن سینسر (GPS بند یا مسترد)",
    honestNote: "چلتے وقت VitalHive کھلا رکھیں — ایپ پس منظر میں جانے پر iOS ٹریکنگ روک دیتا ہے۔ پس منظر میں گنتی کے لیے native iOS ایپ (HealthKit) درکار ہے، جو بعد میں آئے گی۔",
    correctManually: "دستی طور پر درست کریں",
    manualNote: "صرف اس صورت میں جب خودکار گنتی غلط لگے۔ اگلی خودکار مطابقت زیادہ خودکار مجموعہ بحال کر سکتی ہے۔",
  },
};
const SOURCE_LABELS = {
  health_connect: "Health Connect", pedometer: "Pedometer", gps: "GPS",
  motion: "Motion sensor", manual: "Manual",
};

function loadLocal(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

/* ---------------- Automatic tracking (iOS PWA, foreground only) ----------------
 * Honest platform limit: Safari suspends DeviceMotion + Geolocation when
 * the PWA is backgrounded / screen locked, so this counts only while
 * VitalHive is open. It never invents background steps; the UI says so.
 * Session (base totals + counters) persists in localStorage so reopening
 * continues today's count; totals merge with the server via max() both
 * here (base = max(server, persisted)) and in POST /api/activity. */
const TRACKING_KEY = "vh_tracking_session_v1";
const freshSession = (userId) => ({
  date: todayStr(), userId: userId || null,
  baseSteps: 0, baseDistanceKm: 0, baseCalories: 0, baseActiveMinutes: 0,
  sessionSteps: 0, gpsMeters: 0, activeMs: 0,
  cumDistanceKm: 0, cumActiveMs: 0, avgSpeedKmh: 0, maxSpeedKmh: 0,
  source: null, lastSyncedAt: null, lastSavedSteps: 0, lastSavedAt: 0,
});

function useAutoTracking({ today, profile, userId, saveAutoActivity, onResume }) {
  const [status, setStatus] = useState("idle"); // idle|requesting|tracking|paused|denied|unavailable
  const [motionState, setMotionState] = useState("unknown"); // unknown|receiving|no-data|denied|unavailable
  const [gpsState, setGpsState] = useState("off"); // off|on|denied|unavailable
  const [live, setLive] = useState(null);

  const sessionRef = useRef(null);
  if (sessionRef.current === null) {
    const saved = typeof window !== "undefined" ? loadLocal(TRACKING_KEY, null) : null;
    sessionRef.current = saved && saved.date === todayStr() ? { ...freshSession(null), ...saved } : freshSession(null);
  }
  const detectorRef = useRef(null);
  if (!detectorRef.current) detectorRef.current = createStepDetector();
  const stepTimesRef = useRef([]);
  const lastStepAtRef = useRef(null);
  const lastMotionAtRef = useRef(0);
  const gpsWatchRef = useRef(null);
  const gpsPrevRef = useRef(null);
  const gpsSpeedRef = useRef({ kmh: 0, at: 0 });
  const intervalRef = useRef(null);
  const wakeLockRef = useRef(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const gpsStateRef = useRef(gpsState);
  gpsStateRef.current = gpsState;
  const todayRef = useRef(today);
  todayRef.current = today;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const saveRef = useRef(saveAutoActivity);
  saveRef.current = saveAutoActivity;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const lastPersistRef = useRef(0);

  const persist = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastPersistRef.current < 2000) return;
    lastPersistRef.current = now;
    saveLocal(TRACKING_KEY, sessionRef.current);
  }, []);

  const totals = useCallback(() => {
    const s = sessionRef.current;
    const p = profileRef.current || {};
    const sessionDistanceKm = Math.max(
      s.gpsMeters / 1000,
      distanceKmForSteps(s.sessionSteps, p.heightCm)
    );
    const steps = s.baseSteps + s.sessionSteps;
    const distanceKm = Math.max(s.baseDistanceKm + sessionDistanceKm, distanceKmForSteps(steps, p.heightCm));
    const calories = s.baseCalories + caloriesForSteps(s.sessionSteps, p.weightKg);
    const activeMinutes = Math.round(s.baseActiveMinutes + s.activeMs / 60000);
    const totalActiveMs = s.cumActiveMs + s.activeMs;
    const avgSpeedKmh = totalActiveMs > 20000
      ? (s.cumDistanceKm + sessionDistanceKm) / (totalActiveMs / 3600000)
      : (s.avgSpeedKmh || todayRef.current?.avgSpeedKmh || 0);
    const now = Date.now();
    const gpsFresh = gpsStateRef.current === "on" && now - gpsSpeedRef.current.at < 15000 && gpsSpeedRef.current.kmh > 0.5;
    const cadence = cadenceFromStepTimes(stepTimesRef.current, now);
    const currentSpeedKmh = statusRef.current === "tracking"
      ? (gpsFresh ? gpsSpeedRef.current.kmh : cadenceSpeedKmh(cadence, p.heightCm))
      : 0;
    return {
      steps, distanceKm, calories, activeMinutes,
      avgSpeedKmh, maxSpeedKmh: Math.max(s.maxSpeedKmh, todayRef.current?.maxSpeedKmh || 0),
      currentSpeedKmh, sessionSteps: s.sessionSteps, sessionDistanceKm,
      source: gpsStateRef.current === "on" ? "gps" : (s.source || todayRef.current?.trackingSource || null),
      lastSyncedAt: s.lastSyncedAt,
    };
  }, []);

  const refreshLive = useCallback(() => setLive(totals()), [totals]);

  useEffect(() => { refreshLive(); }, [refreshLive, today?.steps, today?.distanceKm]);

  /** Absorb session counters into base totals, merged with the server day
   *  via max() so another device / background sync can only raise the day. */
  const reconcile = useCallback(() => {
    const s = sessionRef.current;
    if (s.date !== todayStr() || (s.userId && userIdRef.current && s.userId !== userIdRef.current)) {
      sessionRef.current = freshSession(userIdRef.current);
    }
    const cur = totals();
    const day = todayRef.current || {};
    const next = sessionRef.current;
    next.userId = userIdRef.current || next.userId;
    next.baseSteps = Math.max(day.steps || 0, cur.steps);
    next.baseDistanceKm = Math.max(day.distanceKm || 0, cur.distanceKm);
    next.baseCalories = Math.max(day.calories || 0, cur.calories);
    next.baseActiveMinutes = Math.max(day.activeMinutes || 0, cur.activeMinutes);
    next.maxSpeedKmh = Math.max(day.maxSpeedKmh || 0, cur.maxSpeedKmh);
    if (!next.avgSpeedKmh && day.avgSpeedKmh) next.avgSpeedKmh = day.avgSpeedKmh;
    next.cumDistanceKm += cur.sessionDistanceKm;
    next.cumActiveMs += next.activeMs;
    next.sessionSteps = 0;
    next.gpsMeters = 0;
    next.activeMs = 0;
    // If the persisted total is ahead of the server (offline when the app
    // closed), stay "dirty" so the next auto-save re-sends the day totals.
    next.lastSavedSteps = Math.min(next.baseSteps, day.steps || 0);
    persist(true);
    refreshLive();
  }, [totals, persist, refreshLive]);

  // Server total jumped ahead while tracking (e.g. Android background sync):
  // raise the base so live counting continues from the higher total.
  useEffect(() => {
    if (status !== "tracking" || !today) return;
    const cur = totals();
    const s = sessionRef.current;
    let changed = false;
    if ((today.steps || 0) > cur.steps) { s.baseSteps += today.steps - cur.steps; changed = true; }
    if ((today.distanceKm || 0) > cur.distanceKm) { s.baseDistanceKm += today.distanceKm - cur.distanceKm; changed = true; }
    if ((today.calories || 0) > cur.calories) { s.baseCalories += today.calories - cur.calories; changed = true; }
    if (changed) { persist(true); refreshLive(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today?.steps, today?.distanceKm, today?.calories, status]);

  const maybeSave = useCallback(async (force = false) => {
    const s = sessionRef.current;
    const cur = totals();
    const now = Date.now();
    const stepsSinceSave = cur.steps - s.lastSavedSteps;
    const due = force
      ? stepsSinceSave !== 0 || cur.sessionSteps > 0
      : stepsSinceSave >= 50 || (stepsSinceSave > 0 && now - s.lastSavedAt >= 30000);
    if (!due) return;
    s.lastSavedAt = now;
    s.lastSavedSteps = cur.steps;
    s.source = gpsStateRef.current === "on" ? "gps" : "motion";
    if (cur.avgSpeedKmh > 0) s.avgSpeedKmh = cur.avgSpeedKmh;
    s.maxSpeedKmh = Math.max(s.maxSpeedKmh, cur.maxSpeedKmh, cur.currentSpeedKmh);
    persist(true);
    const synced = await saveRef.current({
      steps: cur.steps,
      distanceKm: Math.round(cur.distanceKm * 1000) / 1000,
      calories: cur.calories,
      activeMinutes: cur.activeMinutes,
      avgSpeedKmh: Math.round(cur.avgSpeedKmh * 100) / 100,
      maxSpeedKmh: Math.round(s.maxSpeedKmh * 100) / 100,
      trackingSource: s.source,
    }).catch(() => false);
    if (synced) {
      s.lastSyncedAt = new Date().toISOString();
      persist(true);
    }
    refreshLive();
  }, [totals, persist, refreshLive]);

  const onMotion = useCallback((event) => {
    const acc = event.accelerationIncludingGravity?.x != null
      ? event.accelerationIncludingGravity
      : event.acceleration;
    if (!acc || acc.x == null) return;
    lastMotionAtRef.current = Date.now();
    setMotionState((prev) => (prev === "receiving" ? prev : "receiving"));
    const t = Date.now();
    if (detectorRef.current.push({ x: acc.x, y: acc.y, z: acc.z, t })) {
      const s = sessionRef.current;
      if (s.date !== todayStr()) { reconcile(); }
      const gap = lastStepAtRef.current ? t - lastStepAtRef.current : 0;
      if (gap > 0 && gap < 4000) s.activeMs += gap;
      lastStepAtRef.current = t;
      stepTimesRef.current = [...stepTimesRef.current.slice(-19), t];
      s.sessionSteps += 1;
      const speed = cadenceSpeedKmh(
        cadenceFromStepTimes(stepTimesRef.current, t), profileRef.current?.heightCm
      );
      if (speed > s.maxSpeedKmh && gpsStateRef.current !== "on") s.maxSpeedKmh = speed;
      persist();
      refreshLive();
      maybeSave(false);
    }
  }, [persist, refreshLive, maybeSave, reconcile]);

  const onGps = useCallback((pos) => {
    const point = {
      lat: pos.coords.latitude, lon: pos.coords.longitude,
      t: pos.timestamp || Date.now(), accuracy: pos.coords.accuracy,
    };
    const seg = gpsSegment(gpsPrevRef.current, point);
    if (seg.meters > 0) {
      const s = sessionRef.current;
      s.gpsMeters += seg.meters;
      const deviceSpeedKmh = pos.coords.speed != null && pos.coords.speed >= 0
        ? pos.coords.speed * 3.6 : seg.speedKmh;
      const prev = gpsSpeedRef.current.kmh;
      gpsSpeedRef.current = { kmh: prev ? prev * 0.6 + deviceSpeedKmh * 0.4 : deviceSpeedKmh, at: Date.now() };
      if (gpsSpeedRef.current.kmh > s.maxSpeedKmh) s.maxSpeedKmh = gpsSpeedRef.current.kmh;
      // GPS-only movement (no steps detected) still counts as active time.
      if (!lastStepAtRef.current || Date.now() - lastStepAtRef.current > 4000) {
        const dt = gpsPrevRef.current ? point.t - gpsPrevRef.current.t : 0;
        if (dt > 0 && dt < 15000) s.activeMs += dt;
      }
      gpsPrevRef.current = point;
      persist();
      refreshLive();
      maybeSave(false);
    } else if (!gpsPrevRef.current || (point.accuracy ?? 999) <= 50) {
      // Keep a fresh anchor even when the segment itself was jitter, but
      // never anchor on a poor-accuracy fix (it would fake a jump later).
      if (!gpsPrevRef.current || point.t - gpsPrevRef.current.t > 10000) gpsPrevRef.current = point;
    }
  }, [persist, refreshLive, maybeSave]);

  const acquireWakeLock = useCallback(async () => {
    try {
      if ("wakeLock" in navigator && !wakeLockRef.current) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
        wakeLockRef.current.addEventListener?.("release", () => { wakeLockRef.current = null; });
      }
    } catch { /* wake lock is best-effort */ }
  }, []);

  const teardownSensors = useCallback(() => {
    window.removeEventListener("devicemotion", onMotion);
    if (gpsWatchRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
    }
    gpsWatchRef.current = null;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
    try { wakeLockRef.current?.release(); } catch { /* noop */ }
    wakeLockRef.current = null;
  }, [onMotion]);

  const start = useCallback(async () => {
    if (statusRef.current === "tracking" || statusRef.current === "requesting") return;
    setStatus("requesting");
    // iOS Safari: DeviceMotionEvent.requestPermission() must be called from
    // the tap handler — do it before any other await in this function.
    let motionGranted = false;
    let motionDenied = false;
    if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
      try {
        motionGranted = (await DeviceMotionEvent.requestPermission()) === "granted";
        motionDenied = !motionGranted;
      } catch { motionDenied = true; }
    } else if (typeof DeviceMotionEvent !== "undefined") {
      motionGranted = true; // non-iOS: no permission API; data may still be absent
    }
    reconcile();
    detectorRef.current.reset();
    stepTimesRef.current = [];
    lastStepAtRef.current = null;
    gpsPrevRef.current = null;
    gpsSpeedRef.current = { kmh: 0, at: 0 };
    lastMotionAtRef.current = 0;

    if (motionGranted) {
      window.addEventListener("devicemotion", onMotion);
      setMotionState("no-data");
    } else {
      setMotionState(motionDenied ? "denied" : "unavailable");
    }

    let gpsStarted = false;
    if (navigator.geolocation) {
      gpsStarted = true;
      gpsWatchRef.current = navigator.geolocation.watchPosition(
        (pos) => { setGpsState("on"); onGps(pos); },
        (err) => setGpsState(err.code === 1 ? "denied" : "unavailable"),
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
      );
    } else setGpsState("unavailable");

    if (!motionGranted && !gpsStarted) {
      setStatus(motionDenied ? "denied" : "unavailable");
      return;
    }
    setStatus("tracking");
    acquireWakeLock();
    intervalRef.current = setInterval(() => {
      if (sessionRef.current.date !== todayStr()) reconcile();
      if (motionGranted && lastMotionAtRef.current && Date.now() - lastMotionAtRef.current > 8000) {
        setMotionState("no-data");
      }
      refreshLive(); // speed decays to 0 when the user stops
      maybeSave(false);
    }, 1000);
  }, [reconcile, onMotion, onGps, acquireWakeLock, refreshLive, maybeSave]);

  const stop = useCallback(async (save = true) => {
    teardownSensors();
    setStatus("idle");
    setGpsState("off");
    if (save) await maybeSave(true);
    reconcile();
  }, [teardownSensors, maybeSave, reconcile]);

  const resetSession = useCallback(() => {
    teardownSensors();
    sessionRef.current = freshSession(userIdRef.current);
    saveLocal(TRACKING_KEY, sessionRef.current);
    setStatus("idle");
    setGpsState("off");
    refreshLive();
  }, [teardownSensors, refreshLive]);

  // Background: Safari suspends sensors — save what we have and say paused.
  // Foreground again: relearn gravity baseline, drop stale GPS anchor so
  // the gap is never counted as distance, refresh server totals, resume.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (statusRef.current === "tracking") {
          setStatus("paused");
          persist(true);
          maybeSave(true);
          try { wakeLockRef.current?.release(); } catch { /* noop */ }
          wakeLockRef.current = null;
        }
      } else if (statusRef.current === "paused") {
        detectorRef.current.reset();
        stepTimesRef.current = [];
        lastStepAtRef.current = null;
        gpsPrevRef.current = null;
        gpsSpeedRef.current = { kmh: 0, at: 0 };
        setStatus("tracking");
        acquireWakeLock();
        if (onResume) onResume().then(() => reconcile()).catch(() => {});
        refreshLive();
      }
    };
    const onPageHide = () => { persist(true); if (statusRef.current === "tracking") maybeSave(true); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [persist, maybeSave, acquireWakeLock, onResume, reconcile, refreshLive]);

  useEffect(() => () => teardownSensors(), [teardownSensors]);

  return {
    status, motionState, gpsState,
    live: live || totals(),
    start, stop, resetSession,
    isTracking: status === "tracking" || status === "paused",
  };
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
    const existing = loadLocal("vh_queue", []);
    const kept = item.dedupeKey ? existing.filter((x) => x.dedupeKey !== item.dedupeKey) : existing;
    const q = [...kept, item];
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

  /** Auto-tracking auto-save: optimistic max-merge locally, POST day totals
   *  with trackingSource; offline/local queues ONE deduped entry. Returns
   *  true only when the server confirmed (drives "Last synced"). */
  const saveAutoActivity = async (patch) => {
    const date = todayStr();
    setDays((prev) => {
      const cur = prev.find((d) => d.date === date) || { date, steps: 0, distanceKm: 0, calories: 0, activeMinutes: 0, waterMl: 0, sleepMinutes: 0, workouts: [] };
      const merged = {
        ...cur,
        steps: Math.max(cur.steps || 0, patch.steps || 0),
        distanceKm: Math.max(cur.distanceKm || 0, patch.distanceKm || 0),
        calories: Math.max(cur.calories || 0, patch.calories || 0),
        activeMinutes: Math.max(cur.activeMinutes || 0, patch.activeMinutes || 0),
        avgSpeedKmh: patch.avgSpeedKmh > 0 ? patch.avgSpeedKmh : (cur.avgSpeedKmh || 0),
        maxSpeedKmh: Math.max(cur.maxSpeedKmh || 0, patch.maxSpeedKmh || 0),
        trackingSource: patch.trackingSource,
      };
      merged.healthScore = computeHealthScore(merged, profile);
      const next = [...prev.filter((d) => d.date !== date), merged].sort((a, b) => a.date.localeCompare(b.date));
      saveLocal("vh_days_cache", next);
      return next;
    });
    if (localMode || dbState !== "connected") {
      enqueue({ path: "/api/activity", method: "POST", body: { date, ...patch }, dedupeKey: `auto-tracking-${date}` });
      return false;
    }
    const res = await api("/api/activity", { method: "POST", body: { date, ...patch } }).catch(() => ({ ok: false }));
    if (res.ok) {
      setServerSummary({ streak: res.streak, missions: res.missions, badges: res.badges });
      setDays((prev) => prev.map((d) => (d.date === res.day.date ? res.day : d)));
      return true;
    }
    enqueue({ path: "/api/activity", method: "POST", body: { date, ...patch }, dedupeKey: `auto-tracking-${date}` });
    return false;
  };

  const tracker = useAutoTracking({
    today, profile, userId: user?.id || null,
    saveAutoActivity, onResume: refreshActivity,
  });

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
    if (tracker.isTracking) await tracker.stop(true);
    tracker.resetSession();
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
                missions={missions} t={t} go={setTab} logActivity={logActivity} localMode={localMode} dbState={dbState} tracker={tracker} />
            )}
            {tab === "activity" && (
              <ActivityScreen days={days} today={today} profile={profile} logActivity={logActivity} go={setTab} tracker={tracker} t={t} />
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

/* ---------------- Automatic tracking card (Today + Activity) ---------------- */
function AutoTrackingCard({ tracker, today, profile, t }) {
  const live = tracker.live || {};
  const steps = Math.max(today.steps || 0, live.steps || 0);
  const distanceKm = Math.max(today.distanceKm || 0, live.distanceKm || 0);
  const calories = Math.max(today.calories || 0, live.calories || 0);
  const activeMinutes = Math.max(today.activeMinutes || 0, live.activeMinutes || 0);
  const avgSpeedKmh = live.avgSpeedKmh > 0 ? live.avgSpeedKmh : (today.avgSpeedKmh || 0);
  const maxSpeedKmh = Math.max(today.maxSpeedKmh || 0, live.maxSpeedKmh || 0);
  const source = tracker.isTracking ? live.source : (today.trackingSource || live.source);
  const showAuto = tracker.isTracking || isAutoSource(today.trackingSource);
  const statusText =
    tracker.status === "tracking"
      ? (tracker.motionState === "denied" ? t.motionDenied
        : tracker.motionState === "unavailable" ? t.motionUnavailable
        : tracker.motionState === "no-data" && tracker.gpsState !== "on" ? t.motionNoData
        : t.trackingOn)
      : tracker.status === "paused" ? t.pausedBackground
      : tracker.status === "denied" ? t.motionDenied
      : tracker.status === "unavailable" ? t.motionUnavailable
      : tracker.status === "requesting" ? t.permissionNeeded
      : t.permissionNeeded;
  const lastSynced = live.lastSyncedAt
    ? `${t.lastSynced} ${new Date(live.lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : t.notSyncedYet;
  const mini = [
    [t.avgSpeed, avgSpeedKmh > 0 ? `${avgSpeedKmh.toFixed(1)} km/h` : "—"],
    [t.maxSpeed, maxSpeedKmh > 0 ? `${maxSpeedKmh.toFixed(1)} km/h` : "—"],
    [t.active, `${activeMinutes} min`],
    [t.calories, `${calories} kcal`],
  ];
  return (
    <section className="glass glass-strong" style={{ padding: 20, marginTop: 16 }} aria-label={t.autoTracking}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div className="icon-tile" style={{ background: "linear-gradient(145deg,#14c38e,#0b6b5c)" }}>
          <Icon name="route" size={22} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 16 }}>{t.autoTracking}</strong>
          <div className="muted small" style={{ marginTop: 2 }}>
            {source ? SOURCE_LABELS[source] || source : t.motionOnly}
            {tracker.isTracking ? ` · ${tracker.gpsState === "on" ? t.gpsOn : t.motionOnly}` : ""}
          </div>
        </div>
        {showAuto && (
          <span className="chip on" style={{ background: "linear-gradient(135deg,#a3e635,#14c38e)", color: "#064e43", borderColor: "transparent", fontWeight: 900, letterSpacing: ".06em" }}>
            AUTO
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr 1fr", gap: 12, marginTop: 18, textAlign: "center" }}>
        <div>
          <div className="num" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}>{steps.toLocaleString()}</div>
          <div className="muted small" style={{ fontWeight: 700, marginTop: 5 }}>{t.steps}</div>
        </div>
        <div>
          <div className="num" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25 }}>{distanceKm.toFixed(2)}<span style={{ fontSize: 13, color: "var(--muted)" }}> km</span></div>
          <div className="muted small" style={{ fontWeight: 700, marginTop: 5 }}>{t.distance}</div>
        </div>
        <div>
          <div className="num" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25, color: tracker.status === "tracking" ? "var(--teal)" : "inherit" }}>
            {(live.currentSpeedKmh || 0).toFixed(1)}<span style={{ fontSize: 13, color: "var(--muted)" }}> km/h</span>
          </div>
          <div className="muted small" style={{ fontWeight: 700, marginTop: 5 }}>{t.speed}</div>
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        <ProgressBar value={(steps / Math.max(1, profile.stepGoal)) * 100} />
        <div className="muted small" style={{ marginTop: 6, fontWeight: 700 }}>
          {steps.toLocaleString()} / {profile.stepGoal.toLocaleString()} {t.steps}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginTop: 14 }}>
        {mini.map(([label, value]) => (
          <div key={label} className="glass" style={{ padding: "10px 6px", borderRadius: 15, textAlign: "center" }}>
            <div className="num" style={{ fontSize: 14.5, fontWeight: 800 }}>{value}</div>
            <div className="muted" style={{ fontSize: 10.5, fontWeight: 700, marginTop: 3 }}>{label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 16 }}>
        <span aria-hidden="true" style={{
          width: 10, height: 10, borderRadius: "50%", flex: "none",
          background: tracker.status === "tracking" ? "#10b981" : tracker.status === "paused" ? "#f59e0b" : "#cbd5e1",
          boxShadow: tracker.status === "tracking" ? "0 0 0 5px rgba(16,185,129,.18)" : "none",
        }} />
        <span style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.45 }}>{statusText}</span>
      </div>
      <div className="muted small" style={{ marginTop: 7 }}>{lastSynced}</div>

      {tracker.isTracking ? (
        <button className="btn btn-amber btn-block" style={{ marginTop: 15 }} onClick={() => tracker.stop(true)}>
          <Icon name="pause" size={17} /> {t.stopTracking}
        </button>
      ) : (
        <button className="btn btn-primary btn-block" style={{ marginTop: 15 }}
          disabled={tracker.status === "requesting"} onClick={tracker.start}>
          <Icon name="play" size={17} /> {t.startTracking}
        </button>
      )}
      <p className="muted small" style={{ lineHeight: 1.55, marginTop: 13 }}>{t.honestNote}</p>
    </section>
  );
}

/* ---------------- Today ---------------- */
function TodayScreen({ user, profile, today, score, streak, missions, t, go, logActivity, localMode, dbState, tracker }) {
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
              ? "Start automatic tracking, or log water or sleep to earn today's first score points."
              : score >= 70 ? "Strong day — your habits are compounding. Keep going."
              : "Good start. Water and a short walk lift this fastest."}
          </p>
          <button className="btn btn-primary" style={{ marginTop: 14, padding: "10px 18px", fontSize: 14 }} onClick={() => go("activity")}>
            {t.activity}
          </button>
        </div>
      </section>

      <AutoTrackingCard tracker={tracker} today={today} profile={profile} t={t} />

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
        <StatTile icon="steps" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label={isAutoSource(today.trackingSource) || tracker.isTracking ? "Steps · AUTO" : "Steps"} value={Math.max(today.steps || 0, tracker.live?.steps || 0).toLocaleString()} sub={`goal ${profile.stepGoal.toLocaleString()}`} onClick={() => go("activity")} />
        <StatTile icon="water" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Water" value={`${((today.waterMl || 0) / 1000).toFixed(1)} L`} sub={`goal ${(profile.waterGoalMl / 1000).toFixed(1)} L`} onClick={() => go("food")} />
        <StatTile icon="moon" grad="linear-gradient(145deg,#8b7cf6,#6d28d9)" label="Sleep" value={today.sleepMinutes ? `${Math.floor(today.sleepMinutes / 60)}h ${today.sleepMinutes % 60}m` : "—"} sub={`goal ${(profile.sleepGoalMinutes / 60).toFixed(1)}h`} onClick={() => go("sleep")} />
        <StatTile icon="flame" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="Active" value={`${Math.max(today.activeMinutes || 0, tracker.live?.activeMinutes || 0)} min`} sub="goal 30 min" onClick={() => go("workouts")} />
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
function ActivityScreen({ days, today, profile, logActivity, go, tracker, t }) {
  const [steps, setSteps] = useState(today.steps || 0);
  const [distanceKm, setDistanceKm] = useState(today.distanceKm || 0);
  const [activeMinutes, setActiveMinutes] = useState(today.activeMinutes || 0);
  const [showManual, setShowManual] = useState(false);
  // Seed the correction form from current totals only when it is opened,
  // so live auto-tracking updates never fight the user's edits.
  useEffect(() => {
    if (showManual) {
      setSteps(Math.max(today.steps || 0, tracker.live?.steps || 0));
      setDistanceKm(Math.max(today.distanceKm || 0, tracker.live?.distanceKm || 0));
      setActiveMinutes(Math.max(today.activeMinutes || 0, tracker.live?.activeMinutes || 0));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showManual]);
  const week = useMemo(() => {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const found = days.find((x) => x.date === key);
      out.push({ key, label: "SMTWTFS"[d.getDay()], steps: i === 0 ? Math.max(found?.steps || 0, tracker.live?.steps || 0) : (found?.steps || 0), score: found?.healthScore || 0, isToday: i === 0 });
    }
    return out;
  }, [days, tracker.live?.steps]);
  const max = Math.max(profile.stepGoal, ...week.map((d) => d.steps), 1);
  return (
    <div className="fade-rise">
      <header className="screen-head"><h1 style={{ fontSize: 26 }}>{t.activity}</h1><span className="chip on"><Icon name="steps" size={14} /> {Math.max(today.steps || 0, tracker.live?.steps || 0).toLocaleString()} {t.today.toLowerCase()}{(tracker.isTracking || isAutoSource(today.trackingSource)) ? " · AUTO" : ""}</span></header>

      <AutoTrackingCard tracker={tracker} today={today} profile={profile} t={t} />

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
        <PhotoBanner src={PHOTOS.walk} alt="Morning walk in nature" height={190} title="Morning route" subtitle="Motion + GPS tracking while VitalHive is open — start automatic tracking above.">
          <svg viewBox="0 0 320 60" style={{ width: "100%", marginTop: 8 }} aria-hidden="true">
            <path d="M8 48 C 70 10, 130 58, 190 26 S 290 18, 312 30" fill="none" stroke="#a3e635" strokeWidth="3.5" strokeDasharray="7 7" strokeLinecap="round" />
            <circle cx="8" cy="48" r="6" fill="#fff" /><circle cx="312" cy="30" r="6" fill="#f59e0b" />
          </svg>
        </PhotoBanner>
      </div>

      <div style={{ marginTop: 18, textAlign: "center" }}>
        <button className="btn btn-ghost" style={{ padding: "9px 18px", fontSize: 13.5 }} onClick={() => setShowManual((v) => !v)} aria-expanded={showManual}>
          {t.correctManually}
        </button>
      </div>
      {showManual && (
        <section className="glass glass-strong fade-rise" style={{ padding: 20, display: "grid", gap: 16, marginTop: 14 }}>
          <StepperRow icon="steps" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label={t.steps} value={steps} step={500} format={(v) => v.toLocaleString()} onChange={setSteps} />
          <StepperRow icon="route" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label={t.distance} value={distanceKm} step={0.5} format={(v) => `${Number(v).toFixed(1)} km`} onChange={setDistanceKm} />
          <StepperRow icon="flame" grad="linear-gradient(145deg,#f59e0b,#f97316)" label={t.active} value={activeMinutes} step={5} format={(v) => `${v} min`} onChange={setActiveMinutes} />
          <button className="btn btn-primary btn-block" onClick={() => { logActivity({ steps, distanceKm, activeMinutes, trackingSource: "manual" }); setShowManual(false); }}>{t.save}</button>
          <p className="muted small" style={{ lineHeight: 1.5 }}>{t.manualNote}</p>
        </section>
      )}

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

/* ---------------- Food & Water: AI Food Scan + Meal Journal ---------------- */

/** Client-side compression: max 1024px JPEG for analysis/saving + 320px
 *  thumbnail for the journal grid, via canvas. Keeps uploads small and
 *  under the server's ~1 MB journal cap. */
async function compressMealPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  let source = bitmap;
  let objectUrl = null;
  if (!source) {
    objectUrl = URL.createObjectURL(file);
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = objectUrl;
    });
  }
  const render = (maxDim, quality) => {
    const w = source.width || source.naturalWidth;
    const h = source.height || source.naturalHeight;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  };
  let full = render(1024, 0.82);
  if (full.length > 1_250_000) full = render(800, 0.65); // stay under ~1 MB decoded
  const thumb = render(320, 0.7);
  if (bitmap?.close) bitmap.close();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  return {
    imageBase64: full.split(",")[1] || "",
    thumbBase64: thumb.split(",")[1] || "",
    mimeType: "image/jpeg",
    previewUrl: full,
  };
}

const PORTIONS = [0.5, 1, 1.5, 2];
const MACRO_BARS = [
  { key: "protein", label: "Protein", unit: "g", ref: 75, color: "linear-gradient(90deg,#14c38e,#0b6b5c)" },
  { key: "carbs", label: "Carbs", unit: "g", ref: 275, color: "linear-gradient(90deg,#f59e0b,#f97316)" },
  { key: "fat", label: "Fat", unit: "g", ref: 78, color: "linear-gradient(90deg,#fb7185,#e11d48)" },
  { key: "fiber", label: "Fiber", unit: "g", ref: 30, color: "linear-gradient(90deg,#a3e635,#65a30d)" },
  { key: "sugar", label: "Sugar", unit: "g", ref: 50, color: "linear-gradient(90deg,#8b7cf6,#6d28d9)" },
  { key: "sodiumMg", label: "Sodium", unit: "mg", ref: 2300, color: "linear-gradient(90deg,#38bdf8,#0284c7)" },
];

function MacroBars({ totals }) {
  return (
    <div style={{ display: "grid", gap: 11 }}>
      {MACRO_BARS.map((m) => (
        <div key={m.key}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, marginBottom: 5 }}>
            <span style={{ fontWeight: 700 }}>{m.label}</span>
            <span className="num muted" style={{ fontWeight: 800 }}>{totals[m.key] ?? 0}{m.unit}</span>
          </div>
          <ProgressBar value={((totals[m.key] || 0) / m.ref) * 100} color={m.color} />
        </div>
      ))}
      <div className="muted small">Bars show share of a typical daily reference. Water in meal ≈ {totals.waterMl ?? 0} ml.</div>
    </div>
  );
}

/** Full meal analysis card — used for a fresh scan and journal detail. */
function MealResult({ analysis, photoUrl, portion, onPortion, portionBusy, savedLabel }) {
  const a = analysis;
  if (!a?.totals) return null;
  return (
    <div className="fade-rise" style={{ marginTop: 14 }}>
      {photoUrl && (
        <div className="scan-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl} alt={a.mealName} style={{ height: 220 }} />
        </div>
      )}
      <h2 style={{ fontSize: 21, marginTop: 14 }}>{a.mealName}</h2>
      <p className="muted" style={{ lineHeight: 1.55, fontSize: 14.5, marginTop: 5 }}>{a.aiDescription}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 11 }}>
        <span className="chip on"><Icon name="sparkle" size={13} /> {a.source === "gemini" ? "Gemini AI" : "Rule-based estimate"}</span>
        <span className="chip">Estimate</span>
        {savedLabel && <span className="chip on"><Icon name="check" size={13} /> {savedLabel}</span>}
      </div>

      <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 16 }}>
        <ScoreRing score={a.healthScore} size={112} label="Meal health" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="num" style={{ fontSize: 42, fontWeight: 800, lineHeight: 1 }}>{a.totals.kcal}<span style={{ fontSize: 17, color: "var(--muted)" }}> kcal</span></div>
          <div className="muted" style={{ fontSize: 14, marginTop: 7, lineHeight: 1.5 }}>
            {a.healthVerdict} · {a.dailyContext?.percentOfDailyGoal}% of your {a.dailyContext?.dailyGoalKcal?.toLocaleString()} kcal daily goal
          </div>
          <div style={{ marginTop: 9 }}><ProgressBar value={a.dailyContext?.percentOfDailyGoal || 0} /></div>
        </div>
      </div>

      <div style={{ marginTop: 18 }}><MacroBars totals={a.totals} /></div>

      {(a.items || []).length > 0 && (
        <div style={{ marginTop: 14 }}>
          {a.items.map((item, i) => (
            <div key={i} className="list-row" style={{ padding: "9px 0" }}>
              <div style={{ flex: 1 }}>
                <strong style={{ fontSize: 14.5 }}>{item.name}</strong>
                <div className="muted small">~{item.portionGrams}g · P {item.protein}g C {item.carbs}g F {item.fat}g · {item.confidence} confidence</div>
              </div>
              <span className="num" style={{ fontWeight: 800 }}>{item.kcal} kcal</span>
            </div>
          ))}
        </div>
      )}

      <section className="night" style={{ padding: 18, marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <strong style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="clock" size={18} /> Digestion</strong>
          <span className="chip" style={{ background: "rgba(255,255,255,.16)", color: "#fff", borderColor: "transparent" }}>{a.digestion?.heaviness}</span>
        </div>
        <div className="num" style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>{a.digestion?.estimatedTime}</div>
        <p style={{ opacity: 0.9, fontSize: 14, lineHeight: 1.55, marginTop: 6 }}>{a.digestion?.notes}</p>
        <ul style={{ listStyle: "none", display: "grid", gap: 7, marginTop: 11 }}>
          {(a.digestion?.tips || []).map((tip, i) => (
            <li key={i} style={{ display: "flex", gap: 9, fontSize: 13.5, lineHeight: 1.5 }}>
              <span style={{ color: "#a3e635", flex: "none" }}><Icon name="check" size={15} /></span>{tip}
            </li>
          ))}
        </ul>
      </section>

      <div className="stat-tiles" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginTop: 14 }}>
        <StatTile icon="steps" grad="linear-gradient(145deg,#14c38e,#0b6b5c)" label="Walk it off" value={`${a.burnEquivalents?.walkingMinutes} min`} />
        <StatTile icon="flame" grad="linear-gradient(145deg,#f59e0b,#f97316)" label="Run" value={`${a.burnEquivalents?.runningMinutes} min`} />
        <StatTile icon="activity" grad="linear-gradient(145deg,#38bdf8,#0284c7)" label="Cycle" value={`${a.burnEquivalents?.cyclingMinutes} min`} />
      </div>

      {((a.positives || []).length > 0 || (a.watchOuts || []).length > 0) && (
        <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
          {(a.positives || []).length > 0 && (
            <section className="glass" style={{ padding: 16 }}>
              <strong style={{ color: "var(--teal)" }}>The good</strong>
              <ul style={{ listStyle: "none", display: "grid", gap: 7, marginTop: 9 }}>
                {a.positives.map((x, i) => (
                  <li key={i} style={{ display: "flex", gap: 9, fontSize: 14, lineHeight: 1.5 }}>
                    <span style={{ color: "var(--emerald)", flex: "none" }}><Icon name="check" size={16} /></span>{x}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(a.watchOuts || []).length > 0 && (
            <section className="glass" style={{ padding: 16 }}>
              <strong style={{ color: "#b45309" }}>Watch out</strong>
              <ul style={{ listStyle: "none", display: "grid", gap: 7, marginTop: 9 }}>
                {a.watchOuts.map((x, i) => (
                  <li key={i} style={{ display: "flex", gap: 9, fontSize: 14, lineHeight: 1.5 }}>
                    <span style={{ color: "#f59e0b", flex: "none" }}><Icon name="flame" size={16} /></span>{x}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <section className="glass glass-strong" style={{ padding: 16, marginTop: 12, display: "grid", gap: 12 }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>Healthier swap</strong>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 4 }}>{a.healthierSwap}</p>
        </div>
        <div>
          <strong style={{ fontSize: 14.5 }}>Next meal</strong>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 4 }}>{a.nextMealSuggestion}</p>
        </div>
      </section>

      <div style={{ marginTop: 16 }}>
        <div className="label">Portion size {portionBusy ? "· updating…" : ""}</div>
        <div style={{ display: "flex", gap: 8 }}>
          {PORTIONS.map((p) => (
            <button key={p} disabled={portionBusy} onClick={() => onPortion(p)}
              className={`chip ${portion === p ? "on" : ""}`}
              style={{ flex: 1, justifyContent: "center", padding: "11px 0", fontSize: 15, fontWeight: 800 }}
              aria-pressed={portion === p}>
              {p}×
            </button>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 8, lineHeight: 1.5 }}>
          Ate more or less than the photo suggests? Adjust — calories, digestion and your day total update together.
        </p>
      </div>

      <p className="muted small" style={{ marginTop: 12, lineHeight: 1.55 }}>
        {a.note} Nutrition from a photo is an estimate, not exact — and wellness guidance only, not medical advice.
      </p>
    </div>
  );
}

function FoodScreen({ today, profile, logActivity, localMode, dbState, enqueue }) {
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState(() => searchFoods("biryani"));
  const [selected, setSelected] = useState(null);
  const [grams, setGrams] = useState(300);
  const [entries, setEntries] = useState(() => loadLocal("vh_food_today", { date: todayStr(), entries: [] }).date === todayStr()
    ? loadLocal("vh_food_today", { entries: [] }).entries : []);
  const [photo, setPhoto] = useState(null); // {imageBase64, thumbBase64, mimeType, previewUrl}
  const [photoBusy, setPhotoBusy] = useState(false);
  const [description, setDescription] = useState("");
  const [scan, setScan] = useState(null);
  const [scanBase, setScanBase] = useState(null); // analysis at 1x, for local rescaling
  const [portion, setPortion] = useState(1);
  const [portionBusy, setPortionBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [journal, setJournal] = useState(null); // {total,todayCount,todayKcal,meals}
  const [journalState, setJournalState] = useState("loading"); // loading|ready|error|local
  const [detail, setDetail] = useState(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [editDesc, setEditDesc] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const detailRef = useRef(null);
  const connected = !localMode && dbState === "connected";

  const refreshEntries = useCallback(async () => {
    if (!connected) return;
    const res = await api(`/api/food-log?date=${todayStr()}`).catch(() => ({ ok: false }));
    if (res.ok) setEntries(res.entries);
  }, [connected]);

  const refreshJournal = useCallback(async () => {
    if (!connected) { setJournalState("local"); return; }
    const res = await api("/api/meals?limit=30").catch(() => ({ ok: false }));
    if (res.ok) { setJournal(res); setJournalState("ready"); }
    else setJournalState("error");
  }, [connected]);

  useEffect(() => { refreshEntries(); refreshJournal(); }, [refreshEntries, refreshJournal]);

  const onPhoto = async (file) => {
    if (!file) return;
    setError(""); setMsg(""); setPhotoBusy(true);
    try {
      const compressed = await compressMealPhoto(file);
      setPhoto(compressed);
      setScan(null); setScanBase(null); setPortion(1);
    } catch {
      setError("Couldn't read that photo on this device. Try a JPEG or PNG from your library.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const runScan = async () => {
    if (!photo || scanning) return;
    if (!connected) {
      setError("AI food scan and the Meal Journal need your account + database connection. Search the dish below for an estimate meanwhile.");
      return;
    }
    setScanning(true); setError(""); setMsg("");
    const res = await api("/api/food-scan", {
      method: "POST",
      body: {
        imageBase64: photo.imageBase64,
        thumbBase64: photo.thumbBase64,
        mimeType: photo.mimeType,
        description: description.trim() || undefined,
        save: true,
        date: todayStr(),
      },
    }).catch(() => ({ ok: false, message: "Network error — check your connection and try again." }));
    setScanning(false);
    if (!res.ok) {
      setError(res.message || res.error || "Scan failed — search the dish below for an estimate.");
      return;
    }
    setScan(res);
    setScanBase(res);
    setPortion(1);
    if (res.savedMealId) {
      setMsg(`Saved to your Meal Journal — ${res.totals.kcal} kcal added to today (counted once).`);
      refreshJournal();
      refreshEntries();
    } else if (res.saveError) {
      setError(res.saveError.message);
    }
  };

  const changeScanPortion = async (p) => {
    if (!scan || p === portion || portionBusy) return;
    if (!scan.savedMealId) {
      setPortion(p);
      setScan(scaleMealAnalysis(scanBase, p, { portionMultiplier: p }));
      return;
    }
    setPortionBusy(true);
    const res = await api(`/api/meals/${scan.savedMealId}`, {
      method: "PATCH", body: { portionMultiplier: p },
    }).catch(() => ({ ok: false }));
    setPortionBusy(false);
    if (res.ok) {
      setPortion(p);
      setScan({ ...res.meal.ai, savedMealId: scan.savedMealId });
      refreshJournal();
      refreshEntries();
    } else {
      setError("Couldn't update the portion — check your connection and try again.");
    }
  };

  const openDetail = async (id) => {
    setDetailBusy(true); setConfirmDelete(false);
    const res = await api(`/api/meals/${id}`).catch(() => ({ ok: false }));
    setDetailBusy(false);
    if (res.ok) {
      setDetail(res.meal);
      setEditDesc(res.meal.description || "");
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth" }));
    } else {
      setError("Couldn't open that meal — check your connection and try again.");
    }
  };

  const patchDetail = async (body) => {
    if (!detail || detailBusy) return false;
    setDetailBusy(true);
    const res = await api(`/api/meals/${detail.id}`, { method: "PATCH", body }).catch(() => ({ ok: false }));
    setDetailBusy(false);
    if (res.ok) {
      setDetail(res.meal);
      refreshJournal();
      refreshEntries();
      return true;
    }
    setError("Couldn't save that change — check your connection and try again.");
    return false;
  };

  const deleteDetail = async () => {
    if (!detail || detailBusy) return;
    setDetailBusy(true);
    const res = await api(`/api/meals/${detail.id}`, { method: "DELETE" }).catch(() => ({ ok: false }));
    setDetailBusy(false);
    if (res.ok) {
      setDetail(null);
      setConfirmDelete(false);
      setMsg("Meal deleted — its calories were removed from that day's total too.");
      refreshJournal();
      refreshEntries();
    } else {
      setError("Couldn't delete that meal — check your connection and try again.");
    }
  };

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
    if (connected) {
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
  const fmtWhen = (iso) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <div className="fade-rise">
      <header className="screen-head"><h1 style={{ fontSize: 26 }}>Food &amp; Water</h1><span className="chip on">{totalKcal} kcal today</span></header>

      <section className="glass glass-strong" style={{ padding: 16 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 13 }}>
          <div className="icon-tile" style={{ background: "linear-gradient(145deg,#f59e0b,#f97316)", width: 42, height: 42 }}><Icon name="camera" size={21} /></div>
          <div>
            <strong style={{ fontSize: 17 }}>AI Food Scan</strong>
            <div className="muted small">Photo in — calories, digestion &amp; everything about your meal out.</div>
          </div>
        </div>
        <div className="scan-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo?.previewUrl || PHOTOS.biryani} alt={photo ? "Your meal" : "Chicken biryani"} style={{ height: 220 }} />
          {scanning && <div className="scanline" />}
          {scanning && (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", gap: 10, alignItems: "center", justifyContent: "center", background: "rgba(6,46,40,.45)", color: "#fff", fontWeight: 800 }}>
              <span className="spinner" />
              Analysing your meal…
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 13 }}>
          <label className="btn btn-primary" style={{ flex: 1, cursor: "pointer" }}>
            <Icon name="camera" size={18} /> Capture
            <input type="file" accept="image/*" capture="environment" hidden
              onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <label className="btn btn-ghost" style={{ flex: 1, cursor: "pointer" }}>
            <Icon name="plus" size={18} /> Upload
            <input type="file" accept="image/*" hidden
              onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {photoBusy && <p className="muted small" style={{ marginTop: 10 }}>Preparing your photo…</p>}
        <div className="field" style={{ marginTop: 13, marginBottom: 0 }}>
          <label className="label" htmlFor="vh-meal-desc">Describe it (optional — helps the AI)</label>
          <input id="vh-meal-desc" className="input" value={description} maxLength={500}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. chicken biryani 300g with raita, less oil" />
        </div>
        <button className="btn btn-amber btn-block" style={{ marginTop: 13 }} onClick={runScan} disabled={!photo || scanning || photoBusy}>
          {scanning ? <span className="spinner" /> : <><Icon name="sparkle" size={17} /> {photo ? "Scan my meal" : "Add a photo to scan"}</>}
        </button>
        <p className="muted small" style={{ marginTop: 10, lineHeight: 1.55 }}>
          The photo is compressed on your phone, sent to Google Gemini for recognition, and saved to your
          private Meal Journal. Free-tier prompts may be used by Google to improve its products.
          No description needed — the AI detects the dish; adding one (with grams) makes it sharper.
        </p>
        {scan && (
          <MealResult analysis={scan} photoUrl={null} portion={portion}
            onPortion={changeScanPortion} portionBusy={portionBusy}
            savedLabel={scan.savedMealId ? "Saved to Meal Journal" : null} />
        )}
      </section>

      {error && <div className="error-box" style={{ marginTop: 12 }}>{error}</div>}
      {msg && <div className="ok-box" style={{ marginTop: 12 }}>{msg}</div>}

      <SectionTitle action={journal ? <span className="chip on">{journal.todayCount} today · {journal.todayKcal} kcal</span> : null}>
        Meal Journal
      </SectionTitle>
      {journalState === "local" && (
        <section className="glass" style={{ padding: 18 }}>
          <p className="muted" style={{ lineHeight: 1.55, fontSize: 14.5 }}>
            Sign in with your account to save meal photos to your journal and see them here across devices.
          </p>
        </section>
      )}
      {journalState === "loading" && (
        <section className="glass" style={{ padding: 18, display: "flex", gap: 11, alignItems: "center" }}>
          <span className="spinner" style={{ borderColor: "rgba(11,107,92,.25)", borderTopColor: "#0b6b5c" }} />
          <span className="muted">Loading your Meal Journal…</span>
        </section>
      )}
      {journalState === "error" && (
        <section className="glass" style={{ padding: 18 }}>
          <p className="muted" style={{ lineHeight: 1.55, fontSize: 14.5 }}>Couldn't load your Meal Journal right now.</p>
          <button className="btn btn-ghost" style={{ marginTop: 11 }} onClick={() => { setJournalState("loading"); refreshJournal(); }}>Try again</button>
        </section>
      )}
      {journalState === "ready" && journal && journal.meals.length === 0 && (
        <section className="glass" style={{ padding: 20, textAlign: "center" }}>
          <div className="icon-tile" style={{ background: "linear-gradient(145deg,#14c38e,#0b6b5c)", margin: "0 auto 11px" }}><Icon name="food" size={22} /></div>
          <strong>No meals yet</strong>
          <p className="muted" style={{ lineHeight: 1.55, fontSize: 14.5, marginTop: 5 }}>
            Scan your first meal above — its photo, calories and digestion notes will live here.
          </p>
        </section>
      )}

      {detail && (
        <section ref={detailRef} className="glass glass-strong fade-rise" style={{ padding: 16, marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="chip">{fmtWhen(detail.createdAt)}</span>
            <button aria-label="Close meal" onClick={() => setDetail(null)} style={{ fontWeight: 800, color: "var(--muted)", fontSize: 17 }}>✕</button>
          </div>
          <MealResult analysis={detail.ai} photoUrl={detail.imageDataUrl}
            portion={detail.portionMultiplier}
            onPortion={(p) => patchDetail({ portionMultiplier: p })}
            portionBusy={detailBusy} savedLabel="In your Meal Journal" />
          <div className="field" style={{ marginTop: 14, marginBottom: 0 }}>
            <label className="label" htmlFor="vh-meal-edit">Your description</label>
            <input id="vh-meal-edit" className="input" value={editDesc} maxLength={500}
              onChange={(e) => setEditDesc(e.target.value)} placeholder="Add a note about this meal" />
          </div>
          <button className="btn btn-ghost btn-block" style={{ marginTop: 11 }} disabled={detailBusy || editDesc === (detail.description || "")}
            onClick={async () => { if (await patchDetail({ description: editDesc })) setMsg("Description updated."); }}>
            Save description
          </button>
          {!confirmDelete ? (
            <button className="btn btn-block" style={{ marginTop: 11, background: "rgba(225,29,72,.1)", color: "#be123c" }}
              disabled={detailBusy} onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={17} /> Delete this meal
            </button>
          ) : (
            <div style={{ display: "flex", gap: 10, marginTop: 11 }}>
              <button className="btn" style={{ flex: 1, background: "linear-gradient(135deg,#fb7185,#e11d48)", color: "#fff" }}
                disabled={detailBusy} onClick={deleteDetail}>
                {detailBusy ? <span className="spinner" /> : "Yes, delete"}
              </button>
              <button className="btn btn-ghost" style={{ flex: 1 }} disabled={detailBusy} onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </div>
          )}
        </section>
      )}

      {journalState === "ready" && journal && journal.meals.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {journal.meals.map((meal) => (
            <button key={meal.id} onClick={() => openDetail(meal.id)} disabled={detailBusy}
              className="glass" style={{ padding: 0, overflow: "hidden", textAlign: "left", borderRadius: 22 }}>
              {meal.thumbDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={meal.thumbDataUrl} alt={meal.mealName} style={{ width: "100%", height: 104, objectFit: "cover", display: "block" }} />
              ) : (
                <div style={{ height: 104, display: "grid", placeItems: "center", background: "linear-gradient(145deg,#14c38e,#0b6b5c)", color: "#fff" }}>
                  <Icon name="food" size={34} />
                </div>
              )}
              <div style={{ padding: "11px 13px 13px" }}>
                <strong style={{ fontSize: 14, display: "block", lineHeight: 1.35 }}>{meal.mealName}</strong>
                <div className="muted small" style={{ marginTop: 4 }}>{fmtWhen(meal.createdAt)}</div>
                <div style={{ display: "flex", gap: 7, marginTop: 9, flexWrap: "wrap" }}>
                  <span className="chip on" style={{ padding: "3px 10px", fontSize: 12 }}>{meal.kcal} kcal</span>
                  {meal.healthScore != null && (
                    <span className="chip" style={{ padding: "3px 10px", fontSize: 12 }}>Health {meal.healthScore}</span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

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
