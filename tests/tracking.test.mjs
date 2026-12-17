import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  detectSteps, createStepDetector, strideLengthM, distanceKmForSteps,
  cadenceSpeedKmh, cadenceFromStepTimes, caloriesForSteps, gpsSegment,
  haversineMeters, mergeTrackedDay, validateTrackingPatch,
  normalizeTrackingSource, isAutoSource, TRACKING_SOURCES,
} from "../lib/tracking.js";

/** Synthetic accelerometer magnitude series: gravity + sine oscillation. */
function series(seconds, hz, fn) {
  const out = [];
  for (let i = 0; i <= seconds * hz; i++) {
    const t = i / hz;
    out.push({ magnitude: fn(t), t: t * 1000 });
  }
  return out;
}
const walk = (hz, freq, amp, seconds = 60) =>
  series(seconds, hz, (t) => 9.81 + amp * Math.sin(2 * Math.PI * freq * t));

test("step detection: walking peaks counted at realistic cadences", () => {
  // 1.8 steps/s for 60s ≈ 108 steps
  assert.ok(Math.abs(detectSteps(walk(50, 1.8, 2.4)).steps - 108) <= 3);
  // slow walk 1.4/s, gentler amplitude ≈ 84
  assert.ok(Math.abs(detectSteps(walk(50, 1.4, 1.6)).steps - 84) <= 3);
  // phone in pocket: low amplitude still counts ≈ 102
  assert.ok(Math.abs(detectSteps(walk(50, 1.7, 1.3)).steps - 102) <= 4);
  // running 2.8/s for 30s ≈ 84
  assert.ok(Math.abs(detectSteps(walk(50, 2.8, 4, 30)).steps - 84) <= 3);
  // lower sample rate (20 Hz) still works
  assert.ok(Math.abs(detectSteps(walk(20, 1.8, 2.4)).steps - 108) <= 4);
});

test("step detection: xyz samples (gravity on z) counted", () => {
  const samples = [];
  for (let i = 0; i <= 60 * 50; i++) {
    const t = i / 50;
    samples.push({
      x: 0.8 * Math.sin(2 * Math.PI * 1.8 * t),
      y: 0.5 * Math.cos(2 * Math.PI * 1.8 * t),
      z: 9.81 + 2.2 * Math.sin(2 * Math.PI * 1.8 * t + 0.6),
      t: t * 1000,
    });
  }
  assert.ok(Math.abs(detectSteps(samples).steps - 108) <= 5);
});

test("step detection: still phone and sensor noise count zero", () => {
  assert.equal(detectSteps(series(30, 50, () => 9.81)).steps, 0);
  assert.equal(
    detectSteps(series(30, 50, (t) => 9.81 + 0.15 * Math.sin(2 * Math.PI * 0.7 * t) + 0.1 * Math.sin(2 * Math.PI * 3.1 * t))).steps,
    0
  );
  // vehicle vibration: fast, small amplitude
  assert.equal(detectSteps(series(30, 50, (t) => 9.81 + 0.6 * Math.sin(2 * Math.PI * 8 * t))).steps, 0);
});

test("step detection: shaking is rejected, not counted as steps", () => {
  assert.equal(detectSteps(series(10, 50, (t) => 9.81 + 12 * Math.sin(2 * Math.PI * 6 * t))).steps, 0);
  assert.equal(detectSteps(series(10, 50, (t) => 9.81 + 10 * Math.sin(2 * Math.PI * 3 * t))).steps, 0);
});

test("step detector: refractory period caps double-counting, reset works", () => {
  const d = createStepDetector();
  for (const s of walk(50, 1.8, 2.4, 10)) d.push(s);
  assert.ok(d.steps >= 16 && d.steps <= 20);
  const times = d.stepTimes;
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 300);
  d.reset();
  assert.equal(d.steps, 0);
  assert.equal(d.push({ magnitude: "nope", t: 0 }), false);
  assert.equal(d.push(null), false);
});

test("stride, distance, cadence speed and calories math", () => {
  assert.equal(strideLengthM(null), 0.75);
  assert.equal(strideLengthM(0), 0.75);
  assert.ok(Math.abs(strideLengthM(172) - 0.7138) < 0.001);
  assert.ok(Math.abs(distanceKmForSteps(10000, 172) - 7.138) < 0.01);
  assert.ok(Math.abs(distanceKmForSteps(10000, null) - 7.5) < 0.001);
  // 110 steps/min at 172cm ≈ 4.7 km/h brisk walk
  assert.ok(Math.abs(cadenceSpeedKmh(110, 172) - 4.71) < 0.05);
  assert.equal(cadenceSpeedKmh(0, 172), 0);
  assert.equal(caloriesForSteps(10000, 70), 400);
  assert.equal(caloriesForSteps(10000, null), 400);
  assert.ok(caloriesForSteps(10000, 100) > caloriesForSteps(10000, 60));
});

