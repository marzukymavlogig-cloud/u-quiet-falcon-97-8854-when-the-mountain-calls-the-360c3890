// Browser play-test: drives the real keyboard handler in Chromium through
// title -> seed entry -> movement -> modes -> help -> death -> restart, and
// asserts on live game state. Zero console errors, zero external requests.
// Usage: node tools/playtest.mjs

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
let chromium;
for (const candidate of [process.env.PLAYWRIGHT_CORE, 'playwright-core', '/tmp/mountain-tools/node_modules/playwright-core']) {
  if (!candidate) continue;
  try { ({ chromium } = require(candidate)); break; } catch { /* next */ }
}
if (!chromium) { console.error('playwright-core not found'); process.exit(1); }

const executablePath = process.env.CHROME_PATH
  ?? join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const port = 8128;
const server = spawn('node', ['serve.ts'], {
  cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
const errors = [], external = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('request', (r) => {
  if (!r.url().startsWith(`http://localhost:${port}`)) external.push(r.url());
});

let passed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { console.error(`FAIL: ${name}`); process.exitCode = 1; }
}
const state = () => page.evaluate(() => {
  const m = window.__mountain;
  return {
    screen: m.ui.screen, mode: m.ui.mode, phase: m.game.phase,
    seed: m.game.seed, quest: m.game.questType, turn: m.game.turn,
    x: m.game.player.x, y: m.game.player.y, region: m.game.player.region,
    hp: m.game.player.hp, gear: [...m.game.player.gear],
    examine: m.ui.examineText,
  };
});

await page.goto(`http://localhost:${port}/?seed=playtest-1`, { waitUntil: 'load' });
await page.waitForTimeout(400);
let s = await state();
check('title screen first', s.screen === 'title');
check('seed from URL', s.seed === 'playtest-1');

await page.keyboard.press('Tab');
await page.keyboard.type('falcon-7');
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
s = await state();
check('typed seed starts run', s.screen === 'play' && s.seed === 'falcon-7');
check('starts at trailhead', s.region === 6 && s.hp === 24);

const startX = s.x;
for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
s = await state();
check('arrow keys move and spend turns', s.x > startX && s.turn >= 3);

await page.keyboard.press('.');
s = await state();
check('brace spends a turn', s.turn >= 4);

await page.keyboard.press('t');
s = await state();
check('throw mode opens', s.mode === 'throw');
await page.keyboard.press('Escape');
s = await state();
check('escape cancels throw', s.mode === 'play');

await page.keyboard.press('x');
await page.keyboard.press('ArrowRight');
s = await state();
check('examine cursor reads tile', s.mode === 'examine' && s.examine.length > 5);
await page.keyboard.press('Escape');

await page.keyboard.press('?');
s = await state();
check('help opens', s.screen === 'help');
await page.keyboard.press('Escape');
s = await state();
check('help closes back to play', s.screen === 'play');

await page.keyboard.press('f'); // no firebrand yet: hint, no crash
await page.keyboard.press('b'); // no bell yet
await page.keyboard.press('q'); // full hp: refused
s = await state();
check('gear keys without gear are safe', s.phase === 'play' && s.hp === 24);

// Walk east a long way: region travel or at least many turns without error.
for (let i = 0; i < 40; i++) await page.keyboard.press('d');
s = await state();
check('long walk survives', s.phase === 'play' || s.phase === 'dead');

// Force death through the real state, then restart with Enter.
await page.evaluate(() => { window.__mountain.game.player.hp = 1; });
await page.keyboard.press('.');
await page.evaluate(() => {
  const g = window.__mountain.game;
  g.phase = 'dead';
});
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
s = await state();
check('enter after death starts a new run', s.screen === 'play' && s.phase === 'play' && s.hp === 24);

// Shot presets render.
for (const shot of ['cover', 'title', 'deep', 'win']) {
  await page.goto(`http://localhost:${port}/?shot=${shot}&seed=mountain-calls-1`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  s = await state();
  check(`shot=${shot} renders`, shot === 'title' ? s.screen === 'title' : s.screen === 'play');
}

await browser.close();
server.kill();
check('zero page errors', errors.length === 0);
check('zero external requests', external.length === 0);
if (errors.length) console.error(errors);
if (external.length) console.error(external);
console.log(`${passed} browser checks passed${process.exitCode ? ' (with failures above)' : ''}`);
