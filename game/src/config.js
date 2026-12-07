// Pocket Pitch configuration: view, pitch geometry, colours and tuning.
// Pure data — no DOM access at import time, so Node can load this module.

export const VIEW = { w: 1280, h: 720 };

// The pitch rectangle in canvas pixels. Goals sit on the left/right edges.
export const PITCH = { x: 100, y: 84, w: 1080, h: 552 };
export const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

export const GOAL = {
  mouth: 148, // gap between the posts, centred on each goal line
  depth: 36, // how far the net box extends behind the line
  postR: 5,
};

export const MATCH_SECONDS = 180; // 3:00
export const GOAL_CELEBRATION_SECONDS = 1.6;
export const HINT_SECONDS = 20;

export const PLAYER_R = 14;
export const BALL_R = 8;

export const COLOURS = {
  surround: '#17202a',
  surroundEdge: '#0d1218',
  grassA: '#2e8b3f',
  grassB: '#2a813a',
  line: 'rgba(255,255,255,0.92)',
  you: '#2563eb',
  youDark: '#1e40af',
  cpu: '#dc2626',
  cpuDark: '#991b1b',
  keeperYou: '#facc15',
  keeperCpu: '#4b5563',
  shortsYou: '#172554',
  shortsCpu: '#450a0a',
  shortsKeeper: '#111827',
  ball: '#f8fafc',
  boardBg: '#f1f5f9',
};

// Tuning constants. Every value is a [PLACEHOLDER] hypothesis chosen for a
// readable arcade feel: fast enough to be lively, slow enough to aim.
export const TUNE = {
  playerSpeed: 208, // px/s, top speed of an outfielder
  keeperSpeed: 235,
  sprintMult: 1.35,
  accel: 1500, // px/s^2 toward the desired velocity
  dribbleGap: 5, // px between carrier and ball at rest touches
  sprintTouchGap: 17, // sprinting pushes touches this far ahead
  chargeSeconds: 0.6, // hold time for a full-power shot
  shotBaseSpeed: 360,
  shotPowerSpeed: 660, // added at full charge
  loftThreshold: 0.5, // charge fraction where shots start to lift
  loftSpeed: 300, // vertical speed of a fully charged shot
  gravity: 980,
  ballFriction: 1.15, // exponential ground damping, per second
  passSpeed: 500,
  tackleRange: 24,
  tackleCooldown: 1.1,
  lungeSpeed: 470,
  lungeSeconds: 0.18,
  stumbleSeconds: 0.35,
  scrambleSeconds: 0.22, // possession cannot settle during a scramble
  pickupSpeed: 300, // a loose ball faster than this cannot be picked up
  keeperReach: 34,
  keeperCatchSpeed: 560, // shots at or under this speed can be caught
  keeperHoldSeconds: 1.0,
  cpuShootRange: 215, // the CPU only shoots when genuinely close in
  cpuChargeSeconds: 0.85, // planted wind-up before a CPU shot; time to be closed down
  cpuDribbleSpeed: 176, // slower than a defender, so pressure can catch up
  cpuStealChance: 0.22, // shoulder-steal success odds for the CPU presser
  cpuStealCooldown: 1.6, // a missed CPU steal costs real recovery time
  containDistance: 95, // the second defender contains at least this far off the carrier
  cpuPressPassDist: 72, // a pressed CPU carrier passes inside this distance
};

// Fictional advertising boards for the top and bottom edges.
export const BOARDS = [
  'POCKET COLA', 'MUSE BOOTS', 'PIXEL AIR', 'GOAL! SNACKS',
  'TURBO TURF', 'NOODLE CUP', 'BYTE ENERGY', 'CLOUD KICKS',
];

export const PLAY_AGAIN_RECT = { x: 528, y: 452, w: 224, h: 54 };

