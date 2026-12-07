// Pocket Pitch reskin assets: preloads every vendored Kenney sprite and
// UI graphic (all CC0, paths relative to this module, zero network use
// beyond the game's own files) and exposes one readiness promise. Boot
// waits on that promise, so neither the live loop nor the frozen ?shot=
// staging can ever draw a half-loaded frame.

const assetUrl = (rel) => new URL(`../assets/${rel}`, import.meta.url).href;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function kitPaths(kit, count) {
  const list = [];
  for (let i = 1; i <= count; i++) list.push(`players/player_${kit}_${pad2(i)}.png`);
  return list;
}

// Every image the renderer draws, grouped the way render.js consumes them.
// Player kits: indices 0..9 are upright poses, 10.. are the lying/dive
// poses (blue/red/white carry four, special carries two).
export const IMAGE_PATHS = {
  blue: kitPaths('blue', 14),
  red: kitPaths('red', 14),
  white: kitPaths('white', 14),
  special: kitPaths('special', 12),
  balls: ['ball_1.png', 'ball_2.png', 'ball_3.png', 'ball_4.png'],
  netWide: 'net_wide.png',
  netSide: 'net_side.png',
  netFlat: 'net_flat.png',
  flag: 'flag_checkered.png',
  cardYellow: 'card_yellow.png',
  cardRed: 'card_red.png',
  buttonBlue: 'ui/button_blue.png',
  buttonGrey: 'ui/button_grey.png',
  panel: 'ui/panel.png',
};

// Canvas font stacks for the UI pack's typefaces. The family names match
// the fonts' internal names, so the same stacks also work with the
// @font-face rules in index.html.
export const FONT_FUTURE = '"Kenney Future", system-ui, sans-serif';
export const FONT_FUTURE_NARROW = '"Kenney Future Narrow", "Kenney Future", system-ui, sans-serif';

// Live image objects, filled in as the loader runs. Groups that hold a
// list of paths become arrays in the same order; single paths stay single.
export const IMAGES = {};

let resolveReady;
export const assetsReady = new Promise((resolve) => { resolveReady = resolve; });
export let assetsSettled = false;

function loadOne(rel) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    // A missing file must never deadlock boot: settle with the (broken)
    // image and let the renderer's vector fallbacks show instead.
    img.onerror = () => resolve(img);
    img.src = assetUrl(rel);
    return img;
  });
}

// Registers both UI fonts with the document so canvas text can use them.
// FontFace.load() resolves even on failure (the stack then falls back to
// system-ui), so fonts can never deadlock boot either.
async function loadFonts() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return;
  const faces = [
    new FontFace('Kenney Future', `url("${assetUrl('ui/font_future.ttf')}")`),
    new FontFace('Kenney Future Narrow', `url("${assetUrl('ui/font_future_narrow.ttf')}")`),
  ];
  await Promise.all(faces.map(async (face) => {
    try {
      const loaded = await face.load();
      document.fonts.add(loaded);
    } catch {
      // Fall back silently: canvas stacks name system-ui after the family.
    }
  }));
}

async function loadAll() {
  const jobs = [loadFonts()];
  for (const [key, value] of Object.entries(IMAGE_PATHS)) {
    if (Array.isArray(value)) {
      IMAGES[key] = [];
      value.forEach((rel, i) => {
        jobs.push(loadOne(rel).then((img) => { IMAGES[key][i] = img; }));
      });
    } else {
      jobs.push(loadOne(value).then((img) => { IMAGES[key] = img; }));
    }
  }
  await Promise.all(jobs);
  assetsSettled = true;
  resolveReady();
}

if (typeof Image !== 'undefined') {
  loadAll();
} else {
  // Non-browser context (e.g. a Node import check): nothing to preload.
  assetsSettled = true;
  resolveReady();
}

/** True once an image object exists and finished loading without error. */
export function imageOk(img) {
  return Boolean(img) && img.complete && img.naturalWidth > 0;
}
