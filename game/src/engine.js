// Turn engine for When the Mountain Calls. Pure logic, no DOM: the browser
// shell and the Node test-suite drive exactly the same rules.
//
// The tactical heart is telegraphed intent. Every enemy shows what it will
// do next turn — the ram paws the ground along its charge line, the archer
// draws a dotted aim, the yeti raises both fists over a marked 3x3 — so an
// ordinary encounter is a decision, not a dice roll: sidestep, break the
// line with a pine, shove the brute toward the chasm, spend the firebrand,
// throw a stone to pull the pack, brace, dash, or simply walk away and let
// the long way round be the answer. Gear widens every one of those choices.

import { Rng } from './random.js';
import {
  MAP_W, MAP_H, DIRS, GEAR, START_REGION, SUMMIT_REGION,
  createWorld, tileAt, walkable, blocksSight, reachable,
  exitTiles, makeEnemy, regionCol, regionRow,
} from './world.js';

export function createGame(seedText) {
  const world = createWorld(seedText);
  const game = {
    ...world,
    rng: new Rng(`${seedText}::turns`),
    phase: 'play', // play | dead | won
    turn: 0,
    player: {
      region: world.playerStart.region, x: world.playerStart.x, y: world.playerStart.y,
      hp: 24, maxHp: 24, stamina: 6, maxStamina: 6,
      gear: [], potions: 2, stones: 5, poison: 0, brace: false,
      fireCooldown: 0, bellCooldown: 0,
    },
    clueFound: false,
    objectiveDone: false,
    storm: false,
    log: [],
    stats: { kills: 0, gearFound: 0, regionsSeen: 1, shifts: 0, shoves: 0, stonesThrown: 0, damageTaken: 0 },
    lastRegion: world.playerStart.region,
    events: [], // transient cues for sound / flashes: {type, x, y}
  };
  const start = game.regions[START_REGION];
  start.visited = true;
  say(game, `The mountain calls. ${world.quest.title}.`);
  say(game, 'Find the clue-stone (?), gather gear, cross to the Summit Shrine (north-east).');
  computeIntents(game);
  updateExplored(game);
  return game;
}

export function say(game, text, kind = 'info') {
  game.log.push({ text, kind, turn: game.turn });
  if (game.log.length > 60) game.log.splice(0, game.log.length - 60);
}
function cue(game, type, x, y) { game.events.push({ type, x, y }); }

export function currentRegion(game) { return game.regions[game.player.region]; }
export function playerTile(game) {
  return tileAt(currentRegion(game), game.player.x, game.player.y);
}
export function enemyAt(region, x, y) {
  return region.enemies.find(e => e.x === x && e.y === y && e.hp > 0) ?? null;
}
export function hasGear(game, kind) { return game.player.gear.includes(kind); }

export function sightRadius(game) {
  const region = currentRegion(game);
  let r = region.dark ? 4 : 9;
  if (hasGear(game, 'lantern')) r = region.dark ? 9 : 11;
  if (region.weather === 'snowstorm') r -= 2;
  if (game.storm) r -= 1;
  return Math.max(3, r);
}

export function hasLineOfSight(region, x0, y0, x1, y1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  if (steps === 0) return true;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / steps);
    const y = Math.round(y0 + (y1 - y0) * i / steps);
    if ((x !== x1 || y !== y1) && blocksSight(tileAt(region, x, y))) return false;
  }
  return true;
}

export function visibleTiles(game) {
  const region = currentRegion(game);
  const { x: px, y: py } = game.player;
  const r = sightRadius(game);
  const out = new Set();
  for (let y = Math.max(0, py - r); y <= Math.min(MAP_H - 1, py + r); y++) {
    for (let x = Math.max(0, px - r); x <= Math.min(MAP_W - 1, px + r); x++) {
      const d = Math.hypot(x - px, y - py);
      if (d <= r && hasLineOfSight(region, px, py, x, y)) out.add(`${x},${y}`);
    }
  }
  out.add(`${px},${py}`);
  return out;
}

function updateExplored(game) {
  const region = currentRegion(game);
  for (const key of visibleTiles(game)) region.explored.add(key);
}

export function enemyVisible(game, enemy, visible = visibleTiles(game)) {
  if (enemy.region !== game.player.region) return false;
  if (!visible.has(`${enemy.x},${enemy.y}`)) return false;
  // Snow snakes vanish into bramble unless you carry light.
  if (enemy.kind === 'snake' && tileAt(currentRegion(game), enemy.x, enemy.y) === '%' &&
      !hasGear(game, 'lantern')) {
    const d = Math.abs(enemy.x - game.player.x) + Math.abs(enemy.y - game.player.y);
    if (d > 1) return false;
  }
  return true;
}

// ---- player actions -------------------------------------------------------
// Each returns true when a turn was spent. Bumping a wall is free (and
// tells you what the tile does), so reading the map never costs a turn.

export function tryMove(game, dx, dy) {
  if (game.phase !== 'play') return false;
  const p = game.player, region = currentRegion(game);
  const nx = p.x + dx, ny = p.y + dy;
  const foe = enemyAt(region, nx, ny);
  if (foe) { playerAttack(game, foe); return endTurn(game); }
  const tile = tileAt(region, nx, ny);
  if (tile === '+') { travelThroughExit(game, nx, ny); return endTurn(game); }
  if (!walkable(tile, p.gear)) {
    say(game, blockedMessage(game, tile), 'hint');
    cue(game, 'bump', nx, ny);
    return false;
  }
  stepOnto(game, nx, ny);
  // Ice slides the unshod: one extra tile in the same direction, and the
  // slide can carry you past a ram's line — or into it.
  if (tileAt(region, p.x, p.y) === '*' && !hasGear(game, 'crampons')) {
    const sx = p.x + dx, sy = p.y + dy;
    if (walkable(tileAt(region, sx, sy), p.gear) && !enemyAt(region, sx, sy) &&
        tileAt(region, sx, sy) !== '+') {
      say(game, 'The ice takes your feet — you slide!', 'warn');
      stepOnto(game, sx, sy);
    }
  }
  return endTurn(game);
}

