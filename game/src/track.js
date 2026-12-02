// NEON APEX track: a closed neon street circuit built from a Catmull-Rom spline
// through hand-placed control points. The loop has a long start straight, a tight
// hairpin, an S-curve section and a sweeping final corner, so every lap rewards
// braking early and carrying speed out of the last turn.
export const TRACK_WIDTH = 116;
export const TRACK_HALF = TRACK_WIDTH / 2;

// Control points of the "lightning loop" (world units, y grows downward).
const CONTROL_POINTS = [
  [300, 1150], [760, 1150], [1180, 1120], [1560, 1000], [1830, 780],
  [1980, 520], [1930, 280], [1680, 150], [1380, 210], [1230, 430],
  [1050, 620], [820, 700], [620, 560], [520, 330], [430, 520],
  [300, 820], [220, 1000],
];

// Deterministic PRNG (mulberry32) so decorations and shot scenes are stable.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sample a Catmull-Rom spline through `points` (closed loop) at `count` samples. */
export function sampleClosedSpline(points, count) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * n;
    const seg = Math.floor(t) % n;
    const u = t - Math.floor(t);
    const p0 = points[(seg - 1 + n) % n];
    const p1 = points[seg];
    const p2 = points[(seg + 1) % n];
    const p3 = points[(seg + 2) % n];
    const u2 = u * u;
    const u3 = u2 * u;
    out.push([
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
    ]);
  }
  return out;
}

/** Build the track: sampled centreline, per-sample heading, curvature and bounds. */
export function buildTrack() {
  const samples = 720;
  const centre = sampleClosedSpline(CONTROL_POINTS, samples);
  const heading = [];
  const curvature = [];
  let length = 0;
  for (let i = 0; i < samples; i += 1) {
    const a = centre[i];
    const b = centre[(i + 1) % samples];
    const c = centre[(i - 1 + samples) % samples];
    heading.push(Math.atan2(b[1] - c[1], b[0] - c[0]));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    length += Math.hypot(dx, dy);
  }
  for (let i = 0; i < samples; i += 1) {
    const h0 = heading[(i - 4 + samples) % samples];
    const h1 = heading[(i + 4) % samples];
    let d = h1 - h0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    curvature.push(Math.abs(d));
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of centre) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const bounds = {
    x: minX - TRACK_HALF - 260,
    y: minY - TRACK_HALF - 260,
    width: maxX - minX + (TRACK_HALF + 260) * 2,
    height: maxY - minY + (TRACK_HALF + 260) * 2,
  };
  return { samples, centre, heading, curvature, length, bounds };
}

/** Start-grid slot: two cars per row, staggered behind the start line. */
export function gridSlot(track, row, side) {
  const back = 46 + row * 64;
  const i = (track.samples - Math.round(back / (track.length / track.samples)) + track.samples) % track.samples;
  const h = track.heading[i];
  // Keep the whole car inside the asphalt: half-width 12 plus the offset.
  const lat = side === 0 ? -TRACK_HALF * 0.38 : TRACK_HALF * 0.38;
  return {
    x: track.centre[i][0] - Math.sin(h) * lat,
    y: track.centre[i][1] + Math.cos(h) * lat,
    angle: h,
    sample: i,
  };
}
