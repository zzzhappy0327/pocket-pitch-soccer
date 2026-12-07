// Pocket Pitch world: entities, ball physics, player and keeper AI, and the
// match state machine (title -> play -> goal celebration -> full time).
// Pure logic — no DOM access at import time, so Node can load this module.

import {
  PITCH, CENTRE, GOAL, PLAYER_R, BALL_R,
  MATCH_SECONDS, GOAL_CELEBRATION_SECONDS, TUNE,
} from './config.js';
import { makeRng, range, pick, chance } from './random.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const otherTeam = (t) => (t === 'you' ? 'cpu' : 'you');
/** +1 when the team attacks the right goal, -1 for the left goal. */
export const attackDir = (t) => (t === 'you' ? 1 : -1);
export const goalLineX = (t) => (t === 'you' ? PITCH.x + PITCH.w : PITCH.x); // the line team t attacks
export const ownGoalX = (t) => (t === 'you' ? PITCH.x : PITCH.x + PITCH.w);
export const mouthTop = CENTRE.y - GOAL.mouth / 2;
export const mouthBottom = CENTRE.y + GOAL.mouth / 2;

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Formation as pitch fractions for the team attacking right; mirrored for CPU.
// Index order: goalkeeper, two defenders, midfielder, forward.
const FORMATION = [
  { fx: 0.035, fy: 0.50, role: 'gk' },
  { fx: 0.30, fy: 0.26, role: 'field' },
  { fx: 0.30, fy: 0.74, role: 'field' },
  { fx: 0.47, fy: 0.56, role: 'field' },
  { fx: 0.585, fy: 0.40, role: 'field' },
];

function homeOf(team, spec) {
  const fx = team === 'you' ? spec.fx : 1 - spec.fx;
  return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + spec.fy * PITCH.h };
}

function makePlayer(team, spec, rng) {
  const home = homeOf(team, spec);
  return {
    team, role: spec.role, home,
    x: home.x, y: home.y, vx: 0, vy: 0, dvx: 0, dvy: 0,
    face: team === 'you' ? 0 : Math.PI,
    bob: range(rng, 0, Math.PI * 2), speedNow: 0,
    tackleCd: 0, stumbleT: 0, lungeT: 0, lungeDirX: 0, lungeDirY: 0, lungeHit: false,
    diveT: 0, diveDir: 0, diveY: 0, holdT: 0, cpuChargeT: 0, carryT: 0,
  };
}

const CROWD_COLOURS = ['#2b3a4a', '#41505f', '#5a4632', '#37503f', '#6b5a3e', '#4a3a52', '#707a84'];

export function createWorld(seed = 1) {
  const rng = makeRng(seed);
  const players = [];
  for (const team of ['you', 'cpu']) {
    for (const spec of FORMATION) players.push(makePlayer(team, spec, rng));
  }
  const crowd = [];
  for (let i = 0; i < 900 && crowd.length < 650; i++) {
    const x = range(rng, 4, 1276);
    const y = range(rng, 4, 716);
    if (x > PITCH.x - 14 && x < PITCH.x + PITCH.w + 14 && y > PITCH.y - 14 && y < PITCH.y + PITCH.h + 14) continue;
    crowd.push({ x, y, c: pick(rng, CROWD_COLOURS) });
  }
  const state = {
    rng, time: 0, phase: 'title',
    clock: MATCH_SECONDS, elapsed: 0,
    score: { you: 0, cpu: 0 },
    players,
    ball: {
      x: CENTRE.x, y: CENTRE.y, vx: 0, vy: 0, z: 0, vz: 0,
      owner: null, lastTouch: 'you', scrambleT: 0, deadT: 0,
      pickupTeam: null, passTarget: null, trail: [],
    },
    controlled: null, charging: false, charge: 0, userActive: false,
    goalT: 0, bannerTeam: null, conceding: null,
    label: { text: '', t: 0 },
    particles: [],
    fx: { shake: 0, rippleT: 0, rippleSide: null, postT: 0, postX: 0, postY: 0, scorePopT: 0, switchFlashT: 0 },
    crowd,
  };
  resetKickoff(state, 'you');
  return state;
}