function blockedMessage(game, tile) {
  if (tile === '~') return 'A chasm. With the climbing rope (/) you could cross here; without it, the long way round.';
  if (tile === 'T') return 'Pine. It blocks sight — good cover from archers, no way through.';
  if (tile === 'o') return 'A boulder. Cover from arrows; shove an enemy against it to stun them.';
  return 'Solid rock.';
}

function stepOnto(game, x, y) {
  const p = game.player, region = currentRegion(game);
  p.x = x; p.y = y;
  const tile = tileAt(region, x, y);
  if (tile === '%' && !hasGear(game, 'machete')) {
    hurtPlayer(game, 1, 'Bramble tears at you (a machete would part it).');
  }
  if (tile === '~' && hasGear(game, 'rope')) {
    region.grid[y][x] = '='; // rigged crossing stays for the way back
    say(game, 'You rig the rope and cross. The bridge (=) will hold for your return.', 'good');
    cue(game, 'rope', x, y);
  }
  pickUpHere(game);
  checkObjectiveTile(game);
}

function pickUpHere(game) {
  const p = game.player, region = currentRegion(game);
  const idx = region.items.findIndex(i => i.x === p.x && i.y === p.y);
  if (idx < 0) return;
  const item = region.items[idx];
  if (item.kind === 'gear') {
    region.items.splice(idx, 1);
    p.gear.push(item.gear);
    game.stats.gearFound++;
    say(game, `You take the ${GEAR[item.gear].name} (${item.glyph}). ${GEAR[item.gear].use}`, 'good');
    cue(game, 'gear', p.x, p.y);
  } else if (item.kind === 'potion') {
    region.items.splice(idx, 1); p.potions++;
    say(game, 'A mountain tonic (!). [q] drinks it: +8 health.', 'good');
  } else if (item.kind === 'stones') {
    region.items.splice(idx, 1); p.stones += 4;
    say(game, 'A pouch of throwing stones (;). [t] then a direction: noise and a sting.', 'good');
  } else if (item.kind === 'clue' && !game.clueFound) {
    game.clueFound = true;
    say(game, game.clueText, 'clue');
    cue(game, 'clue', p.x, p.y);
  } else if (item.kind === 'campfire') {
    if (!region.campfireUsed) {
      region.campfireUsed = true;
      const healed = Math.min(p.maxHp - p.hp, 10);
      p.hp += healed; p.poison = 0; p.stamina = p.maxStamina;
      say(game, `You rest at the campfire (&): +${healed} health, poison sweated out. The pass shifts while you sleep…`, 'good');
      cue(game, 'rest', p.x, p.y);
      shiftRegion(game, region, true);
    } else {
      say(game, 'Cold ashes. This fire has given what it can.', 'hint');
    }
  }
}

function checkObjectiveTile(game) {
  const p = game.player, region = currentRegion(game);
  if (p.region === 6 && tileAt(region, p.x, p.y) === '>') {
    if (game.objectiveDone) return winRun(game);
    say(game, 'The trailhead gate (>). The quest is not done — the mountain is still calling.', 'hint');
  }
  if (p.region !== SUMMIT_REGION || game.objectiveDone) return;
  const item = region.items.find(i => i.x === p.x && i.y === p.y);
  if (item?.kind === 'relic') {
    region.items.splice(region.items.indexOf(item), 1);
    completeObjective(game, 'You lift the Sun Relic (*). Somewhere below, things that hate the light wake up.');
  } else if (item?.kind === 'curse-stone') {
    if (hasGear(game, 'bell')) {
      region.items.splice(region.items.indexOf(item), 1);
      completeObjective(game, 'You ring the iron bell against the curse-stone (O) — it cracks like ice on a lake. The curse is broken!');
    } else {
      say(game, 'The curse-stone (O) hums. Only the iron bell (B) can break it — the clue-stone knew.', 'warn');
    }
  }
}

function completeObjective(game, text) {
  game.objectiveDone = true;
  game.storm = true;
  say(game, text, 'quest');
  say(game, 'Now get back to the trailhead gate (>) — through a pass that has changed behind you.', 'quest');
  cue(game, 'objective', game.player.x, game.player.y);
  // The return journey hunts you.
  const summit = game.regions[SUMMIT_REGION];
  for (const kind of ['wraith', 'wolf']) {
    const spot = findFreeNear(game, summit, game.player.x, game.player.y, 7);
    if (spot) summit.enemies.push(makeEnemy(kind, SUMMIT_REGION, spot.x, spot.y));
  }
}

function findFreeNear(game, region, cx, cy, radius) {
  for (let tries = 0; tries < 80; tries++) {
    const x = cx + game.rng.range(-radius, radius);
    const y = cy + game.rng.range(-radius, radius);
    if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
    if (!walkable(tileAt(region, x, y)) || enemyAt(region, x, y)) continue;
    if (Math.abs(x - cx) + Math.abs(y - cy) < 4) continue;
    return { x, y };
  }
  return null;
}

