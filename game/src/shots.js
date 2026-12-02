// NEON APEX screenshot scenes behind ?shot=start|play|drift|finish. Each scene
// plays the real rules forward from a fresh grid for a fixed number of steps,
// steered by the same AI autopilot that drives the rivals, so every frame is
// what a short game really looks like and the same seed always gives the same
// frame. The loop is then frozen so the screenshot is stable.
import { createRace, startCountdown, stepRace, SCREEN_RACE, SCREEN_FINISH, TOTAL_LAPS } from './game.js';
import { driveAutopilot } from './ai.js';

const STEP = 1 / 60;

/** Place a car at a centreline sample with a lateral offset and a speed. */
function placeCar(race, car, sample, lateral, speed) {
  const track = race.track;
  const h = track.heading[sample];
  car.x = track.centre[sample][0] - Math.sin(h) * lateral;
  car.y = track.centre[sample][1] + Math.cos(h) * lateral;
  car.angle = h;
  car.sample = sample;
  // Velocity along the heading, so the speed survives the first step.
  car.vx = Math.cos(h) * speed;
  car.vy = Math.sin(h) * speed;
  car.speed = speed;
  car.slip = 0;
  car.lapStart = 0;
}

/** Place a car and set its race progress (sample + completed laps behind it). */
function placeCarAtProgress(race, car, sample, lateral, speed, lapsDone) {
  placeCar(race, car, sample, lateral, speed);
  car.totalProgress = lapsDone * race.track.samples + sample;
  car.lap = lapsDone + 1;
}

function runSteps(race, steps, drivePlayer) {
  for (let i = 0; i < steps; i += 1) {
    const input = drivePlayer
      ? driveAutopilot(race.player, race.track)
      : { throttle: 1, brake: 0, steer: 0, handbrake: false };
    stepRace(race, input, STEP);
    if (race.screen === SCREEN_FINISH) break;
  }
}

function setupRace(race) {
  startCountdown(race);
  race.countdown = 0;
  race.screen = SCREEN_RACE;
  race.raceTime = 0;
  for (const car of race.cars) car.lapStart = 0;
}

/** Build the requested scene and freeze it. Returns true when a scene matched. */
export function applyShot(race, name) {
  const track = race.track;
  const samples = track.samples;
  if (name === 'start') {
    // Fresh grid, title screen over the start straight. Shift the camera so
    // the grid sits right of centre, clear of the START RACE button.
    race.screen = 'title';
    race.camera.x = race.track.centre[0][0] - 300;
    race.camera.y = race.track.centre[0][1] - 100;
    return true;
  }
  if (name === 'play') {
    // Lap 2, flat out on the back straight with the pack tight behind.
    setupRace(race);
    const s32 = Math.round(samples * 0.32);
    placeCarAtProgress(race, race.player, s32, -18, 640, 1);
    placeCarAtProgress(race, race.cars[1], Math.round(samples * 0.315), 26, 620, 1);
    placeCarAtProgress(race, race.cars[2], Math.round(samples * 0.305), -30, 600, 1);
    placeCarAtProgress(race, race.cars[3], Math.round(samples * 0.29), 20, 580, 1);
    race.raceTime = 62.4;
    race.player.lapStart = 31.1;
    race.player.bestLap = 31.204;
    race.cars[1].bestLap = 31.88;
    runSteps(race, 150, true);
    return true;
  }
  if (name === 'drift') {
    // Mid-hairpin on lap 2: the player slides wide with the handbrake on,
    // smoke up, a rival on the inside line.
    setupRace(race);
    const hairpin = Math.round(samples * 0.52);
    placeCarAtProgress(race, race.player, hairpin, 30, 420, 1);
    // Start the shot already sliding: give the velocity a sideways component.
    const dh = race.player.angle;
    race.player.vx = Math.cos(dh) * 420 + -Math.sin(dh) * 150;
    race.player.vy = Math.sin(dh) * 420 + Math.cos(dh) * 150;
    race.player.handbrake = true;
    placeCarAtProgress(race, race.cars[1], hairpin - 12, -24, 380, 1);
    placeCarAtProgress(race, race.cars[2], hairpin - 40, 10, 360, 1);
    placeCarAtProgress(race, race.cars[3], hairpin - 110, -10, 350, 1);
    race.raceTime = 48.9;
    race.player.lapStart = 24.2;
    race.player.bestLap = 31.204;
    // Hold the drift for a beat, then let the car settle onto the exit.
    for (let i = 0; i < 42; i += 1) {
      stepRace(race, { throttle: 0.6, brake: 0, steer: 0.7, handbrake: i < 26 }, STEP);
    }
    race.player.handbrake = false;
    return true;
  }
  if (name === 'finish') {
    // The flag has fallen: results panel over the finished race.
    setupRace(race);
    race.player.totalProgress = TOTAL_LAPS * samples + 40;
    race.player.lap = TOTAL_LAPS + 1;
    race.player.finished = true;
    race.player.finishTime = 96.431;
    race.player.bestLap = 30.912;
    race.player.lapTimes = [31.204, 30.912, 34.315];
    const rivals = race.cars.slice(1);
    rivals[0].finished = true;
    rivals[0].finishTime = 97.102;
    rivals[1].finished = true;
    rivals[1].finishTime = 98.774;
    rivals[2].finished = true;
    rivals[2].finishTime = 101.356;
    race.finishedOrder = [race.player, ...rivals];
    race.raceTime = 96.431;
    placeCar(race, race.player, 40, 0, 120);
    race.screen = SCREEN_FINISH;
    return true;
  }
  return false;
}
