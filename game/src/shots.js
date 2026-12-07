// Deterministic screenshot staging: with a ?shot= parameter the game sets
// up one frozen scene instead of live play, so captures are reproducible
// (a ?seed= parameter makes the staging seed explicit).

import { PITCH, CENTRE, GOAL, PLAYER_R, BALL_R, MATCH_SECONDS } from './config.js';
import { resetKickoff, spawnParticles, teamPlayers, keeperOf } from './world.js';

function place(p, x, y, face, speed = 0) {
  p.x = x; p.y = y; p.face = face;
  p.vx = Math.cos(face) * speed;
  p.vy = Math.sin(face) * speed;
  p.speedNow = speed;
}

function dribbleSpot(state, carrier) {
  const gap = PLAYER_R + BALL_R + 5;
  state.ball.owner = carrier;
  state.ball.x = carrier.x + Math.cos(carrier.face) * gap;
  state.ball.y = carrier.y + Math.sin(carrier.face) * gap;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0;
}

export function applyShot(state, name) {
  resetKickoff(state, 'you');
  state.time = 0.6;
  const you = teamPlayers(state, 'you');
  const cpu = teamPlayers(state, 'cpu');

  if (name === 'play') {
    state.phase = 'play';
    state.score.you = 1;
    state.clock = 83; // 1:23
    state.elapsed = MATCH_SECONDS - 83;
    const winger = you[4];
    const face = Math.atan2(CENTRE.y - 178, PITCH.x + PITCH.w - 872);
    place(winger, 872, 178, face, 150);
    dribbleSpot(state, winger);
    state.controlled = winger;
    state.charging = true;
    state.charge = 0.55;
    const d1 = cpu[1];
    const d2 = cpu[2];
    place(d1, 958, 238, Math.atan2(178 - 238, 872 - 958), 165);
    place(d2, 998, 128, Math.atan2(178 - 128, 872 - 998), 165);
    place(keeperOf(state, 'cpu'), PITCH.x + PITCH.w - 22, 318, Math.PI);
    place(cpu[3], 760, 430, Math.PI, 60);
    place(you[3], 700, 300, 0, 80);
    return;
  }

  if (name === 'goal') {
    state.phase = 'goal';
    state.score.you = 2;
    state.clock = 47; // 0:47
    state.elapsed = MATCH_SECONDS - 47;
    state.goalT = 1.15;
    state.bannerTeam = 'you';
    state.conceding = 'cpu';
    const { ball } = state;
    ball.owner = null;
    ball.x = PITCH.x + PITCH.w + GOAL.depth * 0.55;
    ball.y = 344;
    ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
    state.fx.rippleT = 0.85;
    state.fx.rippleSide = 'right';
    state.fx.scorePopT = 0.4;
    state.fx.shake = 0.14;
    spawnParticles(state, PITCH.x + PITCH.w - 6, 344, '#60a5fa', 22, 250);
    spawnParticles(state, PITCH.x + PITCH.w - 6, 344, '#f8fafc', 12, 160);
    place(you[4], 1086, 322, 0.3, 40);
    place(you[3], 950, 420, 0.2, 30);
    place(cpu[1], 1010, 250, 2.6, 0);
    place(keeperOf(state, 'cpu'), PITCH.x + PITCH.w - 30, 420, Math.PI, 0);
    keeperOf(state, 'cpu').diveT = 0.3;
    keeperOf(state, 'cpu').diveDir = 1;
    return;
  }

  if (name === 'end') {
    state.phase = 'fulltime';
    state.score.you = 2;
    state.score.cpu = 1;
    state.clock = 0;
    state.elapsed = MATCH_SECONDS;
    return;
  }

  // 'start' (and any unknown name): title overlay over the kickoff formation.
  state.phase = 'title';
  state.score.you = 0;
  state.score.cpu = 0;
  state.clock = MATCH_SECONDS;
  state.elapsed = 0;
}