export const teamPlayers = (state, team) => state.players.filter((p) => p.team === team);
export const keeperOf = (state, team) => state.players.find((p) => p.team === team && p.role === 'gk');

/** Kickoff formation; the kicking team's forward owns the ball at the centre spot. */
export function resetKickoff(state, kickTeam) {
  const { ball } = state;
  for (const p of state.players) {
    p.x = p.home.x; p.y = p.home.y;
    p.vx = 0; p.vy = 0; p.dvx = 0; p.dvy = 0;
    p.face = p.team === 'you' ? 0 : Math.PI;
    p.tackleCd = 0; p.stumbleT = 0; p.lungeT = 0; p.diveT = 0; p.holdT = 0;
    p.cpuChargeT = 0; p.carryT = 0;
  }
  const fw = teamPlayers(state, kickTeam)[4];
  fw.x = CENTRE.x - attackDir(kickTeam) * 20;
  fw.y = CENTRE.y;
  fw.face = attackDir(kickTeam) === 1 ? 0 : Math.PI;
  const otherFw = teamPlayers(state, otherTeam(kickTeam))[4];
  otherFw.x = CENTRE.x - attackDir(otherTeam(kickTeam)) * 64;
  otherFw.y = CENTRE.y;
  ball.x = CENTRE.x; ball.y = CENTRE.y;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = fw; ball.lastTouch = kickTeam;
  ball.scrambleT = 0; ball.deadT = 0; ball.pickupTeam = null; ball.passTarget = null;
  ball.trail.length = 0;
  state.charging = false; state.charge = 0;
  state.controlled = teamPlayers(state, 'you')
    .filter((p) => p.role === 'field')
    .reduce((best, p) => (dist(p, ball) < dist(best, ball) ? p : best));
}

export function startMatch(state) {
  if (state.phase === 'title') state.phase = 'play';
}

export function restartMatch(state) {
  state.score.you = 0;
  state.score.cpu = 0;
  state.clock = MATCH_SECONDS;
  state.elapsed = 0;
  state.particles.length = 0;
  state.label.t = 0;
  resetKickoff(state, 'you');
  state.phase = 'play';
}

export function spawnParticles(state, x, y, colour, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = range(state.rng, 0, Math.PI * 2);
    const s = range(state.rng, speed * 0.3, speed);
    state.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
      life: range(state.rng, 0.35, 0.8), maxLife: 0.8, colour,
      size: range(state.rng, 2, 4.5),
    });
  }
}

/** A deliberate kick: the ball leaves its owner with a velocity and optional lift. */
export function kickBall(state, from, angle, speed, vz = 0) {
  const { ball } = state;
  ball.owner = null;
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.z = 0;
  ball.vz = vz;
  ball.lastTouch = from.team;
  ball.passTarget = null;
  ball.deadT = 0;
  ball.pickupTeam = null;
}

export function shootBall(state, p, angle, power) {
  const speed = TUNE.shotBaseSpeed + power * TUNE.shotPowerSpeed;
  const loft = power > TUNE.loftThreshold
    ? ((power - TUNE.loftThreshold) / (1 - TUNE.loftThreshold)) * TUNE.loftSpeed
    : 0;
  kickBall(state, p, angle, speed, loft);
  if (power > 0.85) state.fx.shake = Math.max(state.fx.shake, 0.16);
}

export function passBall(state, p, target) {
  const { ball } = state;
  const lead = clamp(dist(p, target) / TUNE.passSpeed, 0, 0.6);
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  kickBall(state, p, Math.atan2(ty - ball.y, tx - ball.x), TUNE.passSpeed);
  ball.passTarget = target;
}

function setLabel(state, text) {
  state.label.text = text;
  state.label.t = 1.3;
}

function placeDeadBall(state, x, y, team, label) {
  const { ball } = state;
  ball.x = clamp(x, PITCH.x + BALL_R, PITCH.x + PITCH.w - BALL_R);
  ball.y = clamp(y, PITCH.y + BALL_R, PITCH.y + PITCH.h - BALL_R);
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = null; ball.passTarget = null;
  ball.deadT = 0.45; ball.pickupTeam = team;
  if (label) setLabel(state, label);
}

