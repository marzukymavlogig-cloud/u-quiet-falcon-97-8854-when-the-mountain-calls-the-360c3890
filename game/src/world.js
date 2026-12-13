// The mountain pass: nine connected regions in a 3x3 grid, generated from
// one seed. The trailhead sits at the south-west, the summit shrine at the
// north-east, and every region is a full ASCII screen of its own — pines,
// river ford, chasm, icefall, bramble hollow — with exits that line up
// across region borders so the pass reads as one place, not nine rooms.
//
// Gear is placed before the danger it answers: the rope is always reachable
// before the chasm shortcut, the lantern before the dark, and so on. Gear
// opens the short, safe way; the long way round always exists, so a missed
// item is a harder road, never a dead run.

import { Rng } from './random.js';

export const MAP_W = 46;
export const MAP_H = 23;
export const START_REGION = 6;      // (0,2) Trailhead Pines
export const SUMMIT_REGION = 2;     // (2,0) Summit Shrine

export const REGION_DEFS = [
  { name: 'Windward Ridge', theme: 'ridge' },
  { name: 'The Icefall', theme: 'ice' },
  { name: 'Summit Shrine', theme: 'summit' },
  { name: 'Pine Hollow', theme: 'pines' },
  { name: 'The Chasm', theme: 'chasm' },
  { name: 'Bramble Hollow', theme: 'bramble' },
  { name: 'Trailhead Pines', theme: 'trailhead' },
  { name: 'River Ford', theme: 'river' },
  { name: 'Scree Slopes', theme: 'scree' },
];

export const GEAR = {
  rope:      { glyph: '/', name: 'climbing rope', use: 'Cross chasms (~) and rig a bridge behind you.' },
  lantern:   { glyph: 'L', name: 'storm lantern', use: 'See far in the dark; snakes and wraiths lose their edge.' },
  crampons:  { glyph: 'C', name: 'crampons', use: 'Ice (*) no longer slides you; high ground (^) is sure footing.' },
  firebrand: { glyph: 'F', name: 'firebrand', use: '[f] Wave it: wolves and snakes flee, wraiths burn.' },
  machete:   { glyph: 'M', name: 'machete', use: 'Bramble (%) parts for you; +1 damage against beasts.' },
  bell:      { glyph: 'B', name: 'iron bell', use: '[b] Ring it: wraiths freeze where they hover.' },
};

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    object: 'the Sun Relic (*)',
    verb: 'Take the Sun Relic from the summit shrine, then carry it back down to the trailhead gate (>).',
    gearHint: 'rope for the chasm, a lantern for what wakes when the relic lifts',
  },
  curse: {
    title: 'Break the Hollow Curse',
    object: 'the curse-stone (O)',
    verb: 'Ring the iron bell at the curse-stone (O) on the summit, then escape back to the trailhead gate (>).',
    gearHint: 'the iron bell above all — the stone will not break without it',
  },
  beast: {
    title: 'Drive Out the Hollow Beast',
    object: 'the Hollow Beast (V)',
    verb: 'Drive the Hollow Beast (V) from the summit shrine — wound it, burn it, ring it out — then return to the trailhead gate (>).',
    gearHint: 'firebrand and bell together; a machete if you mean to trade blows',
  },
};

