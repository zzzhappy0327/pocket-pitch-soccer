// Pocket Pitch rendering: every canvas drawing lives here — pitch, goals,
// players, ball, HUD and overlays. Reads world state, never mutates it.

import {
  VIEW, PITCH, CENTRE, GOAL, PLAYER_R, BALL_R, COLOURS, BOARDS,
  HINT_SECONDS, PLAY_AGAIN_RECT,
} from './config.js';
import { formatClock, mouthTop, mouthBottom } from './world.js';
import { IMAGES, imageOk, FONT_FUTURE, FONT_FUTURE_NARROW } from './assets.js';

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
      // Board copy is fixed, so the type fits the board: the narrow
      // face first, then the size steps down until the measured text
      // sits inside the segment with clear padding on both sides.
      let size = 19;
      ctx.font = `700 ${size}px ${FONT_FUTURE_NARROW}`;
      while (ctx.measureText(row.list[i]).width > seg.w - 20 && size > 10) {
        size -= 1;
        ctx.font = `700 ${size}px ${FONT_FUTURE_NARROW}`;
      }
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

  // Mowing stripes, restyled to the asset pack's brighter mown look
  // (colours sampled from the pack's own sample art).
  const stripes = 12;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#4ecb5d' : '#43b851';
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
  // No corner flags: the vendored flag sprite has no pole and read as
  // a floating kite overlapping the ad boards, so the corners stay
  // clean — just the painted corner arcs above.
}

// Lazily built tiling pattern from the flat net crop; null until the
// texture has loaded (boot normally guarantees it has).
let netPattern = null;
function netPatternFor(ctx) {
  if (!netPattern && imageOk(IMAGES.netFlat)) {
    netPattern = ctx.createPattern(IMAGES.netFlat, 'repeat');
  }
  return netPattern;
}

function drawGoal(ctx, state, side) {
  const right = side === 'right';
  const gx = right ? PITCH.x + PITCH.w : PITCH.x;
  const backX = gx + (right ? GOAL.depth : -GOAL.depth);
  const ripple = state.fx.rippleSide === side ? state.fx.rippleT : 0;
  // Net box: translucent base, then the checkered net texture tiled at
  // native scale. While the goal ripple runs, the texture's offset
  // jitters in proportion to the ripple, replacing the old wobbling
  // line grid.
  const boxX = Math.min(gx, backX);
  ctx.fillStyle = 'rgba(226,232,240,0.34)';
  ctx.fillRect(boxX, mouthTop, GOAL.depth, GOAL.mouth);
  const pattern = netPatternFor(ctx);
  if (pattern) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, mouthTop, GOAL.depth, GOAL.mouth);
    ctx.clip();
    if (ripple > 0) {
      ctx.translate(
        Math.sin(state.time * 34) * 5 * ripple * (right ? 1 : -1),
        Math.cos(state.time * 29) * 3 * ripple,
      );
    }
    // Fine, pale netting: the vendored texture is tiled at well under
    // half its native scale so the checks shrink to a mesh, and a
    // second pass offset by half a tile fills the texture's clear
    // band so no coarse racing-flag blocks or dark stripes remain.
    if (typeof DOMMatrix !== 'undefined' && pattern.setTransform) {
      pattern.setTransform(new DOMMatrix().scale(0.42));
    }
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = pattern;
    ctx.fillRect(boxX - 8, mouthTop - 8, GOAL.depth + 16, GOAL.mouth + 16);
    ctx.translate(0, 13);
    ctx.fillRect(boxX - 8, mouthTop - 8, GOAL.depth + 16, GOAL.mouth + 16);
    ctx.restore();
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

/** The sprite set for a player: blue/red outfield kits, the yellow
 * special kit for the human keeper, white for the CPU keeper. */
function kitSprites(p) {
  if (p.role === 'gk') return p.team === 'you' ? IMAGES.special : IMAGES.white;
  return p.team === 'you' ? IMAGES.blue : IMAGES.red;
}

