// Pocket Pitch boot: canvas, input, the frame loop, and the click / R-key
// handling around the world's state machine. With a ?shot= parameter the
// staged scene is drawn frozen instead of playing live.

import { PLAY_AGAIN_RECT } from './config.js';
import { createWorld, updateWorld, startMatch, restartMatch } from './world.js';
import { drawGame } from './render.js';
import { Input } from './input.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const state = createWorld(Number.isFinite(seedParam) ? seedParam : 20261207);
const shot = params.get('shot');

if (shot !== null) {
  // Frozen staging: draw the scene once per animation frame, never update.
  applyShot(state, shot);
  const frozen = () => {
    drawGame(ctx, state);
    requestAnimationFrame(frozen);
  };
  requestAnimationFrame(frozen);
} else {
  const input = new Input(canvas);
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.033, Math.max(0.0005, (now - last) / 1000));
    last = now;
    const snap = input.snapshot();
    if (snap.restartPressed) {
      restartMatch(state);
    } else if (state.phase === 'title' && snap.clicked) {
      startMatch(state);
      // The kick-off click must not also start a shot charge or a lunge.
      snap.shootPressed = false;
      snap.passPressed = false;
    } else if (
      state.phase === 'fulltime' && snap.clicked &&
      snap.clickX >= PLAY_AGAIN_RECT.x && snap.clickX <= PLAY_AGAIN_RECT.x + PLAY_AGAIN_RECT.w &&
      snap.clickY >= PLAY_AGAIN_RECT.y && snap.clickY <= PLAY_AGAIN_RECT.y + PLAY_AGAIN_RECT.h
    ) {
      restartMatch(state);
    }
    updateWorld(state, dt, snap);
    drawGame(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