/** Goal kick: the defending keeper takes the ball in hand and will punt it. */
function awardGoalKick(state, team) {
  const keeper = keeperOf(state, team);
  const { ball } = state;
  ball.x = keeper.x; ball.y = keeper.y;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = keeper; ball.passTarget = null;
  keeper.holdT = 0.6;
  setLabel(state, 'GOAL KICK');
}

function scoreGoal(state, team) {
  const { ball } = state;
  state.score[team] += 1;
  state.phase = 'goal';
  state.goalT = GOAL_CELEBRATION_SECONDS;
  state.bannerTeam = team;
  state.conceding = otherTeam(team);
  const right = team === 'you';
  ball.owner = null;
  ball.x = (right ? PITCH.x + PITCH.w : PITCH.x) + (right ? 1 : -1) * GOAL.depth * 0.55;
  ball.y = clamp(ball.y, mouthTop + 8, mouthBottom - 8);
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.trail.length = 0;
  state.fx.rippleT = 1;
  state.fx.rippleSide = right ? 'right' : 'left';
  state.fx.shake = 0.42;
  state.fx.scorePopT = 0.55;
  spawnParticles(state, ball.x, ball.y, team === 'you' ? '#60a5fa' : '#f87171', 30, 260);
  spawnParticles(state, ball.x, ball.y, '#f8fafc', 14, 170);
}

function aimAt(p, tx, ty, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const s = d < 4 ? 0 : Math.min(speed, d * 3.2);
  p.dvx = d < 4 ? 0 : (dx / d) * s;
  p.dvy = d < 4 ? 0 : (dy / d) * s;
}

function nearestField(state, team, from, exclude = null) {
  let best = null;
  for (const p of state.players) {
    if (p.team !== team || p.role !== 'field' || p === exclude) continue;
    if (best === null || dist(p, from) < dist(best, from)) best = p;
  }
  return best;
}

function keeperThink(state, p, dt) {
  const { ball } = state;
  const lineX = ownGoalX(p.team);
  const homeX = lineX + (p.team === 'you' ? 22 : -22);
  // Discipline: a keeper never leaves his line. Whatever a dive or a
  // scramble did to him, his working area is the strip in front of the
  // mouth — he is hard-clamped back into it every frame.
  const dirIn = p.team === 'you' ? 1 : -1;
  p.x = clamp(p.x, Math.min(lineX - 10, lineX + dirIn * 36), Math.max(lineX - 10, lineX + dirIn * 36));
  p.y = clamp(p.y, mouthTop - 26, mouthBottom + 26);
  if (ball.owner === p) {
    p.dvx = 0; p.dvy = 0;
    p.face = p.team === 'you' ? 0 : Math.PI;
    p.holdT -= dt;
    if (p.holdT <= 0) {
      const mates = teamPlayers(state, p.team).filter((q) => q.role === 'field');
      const target = pick(state.rng, mates);
      const angle = Math.atan2(target.y - p.y, target.x - p.x);
      kickBall(state, p, angle, 470, 250);
      ball.passTarget = target;
    }
    return;
  }
  // Dive: a close shot on target gets a lateral dive TO its predicted
  // height — the keeper travels to that point and stops there, instead of
  // sailing past the mouth at full dive speed.
  if (p.diveT > 0) {
    aimAt(p, p.x, p.diveY, 640);
    return;
  }
  const towardGoal = p.team === 'you' ? ball.vx < -40 : ball.vx > 40;
  if (!ball.owner && towardGoal && Math.abs(ball.x - lineX) < 165 && ball.z < 40) {
    const tHit = Math.abs((lineX - ball.x) / ball.vx);
    const predY = ball.y + ball.vy * tHit;
    if (predY > mouthTop - 16 && predY < mouthBottom + 16 && Math.abs(predY - p.y) > 22) {
      p.diveT = 0.42;
      p.diveDir = Math.sign(predY - p.y);
      p.diveY = clamp(predY, mouthTop - 10, mouthBottom + 10);
    }
  }
  const trackY = clamp(ball.y, mouthTop - 6, mouthBottom + 6);
  aimAt(p, homeX, trackY, TUNE.keeperSpeed);
  p.face = p.team === 'you' ? 0 : Math.PI;
}