test("cadence from step times: live cadence, zero when stopped", () => {
  const times = [0, 550, 1100, 1650, 2200]; // ~109 steps/min
  assert.ok(Math.abs(cadenceFromStepTimes(times, 2300) - 109) < 2);
  assert.equal(cadenceFromStepTimes(times, 2200 + 5000), 0); // stopped
  assert.equal(cadenceFromStepTimes([0, 550], 600), 0); // too few
  assert.equal(cadenceFromStepTimes([], 0), 0);
});

test("GPS segments: real movement counts, jitter/teleports/bad fixes do not", () => {
  const a = { lat: 31.5204, lon: 74.3587, t: 0, accuracy: 8 };
  // ~14 m north in 10 s ≈ 5 km/h walk
  const b = { lat: 31.5204 + 0.000126, lon: 74.3587, t: 10000, accuracy: 8 };
  const seg = gpsSegment(a, b);
  assert.ok(seg.meters > 12 && seg.meters < 16);
  assert.ok(Math.abs(seg.speedKmh - 5) < 1);
  assert.ok(haversineMeters(a, b) > 12);
  // stationary jitter (< jitter floor)
  assert.equal(gpsSegment(a, { ...a, lat: a.lat + 0.00001, t: 5000 }).meters, 0);
  // teleport: 1 km in 5 s
  assert.equal(gpsSegment(a, { lat: a.lat + 0.009, lon: a.lon, t: 5000, accuracy: 8 }).meters, 0);
  // poor accuracy fix
  assert.equal(gpsSegment(a, { ...b, accuracy: 120 }).meters, 0);
  assert.equal(gpsSegment(null, b).meters, 0);
});

test("merge: auto sources max()-merge totals — no double-count, no regression", () => {
  const existing = { steps: 8000, distanceKm: 5.6, calories: 320, activeMinutes: 70, avgSpeedKmh: 4.8, maxSpeedKmh: 6.1, trackingSource: "health_connect" };
  // iOS foreground was closed half the day: lower totals must not regress.
  const merged = mergeTrackedDay(existing, {
    steps: 3000, distanceKm: 2.1, calories: 120, activeMinutes: 25,
    avgSpeedKmh: 4.5, maxSpeedKmh: 5.5, trackingSource: "motion",
  });
  assert.equal(merged.steps, 8000);
  assert.equal(merged.distanceKm, 5.6);
  assert.equal(merged.calories, 320);
  assert.equal(merged.activeMinutes, 70);
  assert.equal(merged.trackingSource, "motion"); // latest auto source labels the day
  // Higher auto total wins (same totals re-sent are idempotent).
  const again = mergeTrackedDay(merged, { steps: 9000, distanceKm: 6.3, trackingSource: "gps" });
  assert.equal(again.steps, 9000);
  assert.equal(again.distanceKm, 6.3);
  assert.equal(again.calories, 320); // untouched fields keep existing
  assert.equal(again.trackingSource, "gps");
  const resend = mergeTrackedDay(again, { steps: 9000, distanceKm: 6.3, trackingSource: "gps" });
  assert.deepEqual(resend, again);
});

test("merge: speeds — avg takes latest, max never drops, avg never exceeds max", () => {
  const existing = { avgSpeedKmh: 4.8, maxSpeedKmh: 6.1, trackingSource: "gps" };
  const m = mergeTrackedDay(existing, { avgSpeedKmh: 5.2, maxSpeedKmh: 5.9, trackingSource: "motion" });
  assert.equal(m.avgSpeedKmh, 5.2);
  assert.equal(m.maxSpeedKmh, 6.1); // peak kept
  const m2 = mergeTrackedDay(m, { avgSpeedKmh: 7.0, trackingSource: "motion" });
  assert.equal(m2.avgSpeedKmh, 7.0);
  assert.equal(m2.maxSpeedKmh, 7.0); // raised to at least avg
  const m3 = mergeTrackedDay(m2, { steps: 100, trackingSource: "pedometer" });
  assert.equal(m3.avgSpeedKmh, 7.0); // no speeds sent: unchanged
  assert.equal(m3.maxSpeedKmh, 7.0);
});