const DIRS = [
  { dx: 0, dy: -1, name: 'north' }, { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' }, { dx: -1, dy: 0, name: 'west' },
];
export { DIRS };

export function regionCol(idx) { return idx % 3; }
export function regionRow(idx) { return Math.floor(idx / 3); }
export function regionAt(col, row) { return row * 3 + col; }
export function neighbours(idx) {
  const c = regionCol(idx), r = regionRow(idx), out = [];
  for (const d of DIRS) {
    const nc = c + d.dx, nr = r + d.dy;
    if (nc >= 0 && nc < 3 && nr >= 0 && nr < 3) out.push({ idx: regionAt(nc, nr), dir: d });
  }
  return out;
}
export function distanceFromStart(idx) {
  return Math.abs(regionCol(idx) - regionCol(START_REGION)) +
         Math.abs(regionRow(idx) - regionRow(START_REGION));
}

// Exit gaps sit at fixed points on each border, so leaving one region east
// arrives at the matching west gap of its neighbour — the pass is continuous.
export function exitTiles(idx) {
  const out = [];
  for (const { idx: to, dir } of neighbours(idx)) {
    const x = dir.dx === -1 ? 0 : dir.dx === 1 ? MAP_W - 1 : Math.floor(MAP_W / 2);
    const y = dir.dy === -1 ? 0 : dir.dy === 1 ? MAP_H - 1 : Math.floor(MAP_H / 2);
    out.push({ x, y, to, dir });
  }
  return out;
}

function blankGrid(fill = '.') {
  return Array.from({ length: MAP_H }, () => Array(MAP_W).fill(fill));
}

function scatter(rng, grid, ch, count, opts = {}) {
  let placed = 0, guard = 0;
  while (placed < count && guard++ < count * 40) {
    const x = rng.range(2, MAP_W - 3), y = rng.range(2, MAP_H - 3);
    if (grid[y][x] !== '.') continue;
    if (opts.cluster && rng.chance(0.7)) {
      // grow a small blob so terrain reads as a place, not confetti
      let cx = x, cy = y;
      for (let i = 0; i < rng.range(2, 6); i++) {
        if (cx > 1 && cy > 1 && cx < MAP_W - 2 && cy < MAP_H - 2 && grid[cy][cx] === '.') {
          grid[cy][cx] = ch; placed++;
        }
        const d = rng.pick(DIRS); cx += d.dx; cy += d.dy;
      }
    } else { grid[y][x] = ch; placed++; }
  }
  return placed;
}

// Terrain each theme is made of. Tactics live here: pines and boulders break
// an archer's line, high ground (^) strengthens whoever holds it, ice slides,
// bramble bites, chasms swallow the shoved, the river slows what wades it.
const THEME_TERRAIN = {
  trailhead: [['T', 26], [',', 30], ['o', 4], ['^', 4]],
  river:     [[',', 24], ['T', 12], ['o', 6], ['^', 6]],
  scree:     [[',', 60], ['o', 10], ['^', 12], ['T', 4]],
  pines:     [['T', 64], [',', 20], ['o', 5], ['%', 8]],
  chasm:     [[',', 26], ['o', 8], ['^', 8], ['T', 6]],
  bramble:   [['%', 54], ['T', 22], [',', 16], ['o', 4]],
  ridge:     [['^', 40], [',', 30], ['o', 10], ['*', 10]],
  ice:       [['*', 70], ['^', 14], ['o', 6], [',', 12]],
  summit:    [['^', 26], [',', 22], ['o', 8], ['*', 8], ['T', 4]],
};

function carveRiver(rng, grid) {
  // A wading river (~ is chasm-deep; the ford uses 'w' shallow water) that
  // snakes north-south with two shallow crossings, so it is a tactical
  // slow-zone for wolves and rams rather than a wall.
  let x = rng.range(16, 28);
  for (let y = 1; y < MAP_H - 1; y++) {
    for (const dx of [0, 1]) if (grid[y][x + dx] === '.' || grid[y][x + dx] === ',') grid[y][x + dx] = 'w';
    x += rng.range(-1, 1);
    x = Math.max(8, Math.min(MAP_W - 10, x));
  }
}

function carveChasm(rng, grid) {
  // The chasm cuts the region in two. With the rope you cross anywhere and
  // leave a bridge; without it you must walk the long way round the pass.
  let x = rng.range(19, 25);
  for (let y = 1; y < MAP_H - 1; y++) {
    for (const dx of [0, 1]) grid[y][x + dx] = '~';
    x += rng.range(-1, 1);
    x = Math.max(12, Math.min(MAP_W - 14, x));
  }
}

function generateRegion(rng, idx) {
  const def = REGION_DEFS[idx];
  const grid = blankGrid('.');
  for (let x = 0; x < MAP_W; x++) { grid[0][x] = '#'; grid[MAP_H - 1][x] = '#'; }
  for (let y = 0; y < MAP_H; y++) { grid[y][0] = '#'; grid[y][MAP_W - 1] = '#'; }
  for (const [ch, n] of THEME_TERRAIN[def.theme]) scatter(rng, grid, ch, n, { cluster: true });
  scatter(rng, grid, '#', rng.range(14, 26), { cluster: true });
  if (def.theme === 'river') carveRiver(rng, grid);
  if (def.theme === 'chasm') carveChasm(rng, grid);
  if (def.theme === 'pines' || def.theme === 'trailhead') scatter(rng, grid, 'T', 10, { cluster: true });
  // keep the middle of every border and the spawn aprons clear
  for (const e of exitTiles(idx)) {
    grid[e.y][e.x] = '+';
    const ix = e.x === 0 ? 1 : e.x === MAP_W - 1 ? MAP_W - 2 : e.x;
    const iy = e.y === 0 ? 1 : e.y === MAP_H - 1 ? MAP_H - 2 : e.y;
    if (grid[iy][ix] === '#' || grid[iy][ix] === '~') grid[iy][ix] = '.';
  }
  return {
    idx, name: def.name, theme: def.theme, grid,
    enemies: [], items: [], visited: false, shifts: 0,
    explored: new Set(), weather: 'clear', campfireUsed: false,
    dark: def.theme === 'pines', // dense canopy: the lantern earns its keep here
  };
}

// Tiles a walker without special gear can stand on. Gear widens this:
// rope -> chasm, machete -> bramble without pain (bramble is passable but
// bites), crampons -> ice without sliding (ice is passable but treacherous).
export const SOLID = new Set(['#', 'o', 'T']);
export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '#';
  return region.grid[y][x];
}
export function walkable(tile, gear = []) {
  if (SOLID.has(tile)) return false;
  if (tile === '~') return gear.includes('rope');
  return true;
}
export function blocksSight(tile) { return tile === '#' || tile === 'T' || tile === 'o'; }

