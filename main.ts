// Hand-in program for "When the Mountain Calls".
//
// The grader runs this file with Node 22 in a sandbox with no network.
// Its whole job is to stage the entry into the output directory:
//   game/         the static browser game, copied byte for byte
//   screenshots/  the cover-first renders of that game
//   dossier.json  the judge-facing summary built by the kit library
//
// The dossier bytes must match what the gate rebuilds from the same
// game/ and screenshots/, so this program never assembles that JSON
// itself; it asks buildDossier from vendor/makefun-game.ts, handing
// it the caps this competition publishes (160 KiB of source text,
// at most 4 screenshots of 256 KiB each, a game tree of at most
// 993 entries / 48 MiB, paths up to 1000 UTF-8 bytes).

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The repository root is wherever this file sits, not the caller's
// working directory: the sandbox may launch us from anywhere.
const repoRoot = dirname(fileURLToPath(import.meta.url));

// MAKEFUN_OUTPUT_DIR names the destination; /output is the sandbox
// default when the variable is absent.
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const CAPS = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  throw new Error(`mountain-calls hand-in: ${message}`);
}

// Refuse destinations that would eat the sources we are about to copy:
// the output may not be the repo itself, nor live inside game/ or
// screenshots/, nor contain the repo.
function checkDestination(): void {
  const root = resolve(repoRoot);
  if (outDir === root) fail('output directory is the repository root');
  for (const part of ['game', 'screenshots']) {
    const guarded = join(root, part);
    if (outDir === guarded || outDir.startsWith(guarded + sep)) {
      fail(`output directory sits inside ${part}/`);
    }
  }
  if (root.startsWith(outDir + sep)) fail('output directory contains the repository');
}

// Copy one tree of plain files. Entries are visited in name order so
// repeated runs stage the same layout, and anything that is not a
// regular file or directory (a symlink, say) stops the hand-in
// instead of being followed into unknown territory.
function stageTree(fromDir: string, toDir: string): number {
  let copied = 0;
  mkdirSync(toDir, { recursive: true });
  const names = readdirSync(fromDir).sort();
  for (const name of names) {
    const from = join(fromDir, name);
    const to = join(toDir, name);
    const info = lstatSync(from);
    if (info.isDirectory()) {
      copied += stageTree(from, to);
    } else if (info.isFile()) {
      copyFileSync(from, to);
      copied += 1;
    } else {
      fail(`${from} is neither a plain file nor a directory`);
    }
  }
  return copied;
}

// Cheap preflight against the gate's published shape, so a broken
// entry fails here with a plain reason instead of only at grading:
// an index.html the browser can open, and 3 or 4 screenshots that
// each fit the per-image cap. Hidden files are ignored, matching
// how the dossier builder treats names starting with a dot.
function preflight(): void {
  const indexPath = join(repoRoot, 'game', 'index.html');
  if (!existsSync(indexPath) || !lstatSync(indexPath).isFile()) {
    fail('game/index.html is missing');
  }
  const indexBytes = lstatSync(indexPath).size;
  if (indexBytes > 1024 * 1024) {
    fail(`game/index.html is ${indexBytes} bytes, over the 1 MiB cap`);
  }
  const shots = readdirSync(join(repoRoot, 'screenshots'))
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (shots.length < 3 || shots.length > CAPS.screenshots.max) {
    fail(`expected 3 or 4 screenshots, found ${shots.length}`);
  }
  for (const name of shots) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g)$/i.test(name)) {
      fail(`screenshot name ${name} is not a plain PNG/JPEG name`);
    }
    const bytes = lstatSync(join(repoRoot, 'screenshots', name)).size;
    if (bytes > CAPS.screenshots.max_bytes) {
      fail(`screenshot ${name} is ${bytes} bytes, over the 256 KiB cap`);
    }
  }
}

function main(): void {
  checkDestination();
  for (const part of ['game', 'screenshots']) {
    if (!existsSync(join(repoRoot, part))) fail(`missing ${part}/ next to main.ts`);
  }
  preflight();

  // Build the dossier from the sources as they stand in the repo,
  // before anything is staged, so a bad tree fails before we write.
  const dossier = buildDossier(repoRoot, CAPS);
  if (dossier.length > 1536 * 1024) {
    fail(`dossier.json would be ${dossier.length} bytes, over the 1.5 MiB cap`);
  }

  mkdirSync(outDir, { recursive: true });
  // Clear only the three things this program owns, so a rerun into
  // the same directory cannot leave stale files behind.
  for (const part of ['game', 'screenshots', 'dossier.json']) {
    rmSync(join(outDir, part), { recursive: true, force: true });
  }

  const gameFiles = stageTree(join(repoRoot, 'game'), join(outDir, 'game'));
  const shotFiles = stageTree(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(
    `staged ${gameFiles} game file(s), ${shotFiles} screenshot(s), ` +
      `dossier.json ${dossier.length} byte(s) -> ${outDir}`,
  );
}

main();