/** CPU carrier behaviour; also drives a user AI teammate who ends up with the ball. */
function carrierThink(state, p, dt) {
  const { ball } = state;
  const gx = goalLineX(p.team);
  const wobble = Math.sin(state.time * 1.4 + p.bob) * 42;
  const gy = CENTRE.y + wobble * 0.4;
  const dGoal = Math.hypot(gx - p.x, CENTRE.y - p.y);
  const foe = nearestField(state, otherTeam(p.team), p);
  const pressed = foe !== null && dist(foe, p) < TUNE.cpuPressPassDist;

  if (p.team === 'cpu') {
    if (dGoal < TUNE.cpuShootRange) {
      p.cpuChargeT += dt;
      aimAt(p, p.x, p.y, 0); // plant feet while winding up
      if (p.cpuChargeT > TUNE.cpuChargeSeconds) {
        p.cpuChargeT = 0;
        const power = clamp(dGoal / 430, 0.3, 0.6);
        // Placement is fallible: the aim point can fall outside the posts,
        // so a share of CPU shots miss the goal entirely.
        const aimY = CENTRE.y + range(state.rng, -GOAL.mouth / 2 - 26, GOAL.mouth / 2 + 26);
        shootBall(state, p, Math.atan2(aimY - p.y, gx - p.x), power);
      }
      return;
    }
    p.cpuChargeT = 0;
    if (pressed && chance(state.rng, 0.5)) {
      const mates = teamPlayers(state, 'cpu').filter((q) => q.role === 'field' && q !== p);
      const target = mates.reduce((a, b) =>
        (Math.abs(goalLineX('cpu') - b.x) < Math.abs(goalLineX('cpu') - a.x) ? b : a));
      passBall(state, p, target);
      return;
    }
  } else {
    // A user teammate with the ball: push forward briefly, then lay it off.
    // The user's own player, while the user is passive, plays like a
    // teammate too — he lays the ball off instead of solo-rushing the goal.
    if (p === state.controlled && !state.userActive && p.carryT > 0.9) {
      const mates = teamPlayers(state, 'you').filter((q) => q.role === 'field' && q !== p);
      const target = mates.reduce((a, b) => (b.x > a.x ? b : a));
      passBall(state, p, target);
      return;
    }
    if (dGoal < 240) {
      shootBall(state, p, Math.atan2(CENTRE.y - p.y, gx - p.x), 0.55);
      return;
    }
    if (p.carryT > 0.9 && state.controlled && state.controlled !== p) {
      passBall(state, p, state.controlled);
      return;
    }
  }
  aimAt(p, gx, gy, p.team === 'cpu' ? TUNE.cpuDribbleSpeed : 192);
}