export function playerAttack(game, foe) {
  const p = game.player;
  let dmg = game.rng.range(3, 5);
  const notes = [];
  if (playerTile(game) === '^') { dmg += 1; notes.push('high ground +1'); }
  if (hasGear(game, 'machete') && ['wolf', 'snake', 'beast', 'ram'].includes(foe.kind)) {
    dmg += 1; notes.push('machete +1');
  }
  if (tileAt(currentRegion(game), foe.x, foe.y) === '^' && playerTile(game) !== '^') {
    dmg -= 1; notes.push('they hold the high ground -1');
  }
  damageEnemy(game, foe, Math.max(1, dmg), `You strike the ${foe.name} for ${Math.max(1, dmg)}${notes.length ? ` (${notes.join(', ')})` : ''}.`);
  cue(game, 'hit', foe.x, foe.y);
}

export function damageEnemy(game, foe, dmg, text) {
  foe.hp -= dmg;
  foe.awake = true;
  if (text) say(game, text);
  if (foe.kind === 'beast' && foe.hp <= foe.maxHp / 2 && foe.phase === 0 && foe.hp > 0) {
    foe.phase = 1;
    say(game, 'The Hollow Beast screams — wolves answer from the ridge!', 'warn');
    const region = game.regions[foe.region];
    for (let i = 0; i < 2; i++) {
      const spot = findFreeNear(game, region, foe.x, foe.y, 6);
      if (spot) region.enemies.push(makeEnemy('wolf', foe.region, spot.x, spot.y));
    }
  }
  if (foe.hp <= 0) killEnemy(game, foe);
}

function killEnemy(game, foe) {
  const region = game.regions[foe.region];
  region.enemies = region.enemies.filter(e => e !== foe);
  game.stats.kills++;
  cue(game, 'kill', foe.x, foe.y);
  if (foe.kind === 'beast') {
    if (!game.objectiveDone) {
      completeObjective(game, 'The Hollow Beast breaks and flees down the far slope, howling. The summit is yours!');
    }
  } else if (foe.kind === 'cutpurse' && foe.hasLoot) {
    game.player.potions++;
    say(game, 'The cutpurse drops your tonic and scrambles away for good.', 'good');
  } else {
    say(game, `The ${foe.name} is down.`, 'good');
  }
  // A driven-out beast also counts when fire or bell, not steel, did it:
  // handled by damageEnemy callers via the same kill path.
}

// Shove: the chasm, the ice and the bramble are weapons if you position for
// them. Costs stamina, so it is a choice against dashing away.
export function shove(game, dx, dy) {
  if (game.phase !== 'play') return false;
  const p = game.player, region = currentRegion(game);
  const foe = enemyAt(region, p.x + dx, p.y + dy);
  if (!foe) { say(game, 'Nothing there to shove. [Shift]+direction shoves an adjacent enemy.', 'hint'); return false; }
  if (p.stamina < 2) { say(game, 'Too winded to shove (needs 2 stamina — wait [.] to breathe).', 'hint'); return false; }
  p.stamina -= 2;
  game.stats.shoves++;
  const tx = foe.x + dx, ty = foe.y + dy;
  const tile = tileAt(region, tx, ty);
  cue(game, 'shove', foe.x, foe.y);
  if (tile === '~') {
    say(game, `You shove the ${foe.name} into the chasm!`, 'good');
    foe.hp = 0; killEnemy(game, foe);
  } else if (!walkable(tile) || enemyAt(region, tx, ty)) {
    foe.stun = Math.max(foe.stun, 2);
    damageEnemy(game, foe, 2, `You slam the ${foe.name} against the rock — stunned for 2 turns!`);
  } else {
    foe.x = tx; foe.y = ty; foe.windup = null; foe.aim = null;
    if (tile === '%') damageEnemy(game, foe, 2, `You shove the ${foe.name} into the bramble — it tears free, bleeding.`);
    else if (tile === '*') {
      const sx = tx + dx, sy = ty + dy;
      if (walkable(tileAt(region, sx, sy)) && !enemyAt(region, sx, sy)) { foe.x = sx; foe.y = sy; }
      say(game, `You shove the ${foe.name} — it skids across the ice!`, 'good');
    } else if (tile === 'w') say(game, `You shove the ${foe.name} into the ford. It will wade slowly back.`, 'good');
    else say(game, `You shove the ${foe.name} back a step.`, 'good');
    if (foe.hp > 0 && tile !== '%') foe.awake = true;
  }
  return endTurn(game);
}

export function throwStone(game, dx, dy) {
  if (game.phase !== 'play') return false;
  const p = game.player, region = currentRegion(game);
  if (p.stones <= 0) { say(game, 'No stones left. Pouches (;) refill them.', 'hint'); return false; }
  p.stones--; game.stats.stonesThrown++;
  let x = p.x, y = p.y, hit = null;
  for (let i = 0; i < 6; i++) {
    x += dx; y += dy;
    if (blocksSight(tileAt(region, x, y))) break;
    hit = enemyAt(region, x, y);
    if (hit) break;
  }
  cue(game, 'stone', x, y);
  if (hit) {
    hit.awake = true;
    damageEnemy(game, hit, 1, `Your stone cracks the ${hit.name} for 1 — and now it knows where you are.`);
  } else {
    say(game, 'The stone clatters away. Nearby beasts turn toward the noise…');
    for (const e of region.enemies) {
      if (Math.abs(e.x - x) + Math.abs(e.y - y) <= 5 && ['wolf', 'ram', 'cutpurse'].includes(e.kind)) {
        e.luredTo = { x, y, turns: 3 }; e.awake = true;
      }
    }
  }
  return endTurn(game);
}