// The CPU keeper's white kit washed out to a pale blob on the grass
// (and a tan-and-white mug when diving). His sprites are recoloured
// once, lazily, into a vivid purple kit: every near-white / pale
// lavender kit pixel is remapped to purple at its own brightness,
// while skin tones and shading pass through untouched. The result is
// cached per source image, so the per-frame cost is one drawImage.
const cpuKitCache = new Map();
function cpuKitImage(img) {
  if (!imageOk(img)) return img;
  let out = cpuKitCache.get(img);
  if (out) return out;
  try {
    out = document.createElement('canvas');
    out.width = img.naturalWidth;
    out.height = img.naturalHeight;
    const octx = out.getContext('2d');
    octx.drawImage(img, 0, 0);
    const data = octx.getImageData(0, 0, out.width, out.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      // Kit pixels are the whites and pale lavenders (blue channel at
      // least the red); skin tones carry far less blue and are kept.
      if (px[i + 3] > 0 && r > 170 && g > 170 && b >= r - 5) {
        const s = 0.3 + 0.7 * ((r + g + b) / 3 / 255);
        px[i] = Math.round(168 * s);
        px[i + 1] = Math.round(85 * s);
        px[i + 2] = Math.round(247 * s);
      }
    }
    octx.putImageData(data, 0, 0);
  } catch {
    out = img;
  }
  cpuKitCache.set(img, out);
  return out;
}

/** The sprite actually drawn for a player: the CPU keeper gets the
 * recoloured purple variant of his white kit. */
function drawnSprite(p, img) {
  if (p.role === 'gk' && p.team === 'cpu') return cpuKitImage(img);
  return img;
}

/** Position within the player's own squad (0 = keeper), for pose variety. */
function squadIndex(state, p) {
  let n = 0;
  for (const q of state.players) {
    if (q === p) return n;
    if (q.team === p.team) n += 1;
  }
  return n;
}

/** The pre-reskin vector figure, kept only as a fallback for a sprite
 * that failed to load. Assumes the caller already translated to the
 * player's position. */
