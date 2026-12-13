// Screenshot staging: ?shot=title|cover|deep|win builds a real game state
// through the same engine the player uses, then poses an ordinary encounter
// at its most decision-dense moment — marked charge line, dotted archer aim,
// gear panel half-earned — so the screenshots are honest renders of play.

import { makeEnemy, MAP_W, MAP_H } from './world.js';
import { computeIntents, say } from './engine.js';

function revealRegion(game, regionIdx) {
  const region = game.regions[regionIdx];
  region.visited = true;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) region.explored.add(`${x},${y}`);
  }
}

function clearAround(region, cx, cy, r = 7) {
  for (let y = Math.max(1, cy - r); y <= Math.min(MAP_H - 2, cy + r); y++) {
    for (let x = Math.max(1, cx - r); x <= Math.min(MAP_W - 2, cx + r); x++) {
      if (['#','o','T','%','~'].includes(region.grid[y][x])) region.grid[y][x] = '.';
    }
  }
}

export function applyShot(game, name) {
  const p = game.player;
  if (name === 'cover') {
    // Mid-pass, at the chasm: rope rigged, ram winding up along the marked
    // line, archer drawing, wolves closing — shove, sidestep, burn or run?
    const region = game.regions[4];
    revealRegion(game, 4);
    game.regions[6].visited = game.regions[7].visited = game.regions[3].visited = true;
    game.stats.regionsSeen = 4;
    p.region = 4; p.x = 20; p.y = 11;
    clearAround(region, p.x, p.y, 8);
    region.grid[11][22] = '~'; region.grid[10][22] = '~'; region.grid[12][22] = '~';
    region.grid[11][21] = '='; // the rope bridge you rigged
    region.grid[8][16] = 'T'; region.grid[8][17] = 'T'; region.grid[15][16] = 'T';
    region.grid[14][17] = '^'; region.grid[14][18] = '^'; region.grid[15][18] = '^';
    region.grid[9][26] = '%'; region.grid[13][26] = '%'; region.grid[7][24] = 'o';
    region.grid[16][24] = '*'; region.grid[16][25] = '*'; region.grid[6][15] = ',';
    for (const [tx, ty, ch] of [[13,12,','],[14,13,','],[13,14,'T'],[28,12,','],[29,13,'^'],
      [28,17,'T'],[15,5,'^'],[16,5,'^'],[27,5,','],[12,9,','],[30,9,'T'],[31,10,'T']]) {
      region.grid[ty][tx] = ch;
    }
    region.items = [
      { kind: 'potion', glyph: '!', x: 17, y: 16 },
      { kind: 'stones', glyph: ';', x: 26, y: 15 },
      { kind: 'campfire', glyph: '&', x: 14, y: 8 },
    ];
    p.gear = ['rope', 'lantern', 'firebrand', 'machete'];
    p.hp = 17; p.stamina = 4; p.potions = 2; p.stones = 6;
    game.clueFound = true;
    game.turn = 86;
    game.stats.kills = 5; game.stats.gearFound = 4;
    region.enemies = [];
    const ram = makeEnemy('ram', 4, 20, 6);
    ram.awake = true; ram.windup = { dx: 0, dy: 1 };
    const archer = makeEnemy('archer', 4, 27, 8);
    archer.awake = true; archer.aim = { x: p.x, y: p.y };
    const wolf1 = makeEnemy('wolf', 4, 17, 13); wolf1.awake = true; wolf1.hp = 4;
    const wolf2 = makeEnemy('wolf', 4, 16, 9); wolf2.awake = true;
    const snake = makeEnemy('snake', 4, 25, 9); snake.awake = true;
    region.enemies.push(ram, archer, wolf1, wolf2, snake);
    game.log = [];
    say(game, '— The Chasm —', 'region');
    say(game, 'You rig the rope and cross. The bridge (=) will hold for your return.', 'good');
    say(game, 'The crag ram paws the ground — it will charge along the marked line!', 'warn');
    say(game, 'The shrine archer draws — break the dotted line with cover!', 'warn');
    say(game, 'Wolves close in. Firebrand [f], shove [Shift], or sidestep?', 'info');
    computeIntents(game);
    return { screen: 'play' };
  }
  if (name === 'deep') {
    // The summit: objective in sight, wraith and archer between you and it,
    // full gear, storm rising. The end of the road out — and the start back.
    const region = game.regions[2];
    revealRegion(game, 2);
    for (const idx of [6, 7, 8, 3, 4, 5, 1, 0]) game.regions[idx].visited = true;
    game.stats.regionsSeen = 9;
    p.region = 2; p.x = 23; p.y = 13;
    clearAround(region, p.x, p.y, 9);
    region.grid[10][20] = '^'; region.grid[10][26] = '^'; region.grid[15][19] = 'T';
    region.grid[15][27] = 'o'; region.grid[8][23] = '*'; region.grid[8][24] = '*';
    p.gear = ['rope', 'lantern', 'crampons', 'firebrand', 'machete', 'bell'];
    p.hp = 13; p.stamina = 5; p.potions = 1; p.stones = 3;
    game.clueFound = true;
    game.turn = 214;
    game.stats.kills = 11; game.stats.gearFound = 6; game.stats.shifts = 3;
    region.enemies = region.enemies.filter(e => e.kind === 'beast');
    const wraith = makeEnemy('wraith', 2, 20, 9); wraith.awake = true;
    const archer = makeEnemy('archer', 2, 29, 7); archer.awake = true; archer.aim = { x: p.x, y: p.y };
    const yeti = makeEnemy('yeti', 2, 27, 14); yeti.awake = true; yeti.windup = { x: p.x + 1, y: p.y };
    region.enemies.push(wraith, archer, yeti);
    game.log = [];
    say(game, '— Summit Shrine —', 'region');
    say(game, game.clueText, 'clue');
    say(game, 'The old yeti raises both fists over the marked ground — move!', 'warn');
    say(game, 'Bell [b] for the wraith. High ground (^) for the archer.', 'info');
    computeIntents(game);
    return { screen: 'play' };
  }
  if (name === 'win') {
    p.gear = ['rope', 'lantern', 'crampons', 'firebrand', 'machete', 'bell'];
    p.hp = 15;
    game.clueFound = true;
    game.objectiveDone = true;
    game.phase = 'won';
    game.turn = 268;
    Object.assign(game.stats, {
      kills: 14, gearFound: 6, regionsSeen: 9, shifts: 5,
      shoves: 6, stonesThrown: 8, damageTaken: 21,
    });
    return { screen: 'play' };
  }
  return { screen: 'title' };
}