test("merge: manual correction sets exactly but keeps the auto source label", () => {
  const existing = { steps: 8000, distanceKm: 5.6, calories: 320, activeMinutes: 70, trackingSource: "motion" };
  const corrected = mergeTrackedDay(existing, { steps: 7500, distanceKm: 5.2, activeMinutes: 65, trackingSource: "manual" });
  assert.equal(corrected.steps, 7500);
  assert.equal(corrected.distanceKm, 5.2);
  assert.equal(corrected.calories, 320);
  assert.equal(corrected.trackingSource, "motion");
  // Manual-only day is labelled manual.
  const manualOnly = mergeTrackedDay({}, { steps: 4000, trackingSource: "manual" });
  assert.equal(manualOnly.steps, 4000);
  assert.equal(manualOnly.trackingSource, "manual");
});

test("merge: legacy patch (no source) keeps exact-set behaviour, source untouched", () => {
  const existing = { steps: 8000, distanceKm: 5.6, trackingSource: "health_connect", maxSpeedKmh: 6 };
  const m = mergeTrackedDay(existing, { steps: 8200 });
  assert.equal(m.steps, 8200);
  assert.equal(m.distanceKm, 5.6);
  assert.equal(m.trackingSource, "health_connect");
  assert.equal(m.maxSpeedKmh, 6);
  // Water-only style patch: nothing tracked changes.
  assert.deepEqual(mergeTrackedDay(existing, {}), {
    steps: 8000, distanceKm: 5.6, calories: 0, activeMinutes: 0,
    avgSpeedKmh: 0, maxSpeedKmh: 6, trackingSource: "health_connect",
  });
});

test("API validation: tracking source enum and speed range are strict", () => {
  for (const source of TRACKING_SOURCES) {
    assert.equal(validateTrackingPatch({ trackingSource: source }), null, source);
    assert.equal(isAutoSource(source), source !== "manual");
  }
  assert.equal(validateTrackingPatch({}), null);
  assert.equal(validateTrackingPatch({ avgSpeedKmh: 4.8, maxSpeedKmh: 6.2, trackingSource: "gps" }), null);
  assert.match(validateTrackingPatch({ trackingSource: "fitbit" }), /trackingSource/);
  assert.match(validateTrackingPatch({ trackingSource: "GPS" }), /trackingSource/);
  assert.match(validateTrackingPatch({ avgSpeedKmh: -1 }), /avgSpeedKmh/);
  assert.match(validateTrackingPatch({ maxSpeedKmh: 61 }), /maxSpeedKmh/);
  assert.match(validateTrackingPatch({ avgSpeedKmh: "fast" }), /avgSpeedKmh/);
  assert.equal(normalizeTrackingSource(undefined), null);
  assert.equal(normalizeTrackingSource("bogus"), undefined);
});

test("wiring: route validates + merges, DB migration is idempotent, mapDay exposes fields", () => {
  const route = readFileSync(new URL("../app/api/activity/route.js", import.meta.url), "utf8");
  assert.match(route, /validateTrackingPatch\(body\)/);
  assert.match(route, /mergeTrackedDay\(existing/);
  assert.match(route, /avg_speed_kmh, max_speed_kmh, tracking_source/);
  const db = readFileSync(new URL("../lib/db.js", import.meta.url), "utf8");
  assert.match(db, /ADD COLUMN IF NOT EXISTS avg_speed_kmh/);
  assert.match(db, /ADD COLUMN IF NOT EXISTS max_speed_kmh/);
  assert.match(db, /ADD COLUMN IF NOT EXISTS tracking_source/);
  const schema = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  assert.match(schema, /tracking_source TEXT CHECK/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS tracking_source/);
  const server = readFileSync(new URL("../lib/server.js", import.meta.url), "utf8");
  assert.match(server, /avgSpeedKmh: Number\(row\.avg_speed_kmh/);
  assert.match(server, /trackingSource: row\.tracking_source/);
  // iOS PWA: permission-from-tap, GPS watch, honest background copy.
  const page = readFileSync(new URL("../app/app/page.js", import.meta.url), "utf8");
  assert.match(page, /DeviceMotionEvent\.requestPermission/);
  assert.match(page, /watchPosition/);
  assert.match(page, /iOS pauses tracking when the app is in the background/);
  assert.match(page, /visibilitychange/);
});