function drawVectorPlayer(ctx, p) {
  const kit = kitFor(p);
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
  ctx.fillStyle = kit.body;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R - 2, 0, Math.PI * 2);
  ctx.strokeStyle = kit.trim;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c297';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawPlayer(ctx, state, p) {
  const moving = p.speedNow > 24;
  const bobY = moving ? Math.sin(p.bob * 2) * 1.7 : Math.sin(state.time * 2 + p.bob) * 0.5;
  const diving = p.diveT > 0;
  // Soft shadow: a long low ellipse under a diving body, the usual
  // round one under an upright player.
  ctx.beginPath();
  if (diving) {
    ctx.ellipse(p.x, p.y + 12, 42, 9, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(p.x, p.y + PLAYER_R + 3, PLAYER_R * 0.95, 5, 0, 0, Math.PI * 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  if (!diving && p.role === 'gk' && p.team === 'cpu') {
    // Contrast bed for the CPU keeper: a dark halo disc behind the
    // sprite so the figure separates from the grass at a glance.
    ctx.beginPath();
    ctx.arc(p.x, p.y + bobY, 27, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15,23,42,0.30)';
    ctx.fill();
  }
  const by = p.y + bobY;
  const kit = kitSprites(p) || [];
  const idx = squadIndex(state, p);
  ctx.save();
  ctx.translate(p.x, by);
  ctx.imageSmoothingEnabled = false;
  if (diving) {
    // Lying pose at four times native size — the old half-size draw
    // shrank the figure to a mug. A keeper's dive travels sideways
    // along his goalmouth, so his body is laid out horizontally
    // across it: the long axis stays level, kit end pointing infield
    // toward the pitch, never rotated upright along the dive travel.
    const diveCount = Math.max(1, kit.length - 10);
    const img = kit[10 + (idx % diveCount)];
    const ang = p.role === 'gk'
      ? (p.team === 'you' ? Math.PI : 0)
      : p.speedNow > 20
        ? Math.atan2(p.vy, p.vx)
        : p.diveDir !== 0 ? p.diveDir * Math.PI / 2 : p.face;
    ctx.rotate(ang);
    const shown = drawnSprite(p, img);
    if (imageOk(img)) {
      // A dark capsule backing, a few pixels proud of the sprite all
      // round, binds the kit and body blocks into one outlined lying
      // figure and lifts it off the grass.
      rr(ctx, -42, -30, 84, 60, 28);
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.fill();
      ctx.drawImage(shown, -38, -26, 76, 52);
    } else drawVectorPlayer(ctx, p);
  } else {
    // Upright kit sprite at twice native size, rotated to facing (the
    // sprite's forward is its top edge, hence the quarter turn).
    const img = kit[p.role === 'gk' ? 0 : (idx - 1) % 10];
    ctx.rotate(p.face + Math.PI / 2);
    const shown = drawnSprite(p, img);
    if (imageOk(img)) ctx.drawImage(shown, -21, -31, 42, 62);
    else drawVectorPlayer(ctx, p);
  }
  ctx.restore();
  // Facing tick: the upright sprite is near-symmetric, so the tick still
  // carries the facing read — it now starts at the sprite's front edge.
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(p.face) * (PLAYER_R + 12), by + Math.sin(p.face) * (PLAYER_R + 12));
  ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER_R + 24), by + Math.sin(p.face) * (PLAYER_R + 24));
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (p === state.controlled && state.phase === 'play') {
    // Ring sized to enclose the sprite in any facing direction.
    ctx.beginPath();
    ctx.arc(p.x, by, PLAYER_R + 20, 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (state.fx.switchFlashT > 0) {
      ctx.beginPath();
      ctx.arc(p.x, by, PLAYER_R + 20 + (0.25 - state.fx.switchFlashT) * 60, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(253,224,71,${state.fx.switchFlashT * 2.4})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const ty = by - PLAYER_R - 35 + Math.sin(state.time * 5) * 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 6, ty);
    ctx.lineTo(p.x + 6, ty);
    ctx.lineTo(p.x, ty + 8);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
  }
  if (p.stumbleT > 0) {
    ctx.font = `700 13px ${FONT_FUTURE}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('!', p.x, by - PLAYER_R - 26);
  }
}

// Renderer-local ball roll accumulation (position last frame + total
// distance travelled), used only to animate the ball sprite.
const ballRoll = { x: null, y: null, dist: 0 };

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
  // Shadow separates as the ball lifts. Only the trail and the ground
  // shadow live in this pass — the ball sprite itself is drawn later,
  // above every player, by drawBallSprite.
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 9, BALL_R * (1 - ball.z / 300), 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0,0,0,${0.3 - ball.z / 1400})`;
  ctx.fill();
}

/** The ball sprite itself, drawn above the player layer (and above
 * the aim arrow) so a dribbled ball is always a complete, instantly
 * findable circle at the carrier's feet, never a smudge half-hidden
 * behind the carrier's sprite. A dark rim keeps the pale ball
 * separated from kits, line paint and its own shadow. */
function drawBallSprite(ctx, state) {
  const { ball } = state;
  const r = 12 * (1 + ball.z / 170);
  const by = ball.y - ball.z * 0.55;
  // Rolling read: accumulate travel distance (renderer-local visual
  // state; the world is never touched). The frame cycles and the sprite
  // rotates in proportion to distance covered.
  if (ballRoll.x !== null) {
    ballRoll.dist += Math.hypot(ball.x - ballRoll.x, ball.y - ballRoll.y);
  }
  ballRoll.x = ball.x;
  ballRoll.y = ball.y;
  const frame = IMAGES.balls ? IMAGES.balls[Math.floor(ballRoll.dist / 9) % 4] : null;
  if (imageOk(frame)) {
    ctx.save();
    ctx.translate(ball.x, by);
    ctx.rotate(ballRoll.dist / 12);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame, -r, -r, r * 2, r * 2);
    ctx.restore();
    // Crisp dark rim: the full circle reads at a glance wherever the
    // ball sits — over a kit, over line paint, over its own shadow.
    ctx.beginPath();
    ctx.arc(ball.x, by, r - 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(15,23,42,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    const vr = BALL_R * (1 + ball.z / 170);
    ctx.beginPath();
    ctx.arc(ball.x, by, vr, 0, Math.PI * 2);
    ctx.fillStyle = COLOURS.ball;
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#334155';
    for (const [dx, dy] of [[-0.3, -0.2], [0.35, 0.1], [0, 0.42]]) {
      ctx.beginPath();
      ctx.arc(ball.x + dx * vr, by + dy * vr, vr * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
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
  // Kenney Future runs much wider than the old system font, so the
  // labels, score and clock use slightly smaller sizes and adjusted
  // centres to keep clear gaps inside the same 300x44 pill (widths
  // measured in-browser, worst case a two-digit score).
  ctx.font = `800 18px ${FONT_FUTURE}`;
  ctx.fillStyle = '#60a5fa';
  ctx.fillText('YOU', -114, 1);
  ctx.fillStyle = '#f87171';
  ctx.fillText('CPU', 114, 1);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 20px ${FONT_FUTURE}`;
  ctx.fillText(`${state.score.you} – ${state.score.cpu}`, 0, 1);
  ctx.font = `700 16px ${FONT_FUTURE}`;
  ctx.fillStyle = state.clock <= 15 && state.phase === 'play' ? '#fca5a5' : '#e2e8f0';
  ctx.fillText(formatClock(state.clock), 63, 1);
  ctx.restore();

  if (state.label.t > 0 && state.phase === 'play') {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.label.t * 2);
    ctx.fillStyle = 'rgba(9,13,19,0.8)';
    const w = 190;
    rr(ctx, CENTRE.x - w / 2, 66, w, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = `700 16px ${FONT_FUTURE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.label.text, CENTRE.x, 82);
    ctx.restore();
  }
  if (state.phase === 'play' && state.elapsed < HINT_SECONDS) {
    ctx.save();
    ctx.globalAlpha = state.elapsed > HINT_SECONDS - 3 ? (HINT_SECONDS - state.elapsed) / 3 : 0.85;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 15px ${FONT_FUTURE_NARROW}`;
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
  ctx.font = `900 74px ${FONT_FUTURE}`;
  ctx.fillText('POCKET PITCH', CENTRE.x, 218);
  ctx.fillStyle = '#4ade80';
  ctx.font = `700 25px ${FONT_FUTURE}`;
  ctx.fillText('Click to kick off', CENTRE.x, 292);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `600 19px ${FONT_FUTURE}`;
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
  ctx.font = `900 92px ${FONT_FUTURE}`;
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(9,13,19,0.85)';
  ctx.strokeText('GOAL!', 0, 0);
  ctx.fillStyle = colour;
  ctx.fillText('GOAL!', 0, 0);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 22px ${FONT_FUTURE}`;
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
  ctx.font = `900 68px ${FONT_FUTURE}`;
  ctx.fillText(result, CENTRE.x, 268);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 40px ${FONT_FUTURE}`;
  ctx.fillText(`YOU ${state.score.you} – ${state.score.cpu} CPU`, CENTRE.x, 348);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 19px ${FONT_FUTURE}`;
  ctx.fillText('Full time', CENTRE.x, 396);
  // Play Again: the UI pack's blue button stretched to the existing
  // button rectangle (click geometry in config/main is unchanged);
  // the vector pill remains as a fallback if the graphic failed.
  if (imageOk(IMAGES.buttonBlue)) {
    ctx.drawImage(IMAGES.buttonBlue, PLAY_AGAIN_RECT.x, PLAY_AGAIN_RECT.y, PLAY_AGAIN_RECT.w, PLAY_AGAIN_RECT.h);
  } else {
    ctx.fillStyle = '#2563eb';
    rr(ctx, PLAY_AGAIN_RECT.x, PLAY_AGAIN_RECT.y, PLAY_AGAIN_RECT.w, PLAY_AGAIN_RECT.h, 12);
    ctx.fill();
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 22px ${FONT_FUTURE}`;
  ctx.fillText('Play Again', CENTRE.x, PLAY_AGAIN_RECT.y + PLAY_AGAIN_RECT.h / 2 + 1);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 16px ${FONT_FUTURE}`;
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
  drawBall(ctx, state);
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
  drawChargeUi(ctx, state);
  drawBallSprite(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();

  drawScoreboard(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  if (state.phase === 'goal') drawGoalBanner(ctx, state);
  if (state.phase === 'fulltime') drawFulltime(ctx, state);
}