export function waveFirebrand(game) {
  if (game.phase !== 'play') return false;
  const p = game.player;
  if (!hasGear(game, 'firebrand')) { say(game, 'You carry no firebrand (F). Wolves fear it; find one.', 'hint'); return false; }
  if (p.fireCooldown > 0) { say(game, `The firebrand smoulders (${p.fireCooldown} turns to catch again).`, 'hint'); return false; }
  p.fireCooldown = 4;
  cue(game, 'fire', p.x, p.y);
  let affected = 0;
  for (const e of [...currentRegion(game).enemies]) {
    const d = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
    if (d > 2) continue;
    affected++;
    if (['wolf', 'snake', 'cutpurse'].includes(e.kind)) {
      e.scared = 3; e.windup = null;
      say(game, `The ${e.name} flinches from the flame and flees!`, 'good');
    } else if (e.kind === 'wraith' || e.kind === 'beast') {
      damageEnemy(game, e, 3, `Fire bites the ${e.name} for 3!`);
    } else {
      e.stun = Math.max(e.stun, 1);
      say(game, `The ${e.name} recoils from the firebrand.`, 'good');
    }
  }
  if (!affected) say(game, 'You wave the firebrand. Sparks, and nothing close enough to fear them.');
  return endTurn(game);
}

export function ringBell(game) {
  if (game.phase !== 'play') return false;
  const p = game.player;
  if (!hasGear(game, 'bell')) { say(game, 'You carry no iron bell (B). Wraiths freeze at its note.', 'hint'); return false; }
  if (p.bellCooldown > 0) { say(game, `The bell still hums (${p.bellCooldown} turns).`, 'hint'); return false; }
  p.bellCooldown = 5;
  cue(game, 'bell', p.x, p.y);
  let affected = 0;
  for (const e of [...currentRegion(game).enemies]) {
    const d = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
    if (d > 4) continue;
    if (e.kind === 'wraith') {
      affected++; e.stun = Math.max(e.stun, 3); e.windup = null;
      say(game, 'The bell note pins the wraith mid-air — frozen for 3 turns!', 'good');
    } else if (e.kind === 'beast') {
      affected++;
      damageEnemy(game, e, 2, 'The bell note drives the Hollow Beast back, ears flat (2).');
      if (e.hp > 0) e.scared = 1;
    }
  }
  if (!affected) say(game, 'The bell speaks over the pass. Nothing hollow is near enough to hear.');
  // Ringing at the curse-stone from beside it also counts.
  checkObjectiveTile(game);
  return endTurn(game);
}

export function drinkPotion(game) {
  if (game.phase !== 'play') return false;
  const p = game.player;
  if (p.potions <= 0) { say(game, 'No tonics left (!).', 'hint'); return false; }
  if (p.hp >= p.maxHp && p.poison === 0) { say(game, 'You are unhurt; save the tonic.', 'hint'); return false; }
  p.potions--;
  const healed = Math.min(p.maxHp - p.hp, 8);
  p.hp += healed; p.poison = 0;
  say(game, `You drink a tonic: +${healed} health, poison cleared.`, 'good');
  cue(game, 'potion', p.x, p.y);
  return endTurn(game);
}

export function waitTurn(game) {
  if (game.phase !== 'play') return false;
  const p = game.player;
  p.brace = true;
  p.stamina = Math.min(p.maxStamina, p.stamina + 3);
  say(game, 'You brace and breathe (+3 stamina, next hit halved).');
  return endTurn(game);
}

export function dash(game, dx, dy) {
  if (game.phase !== 'play') return false;
  const p = game.player, region = currentRegion(game);
  if (p.stamina < 2) { say(game, 'Too winded to dash (needs 2 stamina).', 'hint'); return false; }
  const x1 = p.x + dx, y1 = p.y + dy, x2 = p.x + dx * 2, y2 = p.y + dy * 2;
  if (!walkable(tileAt(region, x1, y1), p.gear) || enemyAt(region, x1, y1) ||
      !walkable(tileAt(region, x2, y2), p.gear) || enemyAt(region, x2, y2) ||
      tileAt(region, x2, y2) === '+') {
    say(game, 'No room to dash that way.', 'hint');
    return false;
  }
  p.stamina -= 2;
  cue(game, 'dash', x2, y2);
  stepOnto(game, x1, y1);
  if (game.phase === 'play') stepOnto(game, x2, y2);
  say(game, 'You dash two paces.');
  return endTurn(game);
}

// ---- travel and the changing pass -----------------------------------------

function travelThroughExit(game, x, y) {
  const region = currentRegion(game);
  const exit = exitTiles(region.idx).find(e => e.x === x && e.y === y);
  if (!exit) return;
  const dest = game.regions[exit.to];
  const entry = exitTiles(exit.to).find(e => e.to === region.idx);
  const p = game.player;
  const returning = dest.visited;
  p.region = exit.to;
  // arrive just inside the matching gap
  p.x = entry.x === 0 ? 1 : entry.x === MAP_W - 1 ? MAP_W - 2 : entry.x;
  p.y = entry.y === 0 ? 1 : entry.y === MAP_H - 1 ? MAP_H - 2 : entry.y;
  if (enemyAt(dest, p.x, p.y)) {
    const spot = findFreeNear(game, dest, p.x, p.y, 3);
    if (spot) { p.x = spot.x; p.y = spot.y; }
  }
  say(game, `— ${dest.name} —`, 'region');
  cue(game, 'travel', p.x, p.y);
  if (!dest.visited) {
    dest.visited = true;
    game.stats.regionsSeen++;
    if (dest.dark && !hasGear(game, 'lantern')) {
      say(game, 'Dark under the pines. A storm lantern (L) would open this place up.', 'warn');
    }
    if (dest.theme === 'chasm' && !hasGear(game, 'rope')) {
      say(game, 'A chasm cuts this region in two. Rope (/) crosses it; the grid offers the long way round.', 'warn');
    }
  } else if (returning) {
    // The pass is changed when you turn back through it.
    shiftRegion(game, dest, game.storm);
  }
  pickUpHere(game);
}

