// NEON APEX bootstrap: canvas setup, keyboard + mouse input, the fixed-step
// game loop, and the ?shot= scene hook the screenshots use.
import { createRace, startCountdown, stepRace, resetGrid, SCREEN_TITLE, SCREEN_RACE, SCREEN_FINISH } from './game.js';
import { buildCity, renderRace } from './render.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = makeAudio();
const race = createRace(audio);
const city = buildCity(race.track);

const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const keys = new Set();
let frozen = false;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  race.viewWidth = w;
  race.viewHeight = h;
}
window.addEventListener('resize', resize);
resize();

function readInput() {
  input.throttle = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
  input.brake = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
  input.steer = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  input.handbrake = keys.has('Space');
}

function startRace() {
  audio.unlock();
  if (race.screen === SCREEN_TITLE || race.screen === SCREEN_FINISH) {
    resetGrid(race);
    startCountdown(race);
  }
}

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  audio.unlock();
  if (event.code === 'Enter') {
    startRace();
    return;
  }
  if (event.code === 'KeyR') {
    resetGrid(race);
    startCountdown(race);
    return;
  }
  if (event.code === 'KeyM') {
    race.muted = !race.muted;
    audio.setMuted(race.muted);
    return;
  }
  keys.add(event.code);
  readInput();
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  readInput();
});
canvas.addEventListener('mousedown', (event) => {
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const w = race.viewWidth;
  const h = race.viewHeight;
  if (race.screen === SCREEN_TITLE && x > w / 2 - 130 && x < w / 2 + 130 && y > h * 0.58 && y < h * 0.58 + 64) {
    startRace();
  } else if (race.screen === SCREEN_FINISH && x > w / 2 - 130 && x < w / 2 + 130 && y > h * 0.16 + 300 && y < h * 0.16 + 356) {
    startRace();
  }
});

// Debug / test handle: the play-test reads the live state through this.
window.NEONAPEX = { race, input, startRace };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  frozen = applyShot(race, shot);
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
function frame(now) {
  // A screenshot scene renders exactly once and stops: no per-frame jitter
  // from the speed shake, so the captured frame is the same every time.
  if (frozen) {
    renderRace(ctx, race, city, race.viewWidth, race.viewHeight);
    return;
  }
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!race.paused) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard < 5) {
      stepRace(race, input, STEP);
      accumulator -= STEP;
      guard += 1;
    }
    if (guard === 5) accumulator = 0;
  }
  renderRace(ctx, race, city, race.viewWidth, race.viewHeight);
}
requestAnimationFrame(frame);
