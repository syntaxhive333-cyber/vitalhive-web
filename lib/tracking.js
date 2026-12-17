// Automatic activity tracking — pure, shared logic (iOS PWA client, API
// merge/validation, tests). No browser or DB access in here.
//
// Merge contract (POST /api/activity) — clients always send DAY TOTALS for
// the date, never deltas, so re-sending the same totals is idempotent:
//  - trackingSource is an AUTO source (health_connect | pedometer | gps |
//    motion): steps / distanceKm / calories / activeMinutes merge with
//    max(existing, incoming). Android background sync, iOS foreground
//    tracking and a manual entry can therefore never double-count, and a
//    device that was closed (lower total) can never regress the day.
//  - trackingSource "manual": provided totals are set exactly (a correction
//    may lower them), but an existing auto source label is kept — the day
//    was still auto-tracked; the next auto sync max()-merges again.
//  - No trackingSource (legacy clients, water/sleep-only patches): provided
//    totals are set exactly, as before; source/speeds are left untouched
//    unless speeds are explicitly provided.
//  - Speeds: avgSpeedKmh takes the latest provided value (> 0); maxSpeedKmh
//    keeps max(existing, incoming max, incoming avg) so a peak is never lost
//    and avg can never exceed max.
//  - trackingSource becomes the latest AUTO source that reported.

export const TRACKING_SOURCES = ["health_connect", "pedometer", "gps", "motion", "manual"];
export const AUTO_SOURCES = ["health_connect", "pedometer", "gps", "motion"];

export const isAutoSource = (s) => AUTO_SOURCES.includes(s);

/** Returns the source if valid, null if absent, undefined if invalid. */
export function normalizeTrackingSource(value) {
  if (value === undefined || value === null || value === "") return null;
  return TRACKING_SOURCES.includes(value) ? value : undefined;
}

const MAX_SPEED_KMH = 60; // faster than any walk/run this app tracks

/**
 * Validate the tracking fields of an activity patch.
 * Returns an error string, or null when valid. Legacy numeric fields keep
 * their historical clamp behaviour in the route; tracking fields are strict
 * so a buggy client fails loudly instead of storing nonsense speeds.
 */
export function validateTrackingPatch(body = {}) {
  if (normalizeTrackingSource(body.trackingSource) === undefined) {
    return `trackingSource must be one of: ${TRACKING_SOURCES.join(", ")}.`;
  }
  for (const key of ["avgSpeedKmh", "maxSpeedKmh"]) {
    const v = body[key];
    if (v === undefined || v === null) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > MAX_SPEED_KMH) {
      return `${key} must be a number between 0 and ${MAX_SPEED_KMH}.`;
    }
  }
  return null;
}

const round2 = (n) => Math.round(n * 100) / 100;
const finiteOr = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Merge an incoming activity patch into the stored day (both camelCase).
 * Only the tracked totals + speeds + source are handled here; water, sleep,
 * mood, weight and workouts keep the route's partial-merge behaviour.
 * `incoming` values must already be range-clamped by the caller.
 */
export function mergeTrackedDay(existing = {}, incoming = {}) {
  const source = normalizeTrackingSource(incoming.trackingSource);
  const auto = isAutoSource(source);
  const out = {};
  for (const key of ["steps", "distanceKm", "calories", "activeMinutes"]) {
    const prev = finiteOr(existing[key], 0);
    if (incoming[key] === undefined || incoming[key] === null) out[key] = prev;
    else if (auto) out[key] = Math.max(prev, finiteOr(incoming[key], prev));
    else out[key] = finiteOr(incoming[key], prev); // manual correction / legacy: exact
  }
  const prevAvg = finiteOr(existing.avgSpeedKmh, 0);
  const prevMax = finiteOr(existing.maxSpeedKmh, 0);
  const inAvg = incoming.avgSpeedKmh == null ? null : finiteOr(incoming.avgSpeedKmh, null);
  const inMax = incoming.maxSpeedKmh == null ? null : finiteOr(incoming.maxSpeedKmh, null);
  out.avgSpeedKmh = round2(inAvg !== null && inAvg > 0 ? inAvg : prevAvg);
  out.maxSpeedKmh = round2(Math.max(prevMax, inMax || 0, inAvg || 0, out.avgSpeedKmh));
  if (auto) out.trackingSource = source; // latest auto source wins the label
  else if (source === "manual") {
    out.trackingSource = isAutoSource(existing.trackingSource) ? existing.trackingSource : "manual";
  } else out.trackingSource = existing.trackingSource ?? null;
  return out;
}

/* ---------------- stride / distance / speed / calories ---------------- */

/** Stride length in metres: ~0.415 × height, else a 0.75 m default. */
export function strideLengthM(heightCm) {
  const h = Number(heightCm);
  if (!Number.isFinite(h) || h < 80 || h > 250) return 0.75;
  return Math.min(1.1, Math.max(0.4, (h / 100) * 0.415));
}

export function distanceKmForSteps(steps, heightCm) {
  return (Math.max(0, finiteOr(steps, 0)) * strideLengthM(heightCm)) / 1000;
}

/** Current speed from step cadence (steps per minute). */
export function cadenceSpeedKmh(stepsPerMinute, heightCm) {
  const spm = finiteOr(stepsPerMinute, 0);
  if (spm <= 0) return 0;
  return (spm * strideLengthM(heightCm) * 60) / 1000;
}

/** Cadence from recent step timestamps (ms). 0 when too few / too old. */
export function cadenceFromStepTimes(stepTimesMs, nowMs) {
  const recent = (stepTimesMs || []).filter((t) => nowMs - t <= 15000);
  if (recent.length < 3) return 0;
  const spanMin = (recent[recent.length - 1] - recent[0]) / 60000;
  if (spanMin <= 0) return 0;
  // If the last step was a while ago the user has stopped — report 0.
  if (nowMs - recent[recent.length - 1] > 4000) return 0;
  return (recent.length - 1) / spanMin;
}