export function shiftRegion(game, region, fierce = false) {
  region.shifts++;
  game.stats.shifts++;
  const changes = [];
  const rng = game.rng;
  const exits = exitTiles(region.idx);
  const keepClear = new Set(exits.map(e => `${e.x},${e.y}`));
  keepClear.add(`${game.player.x},${game.player.y}`);
  for (const item of region.items) keepClear.add(`${item.x},${item.y}`);

  const tryMutate = (from, to, label) => {
    for (let tries = 0; tries < 60; tries++) {
      const x = rng.range(2, MAP_W - 3), y = rng.range(2, MAP_H - 3);
      if (tileAt(region, x, y) !== from || keepClear.has(`${x},${y}`)) continue;
      if (enemyAt(region, x, y)) continue;
      const before = region.grid[y][x];
      region.grid[y][x] = to;
      // The pass may change, but it may never seal itself shut: every exit
      // must stay reachable from every other (rope-aware for the chasm).
      const gear = game.player.gear;
      const reach = reachable(region, exits[0].x, exits[0].y, gear);
      const sealed = exits.some(e => !reach.has(`${e.x},${e.y}`)) &&
                     !(region.theme === 'chasm' && !gear.includes('rope'));
      if (sealed) { region.grid[y][x] = before; continue; }
      changes.push(label);
      return true;
    }
    return false;
  };

  const n = fierce ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const roll = rng.next();
    if (roll < 0.3) tryMutate('.', '#', 'a rockfall has blocked a path');
    else if (roll < 0.5) tryMutate('#', '.', 'a rockfall has opened a new gap');
    else if (roll < 0.65) tryMutate('.', '*', 'meltwater has frozen into new ice');
    else if (roll < 0.8) tryMutate('.', '%', 'bramble has crept across the trail');
    else tryMutate('*', '.', 'old ice has cracked and drained');
  }
  if (rng.chance(fierce ? 0.85 : 0.55)) {
    region.weather = region.weather === 'snowstorm' ? 'clear' : 'snowstorm';
    changes.push(region.weather === 'snowstorm' ? 'a snowstorm has rolled in (sight and arrows suffer)' : 'the storm has blown itself out');
  }
  // New teeth move into ground you cleared.
  const kinds = fierce ? ['wolf', 'wraith', 'ram'] : ['wolf', 'snake', 'cutpurse'];
  const spawnCount = fierce ? 2 : 1;
  for (let i = 0; i < spawnCount; i++) {
    const spot = findFreeNear(game, region, game.player.x, game.player.y, 14);
    if (spot && Math.abs(spot.x - game.player.x) + Math.abs(spot.y - game.player.y) >= 8) {
      const kind = rng.pick(kinds);
      region.enemies.push(makeEnemy(kind, region.idx, spot.x, spot.y));
      changes.push(`fresh tracks: a ${kind} has moved in`);
    }
  }
  if (changes.length) {
    say(game, `The pass has changed behind you: ${changes.join('; ')}.`, 'shift');
  } else {
    say(game, 'The pass feels different, though you cannot name how.', 'shift');
  }
  cue(game, 'shift', game.player.x, game.player.y);
}

// ---- harm, death, victory --------------------------------------------------

export function hurtPlayer(game, dmg, text) {
  const p = game.player;
  if (game.phase !== 'play' || dmg <= 0) return;
  if (p.brace && dmg > 1) { dmg = Math.ceil(dmg / 2); text += ' (braced: halved)'; }
  p.hp -= dmg;
  game.stats.damageTaken += dmg;
  say(game, text, 'hurt');
  cue(game, 'hurt', p.x, p.y);
  if (p.hp <= 0) {
    p.hp = 0;
    game.phase = 'dead';
    say(game, 'The mountain keeps you. Death ends the run — no second chances on this pass.', 'death');
    cue(game, 'death', p.x, p.y);
  }
}

function winRun(game) {
  game.phase = 'won';
  say(game, 'You come down through the trailhead gate alive, the quest settled. The mountain lets you go — this time.', 'quest');
  cue(game, 'win', game.player.x, game.player.y);
}

export function runRating(game) {
  const s = game.stats;
  let score = 0;
  if (game.objectiveDone) score += 40;
  if (game.phase === 'won') score += 30;
  score += s.gearFound * 3 + s.kills * 2 + s.regionsSeen * 2;
  score += Math.max(0, 12 - Math.floor(game.turn / 60));
  score += Math.floor(game.player.hp / 4);
  const grade = score >= 95 ? 'S' : score >= 80 ? 'A' : score >= 62 ? 'B' : score >= 45 ? 'C' : 'D';
  return { score, grade };
}

// ---- enemy turns -----------------------------------------------------------
// Intents are computed after every turn and drawn on the map, so the player
// always decides with the same information the mountain has.

