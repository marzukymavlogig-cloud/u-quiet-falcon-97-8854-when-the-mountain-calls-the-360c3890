// Browser shell: keyboard in, ASCII out. All rules live in engine.js; this
// file owns screens (title / play / help / end), input modes (move, shove,
// throw, dash, examine), event flashes and sound cues.

import { dailySeed } from './random.js';
import {
  createGame, tryMove, shove, throwStone, waveFirebrand, ringBell,
  drinkPotion, waitTurn, dash, examineTile,
} from './engine.js';
import { drawGame, drawTitle, drawHelp, drawEnd, STAGE_W, STAGE_H } from './render.js';
import { ensureAudio, playCue, toggleMute, setStorm } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

const ui = {
  screen: 'title', // title | play | help
  mode: 'play',    // play | shove | throw | dash | examine
  seedText: params.get('seed') || dailySeed(),
  editingSeed: false,
  cursor: { x: 0, y: 0 },
  examineText: '',
  flashes: [],
  shake: 0,
  time: 0,
};
let game = createGame(ui.seedText);
let lastPhase = game.phase;

const shotName = params.get('shot');
if (shotName) {
  ui.seedText = params.get('seed') || 'mountain-calls-1';
  game = createGame(ui.seedText);
  const staged = applyShot(game, shotName);
  ui.screen = staged.screen;
  lastPhase = game.phase;
}

function newRun(seedText) {
  ui.seedText = seedText;
  game = createGame(seedText);
  ui.screen = 'play';
  ui.mode = 'play';
  ui.flashes = [];
  lastPhase = game.phase;
  setStorm(false);
}

function randomSeedText() {
  const words = ['falcon', 'summit', 'ember', 'frost', 'ridge', 'hollow', 'pine', 'storm', 'relic', 'bell'];
  return `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

const DIRS = {
  arrowup: [0, -1], w: [0, -1], k: [0, -1],
  arrowdown: [0, 1], s: [0, 1], j: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0], h: [-1, 0],
  arrowright: [1, 0], d: [1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
};
// Note: 'b' is bell and 'f' firebrand in play mode; diagonal vi-keys y/u/n
// work, and south-west is Shift+B's shove alternative via arrow keys.

function drainEvents() {
  for (const ev of game.events.splice(0)) {
    playCue(ev.type);
    if (ev.type === 'hurt' || ev.type === 'slam' || ev.type === 'crash') ui.shake = 7;
    if (ev.type === 'shift') ui.shake = 5;
    const flashText = {
      hit: 'hit!', kill: 'down!', hurt: 'ouch!', gear: 'gear!', clue: 'clue!',
      objective: 'QUEST!', fire: 'FWOOSH', bell: 'BONG', potion: '+8',
      shove: 'shove!', dash: 'dash!', rest: 'rested', win: 'HOME!',
    }[ev.type];
    if (flashText && ev.x !== undefined) {
      ui.flashes.push({
        text: flashText, x: ev.x, y: ev.y, age: 0,
        color: ev.type === 'hurt' ? '#ff6b6b' : '#ffd75e',
      });
    }
  }
  if (game.phase !== lastPhase) {
    lastPhase = game.phase;
    setStorm(game.storm);
  }
}

function questPreview() {
  const preview = createGame(ui.seedText || 'mountain');
  return preview.quest.title;
}

function onKey(ev) {
  const key = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(key)) ev.preventDefault();
  ensureAudio();

  if (ui.screen === 'help') {
    if (key === '?' || key === 'escape' || key === 'enter') ui.screen = 'play';
    return;
  }

  if (ui.screen === 'title') {
    if (ui.editingSeed) {
      if (key === 'enter') { ui.editingSeed = false; newRun(ui.seedText.trim() || dailySeed()); }
      else if (key === 'escape' || key === 'tab') ui.editingSeed = false;
      else if (key === 'backspace') ui.seedText = ui.seedText.slice(0, -1);
      else if (ev.key.length === 1 && ui.seedText.length < 32) ui.seedText += ev.key;
      return;
    }
    if (key === 'enter') newRun(ui.seedText.trim() || dailySeed());
    else if (key === 'tab') { ui.editingSeed = true; ui.seedText = ''; }
    else if (key === 'r') ui.seedText = randomSeedText();
    else if (key === '?') { ui.screen = 'help'; }
    return;
  }

  // play screen
  if (game.phase !== 'play') {
    if (key === 'enter') newRun(randomSeedText());
    else if (key === 'r') newRun(game.seed);
    return;
  }

  if (ui.mode === 'examine') {
    const dir = DIRS[key];
    if (dir) {
      ui.cursor.x = Math.max(0, Math.min(45, ui.cursor.x + dir[0]));
      ui.cursor.y = Math.max(0, Math.min(22, ui.cursor.y + dir[1]));
      ui.examineText = examineTile(game, ui.cursor.x, ui.cursor.y);
    } else if (key === 'escape' || key === 'x' || key === 'enter') {
      ui.mode = 'play';
    }
    return;
  }

  if (ui.mode === 'throw' || ui.mode === 'shove' || ui.mode === 'dash') {
    const dir = DIRS[key];
    if (key === 'escape') { ui.mode = 'play'; return; }
    if (!dir) return;
    const mode = ui.mode;
    ui.mode = 'play';
    if (mode === 'throw') throwStone(game, dir[0], dir[1]);
    else if (mode === 'shove') shove(game, dir[0], dir[1]);
    else dash(game, dir[0], dir[1]);
    drainEvents();
    return;
  }

  if (key === '?') { ui.screen = 'help'; return; }
  if (key === 'm') { toggleMute(); return; }
  if (key === 't') { ui.mode = 'throw'; return; }
  if (key === 'f') { waveFirebrand(game); drainEvents(); return; }
  if (key === 'b') { ringBell(game); drainEvents(); return; }
  if (key === 'q') { drinkPotion(game); drainEvents(); return; }
  if (key === '.') { waitTurn(game); drainEvents(); return; }
  if (key === ' ') { ui.mode = 'dash'; return; }
  if (key === 'x') {
    ui.mode = 'examine';
    ui.cursor = { x: game.player.x, y: game.player.y };
    ui.examineText = 'You (@). Move the cursor over a foe, tile or item to read it.';
    return;
  }
  const dir = DIRS[key];
  if (dir) {
    if (ev.shiftKey) shove(game, dir[0], dir[1]);
    else tryMove(game, dir[0], dir[1]);
    drainEvents();
  }
}

window.addEventListener('keydown', onKey);
canvas.addEventListener('pointerdown', () => { canvas.focus(); ensureAudio(); });
canvas.focus();

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  ui.time = now;
  ui.shake = Math.max(0, ui.shake - dt * 0.03);
  ui.flashes = ui.flashes.filter(f => (f.age += dt) < 750);
  ctx.clearRect(0, 0, STAGE_W, STAGE_H);
  if (ui.screen === 'title') drawTitle(ctx, ui, questPreview());
  else if (ui.screen === 'help') { drawGame(ctx, game, ui); drawHelp(ctx); }
  else if (game.phase !== 'play') drawEnd(ctx, game, ui);
  else drawGame(ctx, game, ui);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for automated play-testing (read-only state + the real key handler).
window.__mountain = {
  get game() { return game; },
  get ui() { return ui; },
  newRun,
};