// Breadth-first reachability inside one region (gear-aware). Used by
// generation to guarantee the pass can always be crossed, by the shifting
// pass to guarantee it never seals itself shut, and by the tests.
export function reachable(region, sx, sy, gear = []) {
  const seen = new Set([`${sx},${sy}`]);
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy, key = `${nx},${ny}`;
      if (seen.has(key) || nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      if (!walkable(tileAt(region, nx, ny), gear)) continue;
      seen.add(key); queue.push([nx, ny]);
    }
  }
  return seen;
}

function ensureConnected(rng, region) {
  // Carve a wandering corridor from the first exit to every other exit and
  // to the region heart, so no seed ever walls the pass shut. The chasm
  // region is exempt across its cut: that is the rope's whole point, and
  // the long way round the grid remains open.
  const exits = exitTiles(region.idx);
  const anchors = [...exits.map(e => [e.x, e.y]), [Math.floor(MAP_W / 2), Math.floor(MAP_H / 2)]];
  const [sx, sy] = anchors[0];
  for (const [tx, ty] of anchors.slice(1)) {
    let x = sx, y = sy, guard = 0;
    while ((x !== tx || y !== ty) && guard++ < 400) {
      if (region.theme !== 'chasm' || tileAt(region, x, y) !== '~') {
        if (SOLID.has(tileAt(region, x, y)) && x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1) {
          region.grid[y][x] = rng.chance(0.3) ? ',' : '.';
        }
      }
      if (x !== tx && (y === ty || rng.chance(0.55))) x += Math.sign(tx - x);
      else if (y !== ty) y += Math.sign(ty - y);
      // never carve through the chasm cut itself
      if (region.theme === 'chasm' && tileAt(region, x, y) === '~') break;
    }
  }
  for (const e of exits) region.grid[e.y][e.x] = '+';
}