function endTurn(game) {
  if (game.phase !== 'play') { computeIntents(game); updateExplored(game); return true; }
  game.turn++;
  const p = game.player;
  if (p.poison > 0) {
    p.poison--;
    hurtPlayer(game, 1, 'Snake venom burns (1). A tonic or campfire clears it.');
    if (game.phase !== 'play') return true;
  }
  p.stamina = Math.min(p.maxStamina, p.stamina + 1);
  if (p.fireCooldown > 0) p.fireCooldown--;
  if (p.bellCooldown > 0) p.bellCooldown--;
  enemyPhase(game);
  p.brace = false;
  computeIntents(game);
  updateExplored(game);
  return true;
}

function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

function enemyPhase(game) {
  const region = currentRegion(game);
  const p = game.player;
  for (const e of [...region.enemies]) {
    if (game.phase !== 'play') break;
    if (e.hp <= 0 || !region.enemies.includes(e)) continue;
    if (e.stun > 0) { e.stun--; continue; }
    const d = dist(e, p);
    const sees = d <= (region.dark && !hasGear(game, 'lantern') ? 5 : 9) &&
                 hasLineOfSight(region, e.x, e.y, p.x, p.y);
    if (sees) e.awake = true;
    if (!e.awake && !e.luredTo) continue;
    if (e.scared > 0) { e.scared--; fleeStep(game, e); continue; }
    if (e.luredTo) {
      if (--e.luredTo.turns <= 0) e.luredTo = null;
      else if (!sees) { stepToward(game, e, e.luredTo.x, e.luredTo.y); continue; }
      else e.luredTo = null;
    }
    actEnemy(game, e, d, sees);
  }
}

function actEnemy(game, e, d, sees) {
  const region = currentRegion(game);
  const p = game.player;
  switch (e.kind) {
    case 'ram': return actRam(game, e, d, sees);
    case 'archer': return actArcher(game, e, d, sees);
    case 'yeti': return actYeti(game, e, d, sees);
    case 'beast': return actBeast(game, e, d, sees);
    case 'cutpurse': return actCutpurse(game, e, d, sees);
    case 'wraith': {
      if (d === 1) {
        const dmg = hasGear(game, 'lantern') ? 2 : e.dmg;
        return hurtPlayer(game, dmg, `The wraith's cold hand passes through you (${dmg}${hasGear(game, 'lantern') ? ', lantern-light blunts it' : ''}). Ring the bell (B) to freeze it.`);
      }
      return stepToward(game, e, p.x, p.y, true); // through walls
    }
    case 'wolf': {
      if (d === 1) {
        const pack = region.enemies.some(o => o !== e && o.kind === 'wolf' && dist(o, p) === 1);
        const dmg = e.dmg + (pack ? 1 : 0);
        return hurtPlayer(game, dmg, `The wolf lunges (${dmg}${pack ? ', pack-flanked +1' : ''}). Fire scatters packs.`);
      }
      stepToward(game, e, p.x, p.y);
      // Wolves lope: a second step while still far, never into an attack.
      if (dist(e, p) > 3 && game.turn % 2 === 0) stepToward(game, e, p.x, p.y);
      return;
    }
    case 'snake': {
      if (d === 1) {
        p.poison = Math.max(p.poison, 3);
        return hurtPlayer(game, 1, 'The snow snake strikes — venom! (1, and poisoned)');
      }
      if (d <= 4) stepToward(game, e, p.x, p.y);
      return;
    }
    default: {
      if (d === 1) return hurtPlayer(game, e.dmg, `The ${e.name} hits you (${e.dmg}).`);
      return stepToward(game, e, p.x, p.y);
    }
  }
}

function actRam(game, e, d, sees) {
  const p = game.player, region = currentRegion(game);
  if (e.windup) {
    const { dx, dy } = e.windup;
    e.windup = null;
    let steps = 0;
    while (steps < 6) {
      const nx = e.x + dx, ny = e.y + dy;
      if (nx === p.x && ny === p.y) {
        hurtPlayer(game, e.dmg, `The ram's charge slams into you (${e.dmg})! Sidestep the pawed line next time.`);
        return;
      }
      if (!walkable(tileAt(region, nx, ny)) || enemyAt(region, nx, ny)) {
        e.stun = 2;
        say(game, 'The ram crashes into the rock where you stood — stunned! Strike now.', 'good');
        cue(game, 'crash', e.x, e.y);
        return;
      }
      e.x = nx; e.y = ny; steps++;
      if (tileAt(region, e.x, e.y) === 'w') break; // ford swallows momentum
    }
    say(game, 'The ram thunders past, horns down.');
    return;
  }
  const aligned = (e.x === p.x || e.y === p.y) && d >= 2 && d <= 6 && sees;
  if (aligned && e.cooldown <= 0) {
    e.windup = { dx: Math.sign(p.x - e.x), dy: Math.sign(p.y - e.y) };
    e.cooldown = 3;
    say(game, 'The crag ram paws the ground, eyes on you — it will charge along the marked line!', 'warn');
    cue(game, 'windup', e.x, e.y);
    return;
  }
  if (e.cooldown > 0) e.cooldown--;
  if (d === 1) return hurtPlayer(game, 2, 'The ram butts you (2).');
  stepToward(game, e, p.x, p.y);
}