function fieldThink(state, p) {
  const { ball } = state;
  const carrier = ball.owner;
  // Formation shifts a little with the ball so the team stays connected.
  const hx = clamp(p.home.x + (ball.x - CENTRE.x) * 0.22, PITCH.x + 16, PITCH.x + PITCH.w - 16);
  const hy = clamp(p.home.y + (ball.y - CENTRE.y) * 0.16, PITCH.y + 16, PITCH.y + PITCH.h - 16);

  if (carrier === p) return; // carrierThink handles the owner
  if (carrier === null) {
    if (nearestField(state, p.team, ball) === p) aimAt(p, ball.x, ball.y, TUNE.playerSpeed);
    else aimAt(p, hx, hy, TUNE.playerSpeed * 0.8);
    return;
  }
  if (carrier.team === p.team) {
    // Support: the furthest-forward teammate makes a run beyond the ball.
    const mates = teamPlayers(state, p.team).filter((q) => q.role === 'field' && q !== carrier);
    const dir = attackDir(p.team);
    const furthest = mates.reduce((a, b) => (dir * b.x > dir * a.x ? b : a));
    if (p === furthest) {
      const rx = clamp(ball.x + dir * 210, PITCH.x + 30, PITCH.x + PITCH.w - 30);
      aimAt(p, rx, clamp(CENTRE.y + (p.home.y - CENTRE.y) * 0.75, PITCH.y + 24, PITCH.y + PITCH.h - 24), TUNE.playerSpeed * 0.92);
    } else {
      aimAt(p, hx, hy, TUNE.playerSpeed * 0.8);
    }
    return;
  }
  // Defending: nearest presses, second contains, the rest hold shape.
  const mates = teamPlayers(state, p.team).filter((q) => q.role === 'field');
  const byDist = [...mates].sort((a, b) => dist(a, carrier) - dist(b, carrier));
  if (byDist[0] === p) {
    aimAt(p, carrier.x, carrier.y, TUNE.playerSpeed);
    // Shoulder steal: only this nearest presser may nick the ball, he must
    // get genuinely close, and a miss costs him a long recovery cooldown.
    // The player the user is driving also gets a grace beat after taking
    // possession, so a first touch is not instantly stripped.
    const graceOk = carrier !== state.controlled || !state.userActive || carrier.carryT > 1.1;
    if (p.tackleCd <= 0 && graceOk && dist(p, carrier) < TUNE.tackleRange && ball.z < 14) {
      // The soft, patient CPU press applies only against the carrier the
      // user is actively driving; AI carriers are contested at full bite.
      const softPress = p.team === 'cpu' && carrier === state.controlled && state.userActive;
      p.tackleCd = softPress ? TUNE.cpuStealCooldown : (p.team === 'cpu' ? 0.95 : 1.15);
      if (chance(state.rng, softPress ? TUNE.cpuStealChance : (p.team === 'cpu' ? 0.5 : 0.38))) {
        ball.owner = null;
        ball.scrambleT = TUNE.scrambleSeconds;
        ball.vx = Math.cos(p.face) * 150;
        ball.vy = Math.sin(p.face) * 150;
        ball.lastTouch = p.team;
      }
    }
  } else if (byDist[1] === p) {
    // Contain: goal-side of the carrier, but never closer than the contain
    // distance — the second man screens the shot, he does not dive in.
    const gx = ownGoalX(p.team);
    const dx = gx - carrier.x;
    const dy = CENTRE.y - carrier.y;
    const dGoalSide = Math.hypot(dx, dy) || 1;
    const stand = Math.min(Math.max(0.32 * dGoalSide, TUNE.containDistance), dGoalSide * 0.85);
    aimAt(p, carrier.x + (dx / dGoalSide) * stand, carrier.y + (dy / dGoalSide) * stand, TUNE.playerSpeed * 0.9);
  } else {
    aimAt(p, hx, hy, TUNE.playerSpeed * 0.8);
  }
}

const POSTS = [
  { x: PITCH.x, y: mouthTop }, { x: PITCH.x, y: mouthBottom },
  { x: PITCH.x + PITCH.w, y: mouthTop }, { x: PITCH.x + PITCH.w, y: mouthBottom },
];

function ballRules(state) {
  const { ball } = state;
  // Post bounces (posts stand proud of the line at low ball heights).
  if (ball.z < 34) {
    for (const post of POSTS) {
      const d = dist(ball, post);
      if (d < GOAL.postR + BALL_R && d > 0.01) {
        const nx = (ball.x - post.x) / d;
        const ny = (ball.y - post.y) / d;
        ball.x = post.x + nx * (GOAL.postR + BALL_R);
        ball.y = post.y + ny * (GOAL.postR + BALL_R);
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx = (ball.vx - 2 * dot * nx) * 0.72;
          ball.vy = (ball.vy - 2 * dot * ny) * 0.72;
          state.fx.postT = 0.3;
          state.fx.postX = post.x;
          state.fx.postY = post.y;
          if (Math.abs(dot) > 260) state.fx.shake = Math.max(state.fx.shake, 0.12);
          spawnParticles(state, post.x, post.y, '#fde68a', 8, 130);
        }
      }
    }
  }
  const inMouth = ball.y > mouthTop && ball.y < mouthBottom;
  if (ball.x < PITCH.x) {
    if (inMouth) { scoreGoal(state, 'cpu'); return; }
    if (ball.lastTouch === 'cpu') awardGoalKick(state, 'you');
    else {
      placeDeadBall(state, PITCH.x + 14, ball.y < CENTRE.y ? PITCH.y + 14 : PITCH.y + PITCH.h - 14, 'cpu', 'CORNER');
    }
    return;
  }
  if (ball.x > PITCH.x + PITCH.w) {
    if (inMouth) { scoreGoal(state, 'you'); return; }
    if (ball.lastTouch === 'you') awardGoalKick(state, 'cpu');
    else {
      placeDeadBall(state, PITCH.x + PITCH.w - 14, ball.y < CENTRE.y ? PITCH.y + 14 : PITCH.y + PITCH.h - 14, 'you', 'CORNER');
    }
    return;
  }
  if (ball.y < PITCH.y || ball.y > PITCH.y + PITCH.h) {
    const team = otherTeam(ball.lastTouch);
    placeDeadBall(state, ball.x, ball.y < PITCH.y ? PITCH.y + BALL_R + 2 : PITCH.y + PITCH.h - BALL_R - 2, team, 'THROW-IN');
  }
}

