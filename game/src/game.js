// NEON APEX race logic: screens (title, countdown, racing, finished), lap and
// position tracking, timing, particles and skid marks. Rendering lives in
// render.js; this file owns the state the race runs on.
import { buildTrack, gridSlot } from './track.js';
import { makeCar, stepCar, speedKmh, resolveCarCollisions } from './car.js';
import { driveAi } from './ai.js';

export const TOTAL_LAPS = 3;
export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_FINISH = 'finish';

const RACERS = [
  { name: 'YOU', color: '#19e3ff', accent: '#0a7fa8', isPlayer: true, skill: 1 },
  { name: 'NOVA', color: '#ff2e88', accent: '#8f0f4d', skill: 0.985 },
  { name: 'COMET', color: '#ffd23e', accent: '#8a6d05', skill: 0.965 },
  { name: 'PULSE', color: '#3dff7a', accent: '#0d7a33', skill: 0.945 },
];

export function createRace(audio) {
  const track = buildTrack();
  const race = {
    track,
    audio,
    screen: SCREEN_TITLE,
    cars: [],
    player: null,
    raceTime: 0,
    countdown: 0,
    countdownStep: -1,
    message: '',
    messageUntil: 0,
    particles: [],
    skidMarks: [],
    camera: { x: 0, y: 0 },
    finishedOrder: [],
    paused: false,
    muted: false,
    seed: 1337,
  };
  resetGrid(race);
  return race;
}

export function resetGrid(race) {
  race.cars = RACERS.map((def, i) => {
    const slot = gridSlot(race.track, Math.floor(i / 2), i % 2);
    const car = makeCar({ ...def, x: slot.x, y: slot.y, angle: slot.angle, sample: slot.sample });
    return car;
  });
  race.player = race.cars[0];
  race.raceTime = 0;
  race.countdown = 0;
  race.countdownStep = -1;
  race.message = '';
  race.finishedOrder = [];
  race.particles = [];
  race.skidMarks = [];
  race.screen = SCREEN_TITLE;
  const start = race.track.centre[0];
  race.camera.x = start[0];
  race.camera.y = start[1];
}

export function startCountdown(race) {
  race.screen = SCREEN_COUNTDOWN;
  race.countdown = 3.2;
  race.countdownStep = 4;
  for (const car of race.cars) {
    car.speed = 0;
    car.slip = 0;
    car.vx = 0;
    car.vy = 0;
    car.lap = 1;
    car.totalProgress = 0;
    car.finished = false;
    car.finishTime = null;
    car.bestLap = null;
    car.lapStart = 0;
    car.lapTimes = [];
  }
  race.raceTime = 0;
  race.audio.unlock();
}

function wrapDelta(next, prev, samples) {
  let d = next - prev;
  if (d > samples / 2) d -= samples;
  if (d < -samples / 2) d += samples;
  return d;
}

/** Advance the race one fixed step. `input` is the player's control state. */
export function stepRace(race, input, dt) {
  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdown -= dt;
    const step = Math.ceil(race.countdown);
    if (step !== race.countdownStep && step >= 0) {
      race.countdownStep = step;
      race.audio.countdownBeep(step === 0);
    }
    if (race.countdown <= 0) {
      race.screen = SCREEN_RACE;
      race.raceTime = 0;
      for (const car of race.cars) car.lapStart = 0;
      race.audio.countdownBeep(true);
    }
    return;
  }
  if (race.screen !== SCREEN_RACE) return;

  race.raceTime += dt;
  const player = race.player;

  for (const car of race.cars) {
    const control = car.isPlayer ? input : driveAi(car, race.track, player.totalProgress, dt);
    const prevSample = car.sample;
    const events = stepCar(car, race.track, control, dt);
    const d = wrapDelta(car.sample, prevSample, race.track.samples);
    car.totalProgress += d;
    if (car.totalProgress < 0) car.totalProgress = 0;

    // Lap counting: each full loop of the centreline is one lap.
    const lapNow = Math.floor(car.totalProgress / race.track.samples) + 1;
    if (lapNow > car.lap && !car.finished) {
      const lapTime = race.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = race.raceTime;
      car.lap = lapNow;
      if (car.isPlayer) {
        if (car.lap > TOTAL_LAPS) {
          finishCar(race, car);
        } else {
          race.audio.lapBeep();
          race.message = car.lap === TOTAL_LAPS ? 'FINAL LAP' : `LAP ${car.lap} / ${TOTAL_LAPS}`;
          race.messageUntil = race.raceTime + 1.6;
        }
      } else if (car.lap > TOTAL_LAPS) {
        finishCar(race, car);
      }
    }
    if (events.drift) spawnDrift(race, car);
    if (events.offTrack && Math.abs(car.speed) > 120) spawnDust(race, car);
    if (events.scrape) spawnSparks(race, car);
  }
  // Rivals are solid: bump them apart instead of letting them stack.
  resolveCarCollisions(race.cars);

  // Positions by total progress (finished cars keep their finish order).
  const ranked = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  race.ranked = ranked;
  const playerPos = ranked.indexOf(player) + 1;
  race.playerPosition = playerPos;

  // Camera follows the player, eased.
  const tx = player.x + Math.cos(player.angle) * 90;
  const ty = player.y + Math.sin(player.angle) * 90;
  race.camera.x += (tx - race.camera.x) * Math.min(1, dt * 4);
  race.camera.y += (ty - race.camera.y) * Math.min(1, dt * 4);

  updateParticles(race, dt);
  race.audio.update(player.speed, player.drifting, player.offTrack);

  if (race.finishedOrder.length === race.cars.length) {
    race.screen = SCREEN_FINISH;
    race.audio.finishJingle();
  } else if (player.finished && race.raceTime - player.finishTime > 6 && race.finishedOrder.length >= 2) {
    race.screen = SCREEN_FINISH;
  }
}

function finishCar(race, car) {
  car.finished = true;
  car.finishTime = race.raceTime;
  race.finishedOrder.push(car);
  if (car.isPlayer) {
    race.message = 'FINISH';
    race.messageUntil = race.raceTime + 3;
  }
}

function spawnDrift(race, car) {
  const backX = car.x - Math.cos(car.angle) * 20;
  const backY = car.y - Math.sin(car.angle) * 20;
  race.particles.push({
    x: backX, y: backY, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
    life: 0.7, maxLife: 0.7, size: 14, kind: 'smoke',
  });
  race.skidMarks.push({ x: backX, y: backY, angle: car.angle, life: 5 });
  if (race.skidMarks.length > 400) race.skidMarks.splice(0, race.skidMarks.length - 400);
}

function spawnDust(race, car) {
  race.particles.push({
    x: car.x, y: car.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
    life: 0.5, maxLife: 0.5, size: 10, kind: 'dust',
  });
}

function spawnSparks(race, car) {
  for (let i = 0; i < 4; i += 1) {
    race.particles.push({
      x: car.x, y: car.y,
      vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220,
      life: 0.35, maxLife: 0.35, size: 3, kind: 'spark',
    });
  }
}

function updateParticles(race, dt) {
  for (let i = race.particles.length - 1; i >= 0; i -= 1) {
    const p = race.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  for (let i = race.skidMarks.length - 1; i >= 0; i -= 1) {
    race.skidMarks[i].life -= dt;
    if (race.skidMarks[i].life <= 0) race.skidMarks.splice(i, 1);
  }
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function playerPosition(race) {
  return race.playerPosition ?? 1;
}

export { speedKmh };