function actArcher(game, e, d, sees) {
  const p = game.player, region = currentRegion(game);
  if (e.aim) {
    e.aim = null;
    if (sees && d <= 7) {
      if (region.weather === 'snowstorm' && game.rng.chance(0.5)) {
        say(game, 'An arrow hisses past — the snowstorm threw the shot wide.', 'good');
      } else if (playerTile(game) === '^' && game.rng.chance(0.35)) {
        say(game, 'An arrow cracks off the high ground at your feet — you ducked it.', 'good');
      } else {
        hurtPlayer(game, e.dmg, `An arrow finds you (${e.dmg}). Break the dotted line with pine, boulder or rock.`);
      }
      cue(game, 'arrow', p.x, p.y);
    } else {
      say(game, 'The archer looses at where you were — cover did its work.', 'good');
    }
    e.cooldown = 1;
    return;
  }
  if (d <= 2) { fleeStep(game, e); return; } // archers keep their distance
  if (sees && d <= 7 && e.cooldown <= 0) {
    e.aim = { x: p.x, y: p.y };
    say(game, 'The shrine archer draws — the dotted line is where the arrow will go!', 'warn');
    cue(game, 'aim', e.x, e.y);
    return;
  }
  if (e.cooldown > 0) e.cooldown--;
  if (!sees) stepToward(game, e, p.x, p.y);
}

function actYeti(game, e, d, sees) {
  const p = game.player;
  if (e.windup) {
    const { x, y } = e.windup;
    e.windup = null;
    cue(game, 'slam', x, y);
    if (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 1) {
      hurtPlayer(game, e.dmg, `The yeti's double-fist slam lands (${e.dmg})! The marked square was the warning.`);
    } else {
      say(game, 'The yeti slams empty snow — the whole ridge shakes. It is open now.', 'good');
      e.stun = Math.max(e.stun, 1);
    }
    return;
  }
  if (d <= 2 && sees) {
    // The marked 3x3 leans toward the yeti, so stepping away from it (or
    // dashing, or shoving it) genuinely escapes — standing still does not.
    e.windup = { x: p.x + Math.sign(e.x - p.x), y: p.y + Math.sign(e.y - p.y) };
    say(game, 'The old yeti raises both fists over the marked ground — move!', 'warn');
    cue(game, 'windup', e.x, e.y);
    return;
  }
  if (game.turn % 2 === 0) stepToward(game, e, p.x, p.y); // slow, but it corners you
}

function actBeast(game, e, d, sees) {
  const p = game.player;
  if (e.windup) { // charge like a ram, harder
    const { dx, dy } = e.windup;
    e.windup = null;
    const region = currentRegion(game);
    for (let i = 0; i < 6; i++) {
      const nx = e.x + dx, ny = e.y + dy;
      if (nx === p.x && ny === p.y) {
        hurtPlayer(game, e.dmg, `The Hollow Beast's charge bowls you over (${e.dmg})!`);
        return;
      }
      if (!walkable(tileAt(region, nx, ny)) || enemyAt(region, nx, ny)) {
        e.stun = 2;
        say(game, 'The Beast smashes into the shrine rock — stunned, bellowing!', 'good');
        return;
      }
      e.x = nx; e.y = ny;
    }
    return;
  }
  const aligned = (e.x === p.x || e.y === p.y) && d >= 2 && d <= 6 && sees;
  if (aligned && e.cooldown <= 0) {
    e.windup = { dx: Math.sign(p.x - e.x), dy: Math.sign(p.y - e.y) };
    e.cooldown = 3;
    say(game, 'The Hollow Beast lowers its head along the marked line — it will charge!', 'warn');
    return;
  }
  if (e.cooldown > 0) e.cooldown--;
  if (d === 1) return hurtPlayer(game, 4, 'The Beast rakes you (4). Fire and bell drive it; steel alone is slow.');
  stepToward(game, e, p.x, p.y);
  if (dist(e, p) > 4) stepToward(game, e, p.x, p.y);
}

function actCutpurse(game, e, d, sees) {
  const p = game.player;
  if (e.hasLoot) { fleeStep(game, e); return; }
  if (d === 1) {
    if (p.potions > 0) {
      p.potions--; e.hasLoot = true;
      say(game, 'The cutpurse snatches a tonic and bolts! Chase it, stone it, or let it go.', 'warn');
    } else if (p.stones >= 2) {
      p.stones -= 2; e.hasLoot = true;
      say(game, 'The cutpurse grabs two stones and bolts!', 'warn');
    } else {
      hurtPlayer(game, 1, 'The cutpurse jabs and dances back (1).');
    }
    fleeStep(game, e);
    return;
  }
  stepToward(game, e, p.x, p.y);
}

function stepToward(game, e, tx, ty, throughWalls = false) {
  const region = currentRegion(game);
  const options = DIRS
    .map(d => ({ x: e.x + d.dx, y: e.y + d.dy }))
    .filter(t => {
      if (t.x === game.player.x && t.y === game.player.y) return false;
      if (enemyAt(region, t.x, t.y)) return false;
      const tile = tileAt(region, t.x, t.y);
      if (throughWalls) return t.x > 0 && t.y > 0 && t.x < MAP_W - 1 && t.y < MAP_H - 1;
      return walkable(tile) && tile !== '+';
    })
    .sort((a, b) =>
      (Math.abs(a.x - tx) + Math.abs(a.y - ty)) - (Math.abs(b.x - tx) + Math.abs(b.y - ty)));
  const best = options[0];
  if (!best) return;
  const cur = Math.abs(e.x - tx) + Math.abs(e.y - ty);
  const next = Math.abs(best.x - tx) + Math.abs(best.y - ty);
  if (next >= cur && !throughWalls) return; // hold position rather than wander off
  // Wading the ford costs the whole move for heavy beasts.
  e.x = best.x; e.y = best.y;
  if (tileAt(region, e.x, e.y) === '*' && e.kind !== 'wolf' && game.rng.chance(0.4)) {
    e.stun = Math.max(e.stun, 1);
    say(game, `The ${e.name} slips on the ice!`, 'good');
  }
}

