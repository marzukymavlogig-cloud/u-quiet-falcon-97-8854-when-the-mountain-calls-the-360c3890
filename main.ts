// When the Mountain Calls — the make.fun entry program (Node 22,
// standard library only).
//
// The game lives in this directory's game/ folder: plain static files a
// desktop browser loads offline (game/index.html plus its ES modules —
// random, world, engine, render, audio, shots, main — with no library and
// no network request). One adventurer (@) crosses a seeded mountain pass of
// nine connected ASCII regions, one keyboard turn at a time. Each seed sets
// a single quest (recover a relic, break a curse, or drive out a beast), a
// true clue points the way, the gear you find gets you past the danger, the
// pass changes when you turn back through it, and death ends the run.
// Every enemy telegraphs its next move, so ordinary encounters are tactical
// decisions: sidestep, break cover lines, shove, burn, ring, brace, flee.
//
// This program hands the game in: it copies game/ and screenshots/ from
// beside this file to the output directory and writes dossier.json, the
// summary the judge reads, with the vendored make.fun library.
//
// Play locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// It reads only files beside itself (via import.meta.url), so it runs from
// any working directory, and two runs write identical bytes.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameIndex = join(here, 'game', 'index.html');
if (!existsSync(gameIndex)) {
  console.error(`main.ts: ${gameIndex} not found — the game must sit in game/ beside main.ts`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: at most 4 screenshots of 256 KiB, game/
// within 993 entries and 48 MiB, paths within 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  console.log(
    `When the Mountain Calls handed in: game/ + ${shots.length} screenshots (${shots.join(', ')}), `
    + `dossier.json ${dossier.byteLength.toLocaleString('en-US')} bytes -> ${out}`,
  );
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('Fix the named file, then run again — the grader keeps its own run output.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