function freeTile(rng, region, taken, opts = {}) {
  for (let tries = 0; tries < 300; tries++) {
    const x = rng.range(2, MAP_W - 3), y = rng.range(2, MAP_H - 3);
    const t = tileAt(region, x, y);
    if (!walkable(t) || t === '+' || t === '~' || t === '%' || t === 'w') continue;
    if (taken.has(`${region.idx}:${x},${y}`)) continue;
    if (opts.farFrom && Math.abs(x - opts.farFrom[0]) + Math.abs(y - opts.farFrom[1]) < (opts.minDist ?? 8)) continue;
    taken.add(`${region.idx}:${x},${y}`);
    return { x, y };
  }
  return null;
}

const ENEMY_TABLE = {
  // kind: [hp, damage, glyph, name] — tactics live in engine.js
  wolf:     { hp: 6,  dmg: 2, glyph: 'w', name: 'pass wolf' },
  ram:      { hp: 9,  dmg: 4, glyph: 'r', name: 'crag ram' },
  archer:   { hp: 5,  dmg: 3, glyph: 'a', name: 'shrine archer' },
  snake:    { hp: 3,  dmg: 1, glyph: 's', name: 'snow snake' },
  wraith:   { hp: 8,  dmg: 3, glyph: 'W', name: 'hollow wraith' },
  yeti:     { hp: 16, dmg: 5, glyph: 'Y', name: 'old yeti' },
  cutpurse: { hp: 5,  dmg: 1, glyph: 'g', name: 'cutpurse' },
  beast:    { hp: 22, dmg: 5, glyph: 'V', name: 'the Hollow Beast' },
};
export { ENEMY_TABLE };

let enemySerial = 1;
export function makeEnemy(kind, regionIdx, x, y) {
  const base = ENEMY_TABLE[kind];
  return {
    id: enemySerial++, kind, region: regionIdx, x, y,
    hp: base.hp, maxHp: base.hp, dmg: base.dmg,
    glyph: base.glyph, name: base.name,
    stun: 0, scared: 0, windup: null, aim: null, intent: null,
    cooldown: 0, hasLoot: false, awake: false, phase: 0,
  };
}

// Which ordinary encounters each region offers. Every kind asks a different
// question: sidestep the ram, break the archer's line, scatter the pack,
// watch the bramble, ring the wraith, bait the yeti's slam, chase or
// forgive the cutpurse.
const REGION_ENEMIES = {
  trailhead: ['wolf'],
  river: ['wolf', 'snake', 'cutpurse'],
  scree: ['ram', 'snake', 'cutpurse'],
  pines: ['wolf', 'wolf', 'snake'],
  chasm: ['archer', 'ram'],
  bramble: ['snake', 'snake', 'wolf'],
  ridge: ['ram', 'archer', 'wolf'],
  ice: ['wolf', 'archer', 'yeti'],
  summit: ['archer', 'wraith'],
};

