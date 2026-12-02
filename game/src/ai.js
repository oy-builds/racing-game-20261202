// NEON APEX rival drivers: each AI car chases a lookahead point on the racing
// line, brakes for corners by curvature, and rubber-bands a little so the field
// stays close for a whole race instead of spreading out and dying.
import { TRACK_HALF } from './track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Drive `car` for one step. `playerProgress` is the player's total progress, so
 * the AI can ease off when it pulls too far ahead and push when it falls behind.
 */
export function driveAi(car, track, playerProgress, dt) {
  const look = 26 + Math.abs(car.speed) * 0.055;
  const targetIndex = (car.sample + Math.round(look)) % track.samples;
  const tx = track.centre[targetIndex][0];
  const ty = track.centre[targetIndex][1];

  // Aim at the point, but cut toward the inside of the coming corner.
  const aheadIndex = (car.sample + Math.round(look * 2.2)) % track.samples;
  const corner = track.curvature[aheadIndex];
  const turnSign = signedTurn(track, car.sample, Math.round(look * 2.2));
  const aimLat = clamp(-turnSign * corner * 900, -TRACK_HALF * 0.5, TRACK_HALF * 0.5);
  const h = track.heading[targetIndex];
  const ax = tx + -Math.sin(h) * aimLat;
  const ay = ty + Math.cos(h) * aimLat;

  const dx = ax - car.x;
  const dy = ay - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = clamp(diff * 2.2, -1, 1);

  // Corner speed: slow for tight bends, flat out on straights. Tight corners
  // cost more than gentle ones, so the car can actually make the hairpin.
  const cornerSpeed = 760 - Math.min(520, corner * 7000);
  let targetSpeed = cornerSpeed * (0.88 + car.skill * 0.12);

  // Stuck recovery: if the car has been crawling for over a second, reverse
  // briefly while steering back toward the centreline to unstick it.
  car.stuckTime = Math.abs(car.speed) < 60 ? (car.stuckTime ?? 0) + dt : 0;
  if (car.stuckTime > 1) {
    const lat = lateralOf(track, car);
    return { throttle: 0, brake: 0.8, steer: clamp(-lat * 0.04, -1, 1), handbrake: false };
  }

  // Rubber-band: stay within shouting distance of the player.
  const gap = playerProgress - car.totalProgress;
  if (gap > 900) targetSpeed *= 1.07;
  else if (gap < -1400) targetSpeed *= 0.93;
  targetSpeed = Math.min(targetSpeed, 745);

  const input = { throttle: 0, brake: 0, steer, handbrake: false };
  if (car.speed < targetSpeed) input.throttle = 1;
  else if (car.speed > targetSpeed + 40) input.brake = 0.7;

  // A wobble if the car is badly off line: lift and steer back.
  const lat = lateralOf(track, car);
  if (Math.abs(lat) > TRACK_HALF * 0.8) input.throttle = 0.4;
  return input;
}

/** Signed turn direction of the track `ahead` samples ahead (+1 = left turn). */
export function signedTurn(track, from, ahead) {
  const h0 = track.heading[from];
  const h1 = track.heading[(from + ahead) % track.samples];
  let d = h1 - h0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.sign(d) || 1;
}

function lateralOf(track, car) {
  const h = track.heading[car.sample];
  return -(car.x - track.centre[car.sample][0]) * Math.sin(h) + (car.y - track.centre[car.sample][1]) * Math.cos(h);
}

/** Autopilot for the screenshot scenes: same driver, no rubber-band. */
export function driveAutopilot(car, track) {
  return driveAi(car, track, car.totalProgress, 1 / 60);
}
