// Take the four entry screenshots as real renders of the game in Chromium.
// Usage: node tools/shots.mjs   (needs playwright-core; see PLAYWRIGHT_CORE
// env or a checkout in /tmp/mountain-tools, plus a Chromium build in
// ~/.cache/ms-playwright)

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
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
const port = 8127;
const server = spawn('node', ['serve.ts'], {
  cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
const errors = [];
const external = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('request', (r) => {
  if (!r.url().startsWith(`http://localhost:${port}`)) external.push(r.url());
});

for (const shot of shots) {
  await page.goto(`http://localhost:${port}/${shot.query}`, { waitUntil: 'load' });
  await page.waitForTimeout(650);
  const path = join(root, 'screenshots', shot.name);
  await page.screenshot({ path, type: 'jpeg', quality: 86 });
  const bytes = statSync(path).size;
  console.log(`${shot.name}: ${(bytes / 1024).toFixed(1)} KiB ${bytes <= 262144 ? 'OK' : 'OVER 256 KiB'}`);
}
await browser.close();
server.kill();
if (external.length) { console.error('external requests:', external); process.exit(1); }
if (errors.length) { console.error('page errors:', errors); process.exit(1); }
console.log('screenshots done, zero page errors, zero external requests');