function tryPickups(state) {
  const { ball } = state;
  if (ball.owner || ball.z > 14 || ball.scrambleT > 0) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  const ordered = [...state.players].sort((a, b) => dist(a, ball) - dist(b, ball));
  for (const p of ordered) {
    const d = dist(p, ball);
    if (p.role === 'gk') {
      const nearOwnGoal = Math.abs(p.x - ownGoalX(p.team)) < 130 && Math.abs(ball.x - ownGoalX(p.team)) < 130;
      if (nearOwnGoal && d < TUNE.keeperReach + (p.diveT > 0 ? 14 : 0)) {
        if (speed <= TUNE.keeperCatchSpeed) {
          ball.owner = p;
          ball.vx = 0; ball.vy = 0;
          p.holdT = TUNE.keeperHoldSeconds;
          ball.passTarget = null;
        } else {
          // Parry: knock the shot away from goal, loose for the scramble.
          const dir = p.team === 'you' ? 1 : -1;
          ball.vx = dir * Math.abs(ball.vx) * 0.45 + dir * 120;
          ball.vy = ball.vy * -0.35 + range(state.rng, -90, 90);
          ball.scrambleT = TUNE.scrambleSeconds;
          ball.lastTouch = p.team;
          spawnParticles(state, ball.x, ball.y, '#f8fafc', 7, 120);
        }
        return;
      }
      continue;
    }
    if (ball.deadT > 0 && ball.pickupTeam !== null && p.team !== ball.pickupTeam) continue;
    if (d < PLAYER_R + BALL_R + 3 && (speed <= TUNE.pickupSpeed || ball.passTarget === p)) {
      ball.owner = p;
      ball.vx = 0; ball.vy = 0;
      ball.passTarget = null;
      p.carryT = 0;
      return;
    }
  }
}

