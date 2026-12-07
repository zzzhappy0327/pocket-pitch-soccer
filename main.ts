// Pocket Pitch entry program: copies game/ and screenshots/ beside this file
// into the output directory and writes dossier.json there with the vendored
// make.fun library. Standard library only.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, readGameTree } from './vendor/makefun-game.ts';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const rootDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Looks for every refusal the dossier builder would raise, not just the first. */
function collectRefusals(dir: string): { refusals: string[]; dossier: Uint8Array | null } {
  const refusals: string[] = [];
  let dossier: Uint8Array | null = null;
  try {
    dossier = buildDossier(dir, CAPS);
  } catch (err) {
    refusals.push(`buildDossier: ${(err as Error).message}`);
  }

  // Independent probes, so one refusal cannot hide the others.
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    refusals.push('game/: missing or not a directory');
  } else {
    try {
      const tree = readGameTree(gameDir, {});
      if (tree.count > CAPS.game_max_files) {
        refusals.push(`game/: ${tree.count} entries, over the ${CAPS.game_max_files} allowed (game_max_files)`);
      }
      if (tree.totalBytes > CAPS.game_max_bytes) {
        refusals.push(`game/: ${tree.totalBytes} bytes, over the ${CAPS.game_max_bytes} allowed (game_max_bytes)`);
      }
      for (const f of tree.files) {
        const pathBytes = Buffer.byteLength(f.path, 'utf8');
        if (pathBytes > CAPS.game_path_max_bytes) {
          refusals.push(`game/${f.path}: a path of ${pathBytes} bytes, over the ${CAPS.game_path_max_bytes} allowed (game_path_max_bytes)`);
        }
      }
      if (!tree.files.some((f) => f.path === 'index.html')) {
        refusals.push('game/index.html: no such file');
      }
    } catch (err) {
      refusals.push(`game tree: ${(err as Error).message}`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    refusals.push('screenshots/: missing or not a directory');
  } else {
    const images = readdirSync(shotsDir).filter((name) => !name.startsWith('.'));
    if (images.length === 0) refusals.push('screenshots/: holds no image');
    if (images.length > CAPS.screenshots.max) {
      refusals.push(`screenshots/: ${images.length} images, over the ${CAPS.screenshots.max} allowed (screenshots.max)`);
    }
    for (const name of images) {
      const bytes = readFileSync(join(shotsDir, name));
      if (bytes.length > CAPS.screenshots.max_bytes) {
        refusals.push(`screenshots/${name}: ${bytes.length} bytes, over the ${CAPS.screenshots.max_bytes} allowed (screenshots.max_bytes)`);
      }
      const isPng = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      if (!isPng && !isJpeg) refusals.push(`screenshots/${name}: neither PNG nor JPEG`);
    }
  }
  return { refusals, dossier };
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  for (const name of ['game', 'screenshots']) {
    const from = join(rootDir, name);
    if (existsSync(from)) cpSync(from, join(outputDir, name), { recursive: true });
  }
  const { refusals, dossier } = collectRefusals(outputDir);
  if (dossier === null || refusals.length > 0) {
    for (const refusal of refusals) console.error(`refused: ${refusal}`);
    process.exit(1);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
}

main();