/** Rough walking burn estimate: ~0.04 kcal/step at 70 kg, weight-scaled. */
export function caloriesForSteps(steps, weightKg) {
  const w = Number(weightKg);
  const scale = Number.isFinite(w) && w >= 20 && w <= 400 ? w / 70 : 1;
  return Math.round(Math.max(0, finiteOr(steps, 0)) * 0.04 * scale);
}

/* ---------------- GPS helpers ---------------- */

export function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Decide whether a GPS segment counts toward distance. Rejects poor
 * accuracy, stationary jitter, and impossible jumps (teleports / spikes).
 * Points: {lat, lon, t (ms), accuracy (m)}.
 * Returns {meters, speedKmh} — meters 0 when rejected.
 */
export function gpsSegment(prev, next) {
  if (!prev || !next) return { meters: 0, speedKmh: 0 };
  const dtS = (next.t - prev.t) / 1000;
  if (dtS <= 0) return { meters: 0, speedKmh: 0 };
  if ((next.accuracy ?? 0) > 50 || (prev.accuracy ?? 0) > 50) return { meters: 0, speedKmh: 0 };
  const meters = haversineMeters(prev, next);
  const speedKmh = (meters / dtS) * 3.6;
  if (speedKmh > 43.2) return { meters: 0, speedKmh: 0 }; // > 12 m/s: not walking/running
  // Jitter floor: ignore movement smaller than the fix uncertainty.
  const jitterFloor = Math.max(3, Math.min(prev.accuracy || 0, next.accuracy || 0) * 0.5);
  if (meters < jitterFloor) return { meters: 0, speedKmh: 0 };
  return { meters, speedKmh };
}

/* ---------------- step detection (pure) ---------------- */

/**
 * Peak-detection step counter over accelerometer samples.
 *
 * Method: magnitude |a| (orientation-independent) → slow baseline EMA
 * removes gravity (~9.81 m/s²) → fast smoothing EMA → a step is a confirmed
 * peak of the dynamic signal: amplitude between `threshold` and
 * `maxAmplitude` (above that it is shaking, not walking), at least
 * `refractoryMs` after the previous step, confirmed when the signal falls
 * back below half the threshold.
 *
 * push({x, y, z, t}) or push({magnitude, t}); t in ms.
 * Returns true when that sample confirmed a step.
 */
export function createStepDetector(options = {}) {
  const threshold = options.threshold ?? 0.9; // m/s² above gravity baseline
  const maxAmplitude = options.maxAmplitude ?? 7; // shake rejection ceiling (smoothed)
  const maxRawAmplitude = options.maxRawAmplitude ?? 9; // shake ceiling (raw, pre-smoothing)
  const refractoryMs = options.refractoryMs ?? 300;
  let baseline = null; // slow EMA of magnitude (≈ gravity)
  let smoothed = null; // fast EMA of magnitude
  let lastT = null;
  let candidatePeak = 0;
  let candidateRawPeak = 0;
  let candidatePeakT = 0;
  let lastStepT = -Infinity;
  let steps = 0;
  const stepTimes = [];

  function push(sample) {
    const t = finiteOr(sample?.t, NaN);
    if (!Number.isFinite(t)) return false;
    let magnitude = finiteOr(sample?.magnitude, NaN);
    if (!Number.isFinite(magnitude)) {
      const { x, y, z } = sample || {};
      if (![x, y, z].every((v) => Number.isFinite(Number(v)))) return false;
      magnitude = Math.hypot(Number(x), Number(y), Number(z));
    }
    if (baseline === null) {
      baseline = magnitude;
      smoothed = magnitude;
      lastT = t;
      return false;
    }
    const dt = Math.min(1000, Math.max(1, t - lastT));
    lastT = t;
    // Time-based EMAs so behaviour is sample-rate independent.
    const alphaSlow = 1 - Math.exp(-dt / 1200);
    const alphaFast = 1 - Math.exp(-dt / 50);
    baseline += alphaSlow * (magnitude - baseline);
    smoothed += alphaFast * (magnitude - smoothed);
    const dynamic = smoothed - baseline;

    if (dynamic > candidatePeak) {
      candidatePeak = dynamic;
      candidatePeakT = t;
    }
    if (candidatePeak > 0) {
      candidateRawPeak = Math.max(candidateRawPeak, magnitude - baseline);
    }
    if (candidatePeak > threshold && dynamic < threshold * 0.5) {
      const peak = candidatePeak;
      const rawPeak = candidateRawPeak;
      const peakT = candidatePeakT;
      candidatePeak = 0;
      candidateRawPeak = 0;
      if (peak <= maxAmplitude && rawPeak <= maxRawAmplitude && peakT - lastStepT >= refractoryMs) {
        lastStepT = peakT;
        steps += 1;
        stepTimes.push(peakT);
        return true;
      }
    }
    if (dynamic < 0) { candidatePeak = 0; candidateRawPeak = 0; }
    return false;
  }

  return {
    push,
    get steps() { return steps; },
    get stepTimes() { return [...stepTimes]; },
    reset() {
      baseline = null; smoothed = null; lastT = null;
      candidatePeak = 0; candidateRawPeak = 0; candidatePeakT = 0; lastStepT = -Infinity;
      steps = 0; stepTimes.length = 0;
    },
  };
}

/** Convenience: count steps in a whole synthetic/recorded series. */
export function detectSteps(samples, options) {
  const detector = createStepDetector(options);
  for (const s of samples || []) detector.push(s);
  return { steps: detector.steps, stepTimes: detector.stepTimes };
}