function userControl(state, input, dt) {
  const p = state.controlled;
  const { ball } = state;
  if (!p) return;
  const aimAngle = Math.atan2(input.aimY - p.y, input.aimX - p.x);
  const hasBall = ball.owner === p;

  // Tackle lunge: a click without the ball, toward the aim.
  if (input.shootPressed && !hasBall && p.tackleCd <= 0 && p.stumbleT <= 0) {
    p.lungeT = TUNE.lungeSeconds;
    p.lungeDirX = Math.cos(aimAngle);
    p.lungeDirY = Math.sin(aimAngle);
    p.lungeHit = false;
    p.tackleCd = TUNE.tackleCooldown;
  }
  if (p.lungeT > 0) {
    p.dvx = p.lungeDirX * TUNE.lungeSpeed;
    p.dvy = p.lungeDirY * TUNE.lungeSpeed;
    p.face = aimAngle;
    if (ball.owner && ball.owner.team === 'cpu' && ball.z < 14 && dist(p, ball) < PLAYER_R + BALL_R + 9) {
      ball.owner = null;
      ball.scrambleT = TUNE.scrambleSeconds;
      ball.vx = p.lungeDirX * 170;
      ball.vy = p.lungeDirY * 170;
      ball.lastTouch = 'you';
      p.lungeHit = true;
    }
  } else if (p.stumbleT > 0) {
    p.dvx = 0; p.dvy = 0;
  } else {
    const len = Math.hypot(input.mx, input.my);
    const speed = TUNE.playerSpeed * (input.sprint ? TUNE.sprintMult : 1) * (state.charging ? 0.6 : 1);
    p.dvx = len > 0 ? (input.mx / Math.max(1, len)) * speed * Math.min(1, len) : 0;
    p.dvy = len > 0 ? (input.my / Math.max(1, len)) * speed * Math.min(1, len) : 0;
    if (len > 0) p.face = Math.atan2(input.my, input.mx);
  }
  if (hasBall || state.charging) p.face = aimAngle;

  // Shooting: hold to charge, release to fire.
  if (hasBall && input.shootPressed) {
    state.charging = true;
    state.charge = 0;
  }
  if (state.charging) {
    if (!hasBall) {
      state.charging = false;
      state.charge = 0;
    } else if (input.shootHeld) {
      state.charge = Math.min(1, state.charge + dt / TUNE.chargeSeconds);
    }
  }
  if (input.shootReleased && state.charging && hasBall) {
    shootBall(state, p, aimAngle, state.charge);
    state.charging = false;
    state.charge = 0;
  }
  // Passing: toward the aim, to the teammate nearest the aim line.
  if (input.passPressed && hasBall) {
    let best = null;
    let bestScore = Infinity;
    for (const q of state.players) {
      if (q.team !== 'you' || q.role !== 'field' || q === p) continue;
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      let diff = Math.abs(ang - aimAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      const score = diff + dist(p, q) * 0.0006;
      if (score < bestScore) { bestScore = score; best = q; }
    }
    if (best !== null && bestScore < 1.15) passBall(state, p, best);
    else kickBall(state, p, aimAngle, TUNE.passSpeed);
    state.charging = false;
    state.charge = 0;
  }
}

function integratePlayers(state, dt) {
  for (const p of state.players) {
    if (p.lungeT > 0) {
      p.lungeT -= dt;
      if (p.lungeT <= 0 && !p.lungeHit && p.team === 'you' && p === state.controlled) {
        p.stumbleT = TUNE.stumbleSeconds;
      }
    }
    const step = TUNE.accel * dt;
    p.vx += clamp(p.dvx - p.vx, -step, step);
    p.vy += clamp(p.dvy - p.vy, -step, step);
    if (p.stumbleT > 0) { p.vx *= 0.8; p.vy *= 0.8; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const inGoal = p.role === 'gk' ? GOAL.depth - 6 : 4;
    p.x = clamp(p.x, PITCH.x - inGoal, PITCH.x + PITCH.w + inGoal);
    p.y = clamp(p.y, PITCH.y - 6, PITCH.y + PITCH.h + 6);
    p.speedNow = Math.hypot(p.vx, p.vy);
    p.bob += p.speedNow * dt * 0.055;
    if (p.speedNow > 24 && p.lungeT <= 0 && state.ball.owner !== p) {
      p.face = Math.atan2(p.vy, p.vx);
    }
  }
}

function ballStep(state, dt, input) {
  const { ball } = state;
  if (ball.owner) {
    const o = ball.owner;
    const sprinting = o === state.controlled && input && input.sprint;
    const gap = PLAYER_R + BALL_R + (sprinting ? TUNE.sprintTouchGap : TUNE.dribbleGap);
    let sx = o.x + Math.cos(o.face) * gap;
    let sy = o.y + Math.sin(o.face) * gap;
    // Carrying the ball over the goal line, between the posts, is a goal.
    if (sx < PITCH.x && sy > mouthTop && sy < mouthBottom) { scoreGoal(state, 'cpu'); return; }
    if (sx > PITCH.x + PITCH.w && sy > mouthTop && sy < mouthBottom) { scoreGoal(state, 'you'); return; }
    sx = clamp(sx, PITCH.x + BALL_R, PITCH.x + PITCH.w - BALL_R);
    sy = clamp(sy, PITCH.y + BALL_R, PITCH.y + PITCH.h - BALL_R);
    const k = Math.min(1, 20 * dt);
    ball.x += (sx - ball.x) * k;
    ball.y += (sy - ball.y) * k;
    ball.vx = o.vx; ball.vy = o.vy;
    ball.z = 0; ball.vz = 0;
    // Reach steal: a defender who gets to a pushed-ahead ground ball first
    // takes it. Against the carrier the user is driving, only a sprint
    // knock-ahead (ball well clear of his feet, after a fair beat in
    // possession) can be intercepted this way — a close-control dribble
    // cannot. AI carriers are contested at the original, looser reach.
    const humanCarrier = o === state.controlled && state.userActive;
    const reachOk = humanCarrier
      ? o.carryT > 1.1 && dist(o, ball) > 30
      : true;
    if (ball.z < 14 && reachOk) {
      for (const q of state.players) {
        if (q.team === o.team || q.role === 'gk') continue;
        const margin = humanCarrier ? 16 : 7;
        const reach = humanCarrier ? PLAYER_R + BALL_R - 2 : PLAYER_R + BALL_R;
        if (dist(q, ball) < dist(o, ball) - margin && dist(q, ball) < reach) {
          ball.owner = q;
          ball.scrambleT = 0.12;
          q.carryT = 0;
          break;
        }
      }
    }
    return;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damp = Math.exp(-TUNE.ballFriction * dt);
  if (ball.z <= 0) { ball.vx *= damp; ball.vy *= damp; }
  if (ball.vz !== 0 || ball.z > 0) {
    ball.vz -= TUNE.gravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 90 ? -ball.vz * 0.5 : 0;
    }
  }
  if (Math.hypot(ball.vx, ball.vy) < 6 && ball.z === 0) { ball.vx = 0; ball.vy = 0; }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 520) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z });
    if (ball.trail.length > 12) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
  ballRules(state);
}