export function createWorld(seedText) {
  const rng = new Rng(seedText);
  const questType = rng.pick(['relic', 'curse', 'beast']);
  const regions = [];
  for (let idx = 0; idx < 9; idx++) {
    const region = generateRegion(rng.fork(`region-${idx}`), idx);
    ensureConnected(rng.fork(`carve-${idx}`), region);
    regions.push(region);
  }
  const taken = new Set();
  const place = (regionIdx, item, opts) => {
    const spot = freeTile(rng, regions[regionIdx], taken, opts);
    if (spot) regions[regionIdx].items.push({ ...item, ...spot });
    return spot;
  };

  // The trailhead gate you must return to, and where you start beside it.
  const start = regions[START_REGION];
  start.grid[MAP_H - 3][3] = '>';
  taken.add(`${START_REGION}:3,${MAP_H - 3}`);
  const playerStart = { region: START_REGION, x: 5, y: MAP_H - 3 };

  // A true clue, early: a weathered stone (?) in River Ford or Pine Hollow
  // that names the quest, the way, and the gear that answers it. It never
  // lies — the mountain is hard enough without lying stones.
  const clueRegion = rng.pick([7, 3]);
  const clueSpot = place(clueRegion, { kind: 'clue', glyph: '?' });
  const quest = QUESTS[questType];
  const clueText =
    `The stone reads: "${quest.title}. ${quest.object} waits at the Summit Shrine, ` +
    `north-east across the pass. Carry ${quest.gearHint}. ` +
    `The way back will not be the way you came — the pass changes behind you."`;

  // Gear before the danger it answers, shuffled a little by the seed so the
  // route is a decision, not a memorised shopping list.
  const gearPlan = [
    ['rope', rng.pick([7, 8, 3])],        // before the chasm shortcut
    ['lantern', rng.pick([7, 6, 8])],     // before Pine Hollow's dark
    ['crampons', rng.pick([8, 3, 5])],    // before the Icefall
    ['firebrand', rng.pick([3, 8, 7])],   // before wolves thicken
    ['machete', rng.pick([8, 7, 3])],     // before Bramble Hollow
    ['bell', questType === 'curse' ? rng.pick([3, 5, 8]) : rng.pick([5, 3, 1])],
  ];
  const gearPlaced = {};
  for (const [kind, regionIdx] of gearPlan) {
    gearPlaced[kind] = place(regionIdx, { kind: 'gear', gear: kind, glyph: GEAR[kind].glyph });
    if (gearPlaced[kind]) gearPlaced[kind].region = regionIdx;
  }

  // Consumables sprinkled where a careful player will detour for them.
  for (const idx of [6, 7, 8, 3, 5, 1, 0]) {
    place(idx, { kind: 'potion', glyph: '!' });
    if (idx % 2 === 1) place(idx, { kind: 'stones', glyph: ';' });
  }
  // Campfires: one real rest per fire, and resting lets the pass shift.
  for (const idx of [6, 3, 0]) place(idx, { kind: 'campfire', glyph: '&' });

  // The objective on the summit.
  const summit = regions[SUMMIT_REGION];
  const objSpot = { x: Math.floor(MAP_W / 2), y: 4 };
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = objSpot.x + dx, y = objSpot.y + dy;
    if (x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1 && tileAt(summit, x, y) !== '+') {
      summit.grid[y][x] = Math.abs(dx) === 3 || Math.abs(dy) === 2 ? '^' : '.';
    }
  }
  if (questType === 'relic') summit.items.push({ kind: 'relic', glyph: '*', ...objSpot });
  if (questType === 'curse') summit.items.push({ kind: 'curse-stone', glyph: 'O', ...objSpot });
  taken.add(`${SUMMIT_REGION}:${objSpot.x},${objSpot.y}`);

  // Ordinary encounters, scaled by distance from the trailhead.
  for (const region of regions) {
    const kinds = REGION_ENEMIES[region.theme] ?? ['wolf'];
    const extra = distanceFromStart(region.idx) >= 3 && rng.chance(0.6) ? 1 : 0;
    const count = region.idx === START_REGION ? 1 : kinds.length + extra;
    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length];
      const spot = freeTile(rng, region, taken,
        region.idx === START_REGION ? { farFrom: [playerStart.x, playerStart.y], minDist: 18 } : {});
      if (spot) region.enemies.push(makeEnemy(kind, region.idx, spot.x, spot.y));
    }
  }
  if (questType === 'beast') {
    summit.enemies.push(makeEnemy('beast', SUMMIT_REGION, objSpot.x, objSpot.y));
  } else if (questType === 'curse') {
    summit.enemies.push(makeEnemy('wraith', SUMMIT_REGION, objSpot.x - 4, objSpot.y + 2));
  }

  return {
    seed: String(seedText), questType, quest, clueText,
    clueRegion, clueSpot, gearPlaced, regions, playerStart,
    objective: { region: SUMMIT_REGION, ...objSpot },
  };
}
