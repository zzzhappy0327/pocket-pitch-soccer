// Pocket Pitch rendering: every canvas drawing lives here — pitch, goals,
// players, ball, HUD and overlays. Reads world state, never mutates it.

import {
  VIEW, PITCH, CENTRE, GOAL, PLAYER_R, BALL_R, COLOURS, BOARDS,
  HINT_SECONDS, PLAY_AGAIN_RECT,
} from './config.js';
import { formatClock, mouthTop, mouthBottom } from './world.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBoards(ctx, state) {
  const segW = PITCH.w / 4;
  // The top row is split into two pairs flanking the centre, leaving a clear
  // gap for the scoreboard pill so no board text sits underneath it. The
  // bottom row keeps its even four-way split.
  const topW = 180;
  const boards = [
    {
      y: PITCH.y - 52,
      list: BOARDS.slice(0, 4),
      segs: [
        { x: PITCH.x, w: topW },
        { x: PITCH.x + topW, w: topW },
        { x: PITCH.x + PITCH.w - 2 * topW, w: topW },
        { x: PITCH.x + PITCH.w - topW, w: topW },
      ],
    },
    {
      y: PITCH.y + PITCH.h + 16,
      list: BOARDS.slice(4, 8),
      segs: [0, 1, 2, 3].map((i) => ({ x: PITCH.x + i * segW, w: segW })),
    },
  ];
  const bg = ['#f1f5f9', '#fde68a', '#bfdbfe', '#fecaca'];
  const fg = ['#1e3a8a', '#92400e', '#166534', '#7f1d1d'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const row of boards) {
    for (let i = 0; i < 4; i++) {
      const seg = row.segs[i];
      ctx.fillStyle = bg[(i + (row.y < CENTRE.y ? 0 : 2)) % 4];
      rr(ctx, seg.x + 3, row.y, seg.w - 6, 36, 5);
      ctx.fill();
      ctx.fillStyle = fg[(i + (row.y < CENTRE.y ? 1 : 3)) % 4];
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillText(row.list[i], seg.x + seg.w / 2, row.y + 19);
    }
  }
}