function decayFx(state, dt) {
  const fx = state.fx;
  fx.shake = Math.max(0, fx.shake - dt * 1.5);
  fx.rippleT = Math.max(0, fx.rippleT - dt * 0.9);
  fx.postT = Math.max(0, fx.postT - dt);
  fx.scorePopT = Math.max(0, fx.scorePopT - dt);
  fx.switchFlashT = Math.max(0, fx.switchFlashT - dt);
  if (state.label.t > 0) state.label.t -= dt;
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { state.particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 260 * dt;
  }
}

/** Advances the match. `input` is one frame from the input module. */
export function updateWorld(state, dt, input) {
  state.time += dt;
  decayFx(state, dt);
  if (state.phase === 'goal') {
    state.goalT -= dt;
    if (state.goalT <= 0) {
      resetKickoff(state, state.conceding ?? 'you');
      state.phase = 'play';
    }
    return;
  }
  if (state.phase !== 'play') return;

  state.clock -= dt;
  state.elapsed += dt;
  if (state.clock <= 0) {
    state.clock = 0;
    state.phase = 'fulltime';
    state.charging = false;
    return;
  }

  const { ball } = state;
  if (ball.owner) ball.owner.carryT += dt; // possession time, whoever holds it
  if (ball.scrambleT > 0) ball.scrambleT -= dt;
  if (ball.deadT > 0) ball.deadT -= dt;
  for (const p of state.players) {
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.stumbleT > 0) p.stumbleT -= dt;
    if (p.diveT > 0) p.diveT -= dt;
  }

  // Auto-switch: control the outfielder nearest the ball (the carrier at once).
  const mine = teamPlayers(state, 'you').filter((p) => p.role === 'field');
  let candidate = mine[0];
  for (const p of mine) if (dist(p, ball) < dist(candidate, ball)) candidate = p;
  if (ball.owner && ball.owner.team === 'you' && ball.owner.role === 'field') candidate = ball.owner;
  if (candidate !== state.controlled) {
    const closer = dist(candidate, ball) < dist(state.controlled, ball) - 10;
    if (ball.owner === candidate || closer || ball.owner === null) {
      state.controlled = candidate;
      state.fx.switchFlashT = 0.25;
      state.charging = false;
      state.charge = 0;
    }
  }

  // A completely passive user hands their player to the team AI for that
  // frame, so the side keeps its shape — pressing, containing and holding
  // formation — instead of leaving a statue where the nearest defender
  // should be. Any real input takes control back instantly.
  const passive = !input || (!input.mx && !input.my && !input.shootHeld
    && !input.shootPressed && !input.shootReleased && !input.passPressed && !state.charging);
  state.userActive = !passive;
  for (const p of state.players) {
    if (p === state.controlled && !passive) continue;
    if (p.role === 'gk') keeperThink(state, p, dt);
    else if (ball.owner === p) carrierThink(state, p, dt);
    else fieldThink(state, p);
  }
  if (!passive) userControl(state, input, dt);
  integratePlayers(state, dt);
  ballStep(state, dt, input);
  if (state.phase === 'play') tryPickups(state);
}



