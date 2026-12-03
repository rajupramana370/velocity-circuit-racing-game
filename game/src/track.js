// The circuit: a closed Catmull-Rom spline through the control points, sampled into a dense
// centreline, with distance-to-track queries, checkpoint fractions and the start line.
// Every car (player and AI) and the lap logic share these helpers, so the racing line, the
// off-track check and the lap counter can never disagree about where the road is.
import { TRACK, TRACK_POINTS } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample the closed spline into `count` evenly spaced centreline points with headings. */
export function sampleCentreline(points, count) {
  const raw = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const steps = Math.max(4, Math.round(count / n));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Re-sample by arc length so fractions along the loop mean distance, not control points.
  const cum = [0];
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cum[raw.length];
  const out = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (i / count) * total;
    while (seg < raw.length - 1 && cum[seg + 1] < target) seg += 1;
    const a = raw[seg % raw.length];
    const b = raw[(seg + 1) % raw.length];
    const span = Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const f = (target - cum[seg]) / span;
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const nx = raw[(seg + 2) % raw.length];
    const px = raw[(seg - 1 + raw.length) % raw.length];
    out.push({ x, y, angle: Math.atan2(nx.y - px.y, nx.x - px.x), fraction: i / count });
  }
  return { points: out, length: total };
}

export const CENTRELINE = sampleCentreline(TRACK_POINTS, TRACK.samples);

/** Index of the centreline sample nearest to (x, y); the track is small, so a linear scan is fine. */
export function nearestSample(x, y) {
  let best = 0;
  let bestD = Infinity;
  const pts = CENTRELINE.points;
  for (let i = 0; i < pts.length; i += 1) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, distance: Math.sqrt(bestD), fraction: best / pts.length };
}

/** True when (x, y) is on the asphalt (inside half the track width, plus a small margin). */
export function isOnTrack(x, y) {
  return nearestSample(x, y).distance <= TRACK.width / 2 + 4;
}

/** Centreline point at a loop fraction, plus a lateral offset (positive = left of travel). */
export function pointAt(fraction, lateral = 0) {
  const pts = CENTRELINE.points;
  const wrapped = ((fraction % 1) + 1) % 1;
  const p = pts[Math.floor(wrapped * pts.length) % pts.length];
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  return { x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle };
}

/** Curvature ahead of a fraction: 0 on a straight, up to ~1 in the hairpin. Used by AI braking. */
export function curvatureAt(fraction, ahead = 0.03) {
  const a = pointAt(fraction).angle;
  const b = pointAt(fraction + ahead).angle;
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) / ahead;
}

/** Checkpoint fractions, evenly spaced, so a lap only counts after the full circuit is driven. */
export function checkpointFractions() {
  const out = [];
  for (let i = 0; i < TRACK.checkpoints; i += 1) out.push((i + 0.5) / TRACK.checkpoints);
  return out;
}