function drawPitch(ctx, state) {
  // Stadium surround and crowd speckle.
  ctx.fillStyle = COLOURS.surround;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  for (const pt of state.crowd) {
    ctx.fillStyle = pt.c;
    ctx.fillRect(pt.x, pt.y, 2.4, 2.4);
  }
  ctx.fillStyle = COLOURS.surroundEdge;
  ctx.fillRect(0, 0, VIEW.w, 6);
  ctx.fillRect(0, VIEW.h - 6, VIEW.w, 6);
  drawBoards(ctx, state);

  // Mowing stripes.
  const stripes = 12;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? COLOURS.grassA : COLOURS.grassB;
    ctx.fillRect(PITCH.x + i * sw, PITCH.y, sw + 1, PITCH.h);
  }

  // Markings.
  ctx.strokeStyle = COLOURS.line;
  ctx.fillStyle = COLOURS.line;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath();
  ctx.moveTo(CENTRE.x, PITCH.y);
  ctx.lineTo(CENTRE.x, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTRE.x, CENTRE.y, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2);
  ctx.fill();
  for (const s of [0, 1]) {
    const gx = s === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = s === 0 ? 1 : -1;
    ctx.strokeRect(
      Math.min(gx, gx + dir * 150), CENTRE.y - 150, 150, 300,
    );
    ctx.strokeRect(
      Math.min(gx, gx + dir * 62), CENTRE.y - 88, 62, 176,
    );
    ctx.beginPath();
    ctx.arc(gx + dir * 100, CENTRE.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs (quarter circles inside each corner).
  for (const cx of [PITCH.x, PITCH.x + PITCH.w]) {
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      const a0 = cx === PITCH.x ? (cy === PITCH.y ? 0 : -Math.PI / 2) : (cy === PITCH.y ? Math.PI / 2 : Math.PI);
      ctx.beginPath();
      ctx.arc(cx, cy, 13, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }
}

function drawGoal(ctx, state, side) {
  const right = side === 'right';
  const gx = right ? PITCH.x + PITCH.w : PITCH.x;
  const backX = gx + (right ? GOAL.depth : -GOAL.depth);
  const ripple = state.fx.rippleSide === side ? state.fx.rippleT : 0;
  // Net box.
  ctx.fillStyle = 'rgba(226,232,240,0.20)';
  ctx.fillRect(Math.min(gx, backX), mouthTop, GOAL.depth, GOAL.mouth);
  ctx.strokeStyle = 'rgba(226,232,240,0.55)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const y = mouthTop + (GOAL.mouth / 5) * i;
    const wob = ripple > 0 ? Math.sin(y * 0.22 + state.time * 34) * 5 * ripple : 0;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(backX + (right ? wob : -wob), y);
    ctx.stroke();
  }
  for (let i = 1; i < 4; i++) {
    const nx = gx + (right ? 1 : -1) * (GOAL.depth / 4) * i;
    const wob = ripple > 0 ? Math.sin(state.time * 30 + i) * 3 * ripple : 0;
    ctx.beginPath();
    ctx.moveTo(nx + wob, mouthTop);
    ctx.lineTo(nx + wob, mouthBottom);
    ctx.stroke();
  }
  // Frame: the line between the posts, then the posts themselves.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(gx, mouthTop);
  ctx.lineTo(gx, mouthBottom);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(Math.min(gx, backX), mouthTop, GOAL.depth, GOAL.mouth);
  for (const py of [mouthTop, mouthBottom]) {
    ctx.beginPath();
    ctx.arc(gx, py, GOAL.postR + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (state.fx.postT > 0 && Math.abs(state.fx.postX - gx) < 2) {
    ctx.beginPath();
    ctx.arc(state.fx.postX, state.fx.postY, GOAL.postR + 8 * state.fx.postT + 4, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(253,224,71,${state.fx.postT * 2})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

function kitFor(p) {
  if (p.role === 'gk') {
    return p.team === 'you'
      ? { body: COLOURS.keeperYou, trim: '#ca8a04' }
      : { body: COLOURS.keeperCpu, trim: '#111827' };
  }
  return p.team === 'you'
    ? { body: COLOURS.you, trim: COLOURS.youDark }
    : { body: COLOURS.cpu, trim: COLOURS.cpuDark };
}

function drawPlayer(ctx, state, p) {
  const moving = p.speedNow > 24;
  const bobY = moving ? Math.sin(p.bob * 2) * 1.7 : Math.sin(state.time * 2 + p.bob) * 0.5;
  const diving = p.diveT > 0;
  // Soft shadow.
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_R + 3, PLAYER_R * 0.95, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  const kit = kitFor(p);
  const by = p.y + bobY;
  ctx.save();
  ctx.translate(p.x, by);
  if (diving) ctx.scale(0.78, 1.45);
  // Kit-coloured torso disc.
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
  ctx.fillStyle = kit.body;
  ctx.fill();
  // Subtle darker kit trim ring just inside the torso edge.
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R - 2, 0, Math.PI * 2);
  ctx.strokeStyle = kit.trim;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Skin-tone head in the centre, so the figure reads as a footballer.
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c297';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(p.x, by, PLAYER_R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Facing tick.
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(p.face) * (PLAYER_R - 4), by + Math.sin(p.face) * (PLAYER_R - 4));
  ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER_R + 4), by + Math.sin(p.face) * (PLAYER_R + 4));
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (p === state.controlled && state.phase === 'play') {
    ctx.beginPath();
    ctx.arc(p.x, by, PLAYER_R + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (state.fx.switchFlashT > 0) {
      ctx.beginPath();
      ctx.arc(p.x, by, PLAYER_R + 5 + (0.25 - state.fx.switchFlashT) * 60, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(253,224,71,${state.fx.switchFlashT * 2.4})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const ty = by - PLAYER_R - 15 + Math.sin(state.time * 5) * 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 6, ty);
    ctx.lineTo(p.x + 6, ty);
    ctx.lineTo(p.x, ty + 8);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
  }
  if (p.stumbleT > 0) {
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('!', p.x, by - PLAYER_R - 8);
  }
}

function drawBall(ctx, state) {
  const { ball } = state;
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const a = (i + 1) / ball.trail.length;
    ctx.beginPath();
    ctx.arc(t.x, t.y - t.z * 0.55, BALL_R * (0.4 + 0.5 * a), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(248,250,252,${0.16 * a})`;
    ctx.fill();
  }
  // Shadow separates as the ball lifts.
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 9, BALL_R * (1 - ball.z / 300), 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0,0,0,${0.3 - ball.z / 1400})`;
  ctx.fill();
  const r = BALL_R * (1 + ball.z / 170);
  const by = ball.y - ball.z * 0.55;
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.fillStyle = COLOURS.ball;
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#334155';
  for (const [dx, dy] of [[-0.3, -0.2], [0.35, 0.1], [0, 0.42]]) {
    ctx.beginPath();
    ctx.arc(ball.x + dx * r, by + dy * r, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawChargeUi(ctx, state) {
  const p = state.controlled;
  if (!p || !state.charging || state.phase !== 'play') return;
  const len = 36 + state.charge * 52;
  const ex = p.x + Math.cos(p.face) * len;
  const ey = p.y + Math.sin(p.face) * len;
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(p.face) * (PLAYER_R + 4), p.y + Math.sin(p.face) * (PLAYER_R + 4));
  ctx.lineTo(ex, ey);
  ctx.strokeStyle = state.charge > 0.8 ? '#ef4444' : '#fbbf24';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  const ah = 9;
  ctx.beginPath();
  ctx.moveTo(ex + Math.cos(p.face) * ah, ey + Math.sin(p.face) * ah);
  ctx.lineTo(ex + Math.cos(p.face + 2.5) * ah, ey + Math.sin(p.face + 2.5) * ah);
  ctx.lineTo(ex + Math.cos(p.face - 2.5) * ah, ey + Math.sin(p.face - 2.5) * ah);
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill();
  // Power bar above the player.
  const w = 48;
  const x = p.x - w / 2;
  const y = p.y - PLAYER_R - 30;
  ctx.fillStyle = 'rgba(10,14,20,0.75)';
  rr(ctx, x - 2, y - 2, w + 4, 10, 4);
  ctx.fill();
  ctx.fillStyle = state.charge < 0.5 ? '#4ade80' : state.charge < 0.8 ? '#fbbf24' : '#ef4444';
  rr(ctx, x, y, w * state.charge, 6, 3);
  ctx.fill();
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fillStyle = pt.colour;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, state) {
  const pop = 1 + state.fx.scorePopT * 0.3;
  ctx.save();
  ctx.translate(CENTRE.x, 36);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(9,13,19,0.86)';
  rr(ctx, -150, -22, 300, 44, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(248,250,252,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillStyle = '#60a5fa';
  ctx.fillText('YOU', -104, 1);
  ctx.fillStyle = '#f87171';
  ctx.fillText('CPU', 104, 1);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`${state.score.you} – ${state.score.cpu}`, 0, 1);
  ctx.font = '700 19px system-ui, monospace';
  ctx.fillStyle = state.clock <= 15 && state.phase === 'play' ? '#fca5a5' : '#e2e8f0';
  ctx.fillText(formatClock(state.clock), 58, 1);
  ctx.restore();

  if (state.label.t > 0 && state.phase === 'play') {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.label.t * 2);
    ctx.fillStyle = 'rgba(9,13,19,0.8)';
    const w = 190;
    rr(ctx, CENTRE.x - w / 2, 66, w, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.label.text, CENTRE.x, 82);
    ctx.restore();
  }
  if (state.phase === 'play' && state.elapsed < HINT_SECONDS) {
    ctx.save();
    ctx.globalAlpha = state.elapsed > HINT_SECONDS - 3 ? (HINT_SECONDS - state.elapsed) / 3 : 0.85;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows move · Mouse aim · Hold LMB to shoot · Space / RMB pass · Shift sprint · R restart', CENTRE.x, VIEW.h - 12);
    ctx.restore();
  }
}

function overlayShade(ctx) {
  ctx.fillStyle = 'rgba(7,11,16,0.58)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}

function drawTitle(ctx, state) {
  overlayShade(ctx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.fillText('POCKET PITCH', CENTRE.x, 218);
  ctx.fillStyle = '#4ade80';
  ctx.font = '700 25px system-ui, sans-serif';
  ctx.fillText('Click to kick off', CENTRE.x, 292);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 19px system-ui, sans-serif';
  const lines = [
    'Move — WASD or arrow keys · Aim — mouse',
    'Shoot — hold and release the left mouse button (hard shots lift!)',
    'Pass — Space or right mouse button · Sprint — Shift',
    'Tackle — click the left mouse button without the ball',
    'Restart — R · Three minutes, most goals wins',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CENTRE.x, 356 + i * 32));
}

function drawGoalBanner(ctx, state) {
  const colour = state.bannerTeam === 'you' ? '#60a5fa' : '#f87171';
  const scale = 1 + Math.max(0, state.goalT - 1.3) * 1.6;
  ctx.save();
  ctx.translate(CENTRE.x, 250);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(9,13,19,0.85)';
  ctx.strokeText('GOAL!', 0, 0);
  ctx.fillStyle = colour;
  ctx.fillText('GOAL!', 0, 0);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(state.bannerTeam === 'you' ? 'You scored!' : 'CPU scored', CENTRE.x, 330);
}

function drawFulltime(ctx, state) {
  overlayShade(ctx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const result = state.score.you > state.score.cpu
    ? 'YOU WIN'
    : state.score.you < state.score.cpu ? 'CPU WINS' : 'DRAW';
  ctx.fillStyle = state.score.you > state.score.cpu
    ? '#4ade80'
    : state.score.you < state.score.cpu ? '#f87171' : '#f8fafc';
  ctx.font = '900 68px system-ui, sans-serif';
  ctx.fillText(result, CENTRE.x, 268);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(`YOU ${state.score.you} – ${state.score.cpu} CPU`, CENTRE.x, 348);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Full time', CENTRE.x, 396);
  ctx.fillStyle = '#2563eb';
  rr(ctx, PLAY_AGAIN_RECT.x, PLAY_AGAIN_RECT.y, PLAY_AGAIN_RECT.w, PLAY_AGAIN_RECT.h, 12);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('Play Again', CENTRE.x, PLAY_AGAIN_RECT.y + PLAY_AGAIN_RECT.h / 2 + 1);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('or press R', CENTRE.x, PLAY_AGAIN_RECT.y + PLAY_AGAIN_RECT.h + 28);
}

/** Draws one frame. Shake is applied to the world layer only, not the HUD. */
export function drawGame(ctx, state) {
  ctx.save();
  if (state.fx.shake > 0) {
    const s = state.fx.shake * 9;
    ctx.translate(Math.sin(state.time * 121) * s, Math.cos(state.time * 139) * s);
  }
  drawPitch(ctx, state);
  drawGoal(ctx, state, 'left');
  drawGoal(ctx, state, 'right');
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  drawChargeUi(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();

  drawScoreboard(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  if (state.phase === 'goal') drawGoalBanner(ctx, state);
  if (state.phase === 'fulltime') drawFulltime(ctx, state);
}