function fleeStep(game, e) {
  const region = currentRegion(game);
  const p = game.player;
  const options = DIRS
    .map(d => ({ x: e.x + d.dx, y: e.y + d.dy }))
    .filter(t => walkable(tileAt(region, t.x, t.y)) && tileAt(region, t.x, t.y) !== '+' &&
                 !enemyAt(region, t.x, t.y) && !(t.x === p.x && t.y === p.y))
    .sort((a, b) => dist(b, p) - dist(a, p));
  if (options[0] && dist(options[0], p) > dist(e, p)) {
    e.x = options[0].x; e.y = options[0].y;
  }
}

// Intent preview: what each awake enemy threatens next turn. The renderer
// paints these tiles; the examine cursor reads them aloud.
export function computeIntents(game) {
  const region = currentRegion(game);
  const p = game.player;
  for (const e of region.enemies) {
    e.intent = null;
    if (e.stun > 0) { e.intent = { type: 'stunned', tiles: [] }; continue; }
    if (e.scared > 0) { e.intent = { type: 'fleeing', tiles: [] }; continue; }
    if (e.windup && (e.kind === 'ram' || e.kind === 'beast')) {
      const tiles = [];
      let x = e.x, y = e.y;
      for (let i = 0; i < 6; i++) {
        x += e.windup.dx; y += e.windup.dy;
        if (!walkable(tileAt(region, x, y)) && !(x === p.x && y === p.y)) break;
        tiles.push({ x, y });
        if (x === p.x && y === p.y) break;
      }
      e.intent = { type: 'charge', tiles };
    } else if (e.windup && e.kind === 'yeti') {
      const tiles = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        tiles.push({ x: e.windup.x + dx, y: e.windup.y + dy });
      }
      e.intent = { type: 'slam', tiles };
    } else if (e.aim) {
      const tiles = [];
      const steps = Math.max(Math.abs(p.x - e.x), Math.abs(p.y - e.y));
      for (let i = 1; i <= steps; i++) {
        tiles.push({
          x: Math.round(e.x + (p.x - e.x) * i / steps),
          y: Math.round(e.y + (p.y - e.y) * i / steps),
        });
      }
      e.intent = { type: 'shoot', tiles };
    } else if (e.awake && dist(e, p) === 1) {
      e.intent = { type: 'attack', tiles: [{ x: p.x, y: p.y }] };
    } else if (e.awake) {
      e.intent = { type: 'hunting', tiles: [] };
    }
  }
}

export const TILE_INFO = {
  '#': 'Rock. Blocks movement and sight.',
  'o': 'Boulder. Cover from arrows; shove enemies into it to stun them.',
  'T': 'Pine. Cover: blocks an archer\'s line. Snakes hide in bramble, not here.',
  '.': 'Snow trail.',
  ',': 'Scree. Loose stone, sure enough footing.',
  '^': 'High ground. +1 damage striking from here; arrows miss you more often.',
  '~': 'Chasm. Rope (/) crosses it; anything shoved in does not come back.',
  '=': 'Your rope bridge. It holds for the way back.',
  '*': 'Ice. You slide without crampons (C); so do most beasts.',
  '%': 'Bramble. Bites for 1 without a machete (M); snakes hide in it.',
  'w': 'Shallow ford. Wading slows charges and wolves alike.',
  '+': 'Pass exit to the next region.',
  '>': 'Trailhead gate. Finish the quest, then come back here to win.',
  '?': 'Clue-stone. It tells the truth about the quest and the gear.',
  '&': 'Campfire. Rest once: heal, clear poison — but the pass shifts.',
  '!': 'Mountain tonic. [q] drinks: +8 health, clears poison.',
  ';': 'Throwing stones. [t] + direction: sting, or lure beasts to the noise.',
};

export function examineTile(game, x, y) {
  const region = currentRegion(game);
  const foe = enemyAt(region, x, y);
  if (foe && enemyVisible(game, foe)) {
    const intent = foe.intent
      ? { charge: 'It will CHARGE along the marked line — sidestep!',
          slam: 'It will SLAM the marked square — move!',
          shoot: 'It will SHOOT along the dotted line — break cover!',
          attack: 'It will strike you next turn.',
          stunned: 'Stunned — free hits.',
          fleeing: 'Fleeing in fear.',
          hunting: 'Hunting you.' }[foe.intent.type] ?? ''
      : 'It has not noticed you.';
    return `${foe.name} (${foe.glyph}) — ${foe.hp}/${foe.maxHp} hp, hits for ${foe.dmg}. ${intent}`;
  }
  const item = region.items.find(i => i.x === x && i.y === y);
  if (item?.kind === 'gear') return `${GEAR[item.gear].name} (${item.glyph}). ${GEAR[item.gear].use}`;
  if (item?.kind === 'relic') return 'The Sun Relic (*). Take it, and the dark wakes. Then run home.';
  if (item?.kind === 'curse-stone') return 'The curse-stone (O). Ring the iron bell (B) against it to break the curse.';
  const tile = tileAt(region, x, y);
  return TILE_INFO[tile] ?? 'Snow and silence.';
}

export function questStatusLine(game) {
  if (game.phase === 'won') return 'Quest complete. The mountain lets you go.';
  if (game.phase === 'dead') return 'Dead on the pass. The run is over.';
  if (game.objectiveDone) return 'Objective done — return to the trailhead gate (>) in Trailhead Pines.';
  return game.quest.verb;
}

export { MAP_W, MAP_H, GEAR, regionCol, regionRow };
