// NEON APEX car physics: arcade top-down handling with drift. Each car carries a
// forward speed and a sideways slip velocity; steering grips the front, the
// handbrake lets the tail step out, and the track edge scrubs speed off.
import { TRACK_HALF } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

export function makeCar(def) {
  return {
    name: def.name,
    color: def.color,
    accent: def.accent,
    isPlayer: !!def.isPlayer,
    skill: def.skill ?? 1,
    x: def.x ?? 0,
    y: def.y ?? 0,
    angle: def.angle ?? 0,
    // World velocity; forward speed and sideways slip are read off it each step.
    vx: 0,
    vy: 0,
    // Forward speed (world units / second) and sideways slip.
    speed: 0,
    slip: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    drifting: false,
    offTrack: false,
    sample: def.sample ?? 0,
    lap: 1,
    totalProgress: 0,
    finished: false,
    finishTime: null,
    bestLap: null,
    lapStart: 0,
    lapTimes: [],
    smoke: 0,
    scrape: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Advance one car by `dt` seconds. `track` supplies the edge; `input` holds
 * throttle/brake/steer/handbrake in [-1, 1] (steer) or [0, 1] (pedals).
 * Returns events the game turns into particles and sound.
 *
 * The car keeps a world velocity (vx, vy). Each step the pedals work on the
 * forward component, the steering yaws the car, and the tyres' grip pulls the
 * velocity back toward the heading: full grip aligns it in ~0.1 s, while the
 * handbrake loosens the grip so the tail steps out into a real drift.
 */
export function stepCar(car, track, input, dt) {
  const events = { drift: false, scrape: false, offTrack: false };
  const accel = 620;
  const brakeForce = 900;
  const drag = 0.00045;
  const maxReverse = 180;

  // Decompose the world velocity into forward and sideways speed.
  let fx = Math.cos(car.angle);
  let fy = Math.sin(car.angle);
  let vF = car.vx * fx + car.vy * fy;
  let vS = car.vx * -fy + car.vy * fx;

  // Pedals work on the forward component.
  if (input.throttle > 0) vF += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (vF > 20) vF -= brakeForce * input.brake * dt;
    else vF -= accel * 0.55 * input.brake * dt; // reverse
  }
  vF -= vF * Math.abs(vF) * drag * dt;
  vF = clamp(vF, -maxReverse, 760);
  car.vx = fx * vF + -fy * vS;
  car.vy = fy * vF + fx * vS;

  // Steering yaws the car; the rate grows with forward speed but never to
  // zero, or a slow car could never steer itself out of a wall.
  const speedFactor = clamp(0.35 + Math.abs(vF) / 350, 0, 1);
  const yawRate = 3.0 * speedFactor * (vF >= 0 ? 1 : -1) * (input.handbrake ? 1.15 : 1);
  const targetSteer = clamp(input.steer, -1, 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  car.angle += yawRate * car.steer * dt;

  // Re-decompose in the new frame: the yaw has swung some forward speed into
  // sideways speed. Grip then decays the sideways part — loosely with the
  // handbrake on (drift), tightly otherwise.
  fx = Math.cos(car.angle);
  fy = Math.sin(car.angle);
  const vF2 = car.vx * fx + car.vy * fy;
  const vS2 = car.vx * -fy + car.vy * fx;
  const grip = input.handbrake ? 2.6 : 8.5;
  const vS3 = vS2 * Math.exp(-grip * dt);
  car.vx = fx * vF2 + -fy * vS3;
  car.vy = fy * vF2 + fx * vS3;
  car.speed = vF2;
  car.slip = vS3;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  car.drifting = input.handbrake && Math.abs(car.speed) > 240 && Math.abs(car.slip) > 55;
  events.drift = car.drifting;

  // Track edge: push the car back inside and scrub speed; hard hits scrape.
  const near = nearestSampleForCar(track, car);
  car.sample = near.index;
  const lat = near.lateral;
  car.offTrack = Math.abs(lat) > TRACK_HALF - 6;
  events.offTrack = car.offTrack;
  if (Math.abs(lat) > TRACK_HALF - 10) {
    const over = Math.abs(lat) - (TRACK_HALF - 10);
    // Push back toward the centreline along the local normal.
    const h = track.heading[near.index];
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const sign = lat > 0 ? 1 : -1;
    car.x -= nx * sign * over;
    car.y -= ny * sign * over;
    // Scrape scrubs speed per second of contact, not per frame: a wall graze
    // costs pace, it does not stop the car dead.
    const factor = 1 - Math.min(0.3, 1.2 * dt);
    car.vx *= factor;
    car.vy *= factor;
    car.speed *= factor;
    if (Math.abs(car.speed) > 200) {
      car.scrape = 0.25;
      events.scrape = true;
    }
  }
  if (car.offTrack) {
    const factor = 1 - Math.min(0.6, 0.9 * dt);
    car.vx *= factor;
    car.vy *= factor;
    car.speed *= factor;
  }
  if (car.scrape > 0) car.scrape -= dt;
  return events;
}

/** Push overlapping cars apart so rivals cannot stack on one spot. */
export function resolveCarCollisions(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 44;
      if (dist >= minDist || dist === 0) continue;
      const push = (minDist - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      a.vx *= 0.985;
      a.vy *= 0.985;
      b.vx *= 0.985;
      b.vy *= 0.985;
    }
  }
}

/** Nearest centreline sample for a car, with its signed lateral offset. */
export function nearestSampleForCar(track, car) {
  const { centre, samples } = track;
  let best = car.sample;
  let bestDist = Infinity;
  const window = 20;
  for (let k = -window; k <= window; k += 1) {
    const i = (car.sample + k + samples) % samples;
    const dx = centre[i][0] - car.x;
    const dy = centre[i][1] - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  if (bestDist > TRACK_HALF * TRACK_HALF * 9) {
    for (let i = 0; i < samples; i += 1) {
      const dx = centre[i][0] - car.x;
      const dy = centre[i][1] - car.y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
  }
  const h = track.heading[best];
  const lateral = -(car.x - centre[best][0]) * Math.sin(h) + (car.y - centre[best][1]) * Math.cos(h);
  return { index: best, distance: Math.sqrt(bestDist), lateral };
}

/** Speed in km/h for the speedometer (1 world unit ~ 0.42 km/h at top speed). */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.42);
}
