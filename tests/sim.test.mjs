// Node test-suite for When the Mountain Calls: drives the same pure engine
// the browser uses. Covers seed determinism, nine-region connectivity, quest
// / clue / gear placement, every enemy's tactical telegraph and counter,
// gear-gated terrain, the shifting pass, permadeath and the win path.
// Run: node tests/sim.test.mjs

import assert from 'node:assert/strict';
import { Rng, hashSeed, dailySeed } from '../game/src/random.js';
import {
  MAP_W, MAP_H, createWorld, exitTiles, reachable, tileAt, walkable,
  neighbours, makeEnemy, GEAR,
} from '../game/src/world.js';
import {
  createGame, tryMove, shove, throwStone, waveFirebrand, ringBell,
  drinkPotion, waitTurn, dash, hurtPlayer, examineTile, computeIntents,
  hasLineOfSight, visibleTiles, questStatusLine, runRating, shiftRegion,
} from '../game/src/engine.js';

let passed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (err) { console.error(`FAIL: ${name}\n  ${err.message}`); process.exitCode = 1; }
}
function clearArea(region, cx, cy, r = 6, ch = '.') {
  for (let y = Math.max(1, cy - r); y <= Math.min(MAP_H - 2, cy + r); y++) {
    for (let x = Math.max(1, cx - r); x <= Math.min(MAP_W - 2, cx + r); x++) {
      region.grid[y][x] = ch;
    }
  }
}
function stage(seed = 'test-seed') {
  const game = createGame(seed);
  const region = game.regions[game.player.region];
  clearArea(region, 22, 11, 8);
  region.enemies = [];
  game.player.x = 22; game.player.y = 11;
  game.player.hp = 24; game.player.stamina = 6;
  return { game, region };
}

// --- RNG / seeds -----------------------------------------------------------
check('rng is deterministic per seed', () => {
  const a = new Rng('falcon'), b = new Rng('falcon');
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
  assert.notEqual(hashSeed('falcon-1'), hashSeed('falcon-2'));
});
check('daily seed format', () => {
  assert.match(dailySeed(new Date(2026, 11, 13)), /^pass-2026-12-13$/);
});

// --- world generation ------------------------------------------------------
check('same seed rebuilds identical pass and quest', () => {
  const a = createWorld('mountain-calls-1'), b = createWorld('mountain-calls-1');
  assert.equal(a.questType, b.questType);
  for (let i = 0; i < 9; i++) {
    assert.deepEqual(a.regions[i].grid, b.regions[i].grid);
    assert.equal(a.regions[i].enemies.length, b.regions[i].enemies.length);
  }
});
check('all three quests occur across seeds', () => {
  const seen = new Set();
  for (let i = 0; i < 120; i++) seen.add(createWorld(`seed-${i}`).questType);
  assert.deepEqual([...seen].sort(), ['beast', 'curse', 'relic']);
});
check('nine regions, exits line up with neighbours', () => {
  const w = createWorld('exits');
  assert.equal(w.regions.length, 9);
  for (let idx = 0; idx < 9; idx++) {
    const exits = exitTiles(idx);
    assert.equal(exits.length, neighbours(idx).length);
    for (const e of exits) {
      assert.equal(tileAt(w.regions[idx], e.x, e.y), '+');
      const back = exitTiles(e.to).find(x => x.to === idx);
      assert.ok(back, `region ${e.to} has no way back to ${idx}`);
    }
  }
});
check('every region is internally crossable (chasm needs rope)', () => {
  for (let s = 0; s < 40; s++) {
    const w = createWorld(`cross-${s}`);
    for (const region of w.regions) {
      const exits = exitTiles(region.idx);
      const reach = reachable(region, exits[0].x, exits[0].y, ['rope']);
      for (const e of exits) {
        assert.ok(reach.has(`${e.x},${e.y}`),
          `seed cross-${s} region ${region.name}: exit to ${e.to} unreachable with rope`);
      }
      if (region.theme !== 'chasm') {
        const bare = reachable(region, exits[0].x, exits[0].y, []);
        for (const e of exits) {
          assert.ok(bare.has(`${e.x},${e.y}`),
            `seed cross-${s} region ${region.name}: exit sealed without gear`);
        }
      }
    }
  }
});
check('clue is early, true, and names quest + gear', () => {
  for (let s = 0; s < 30; s++) {
    const w = createWorld(`clue-${s}`);
    assert.ok([7, 3].includes(w.clueRegion));
    assert.ok(w.clueText.includes(w.quest.title));
    assert.ok(w.clueText.includes('Summit Shrine'));
    assert.ok(w.regions[w.clueRegion].items.some(i => i.kind === 'clue'));
  }
});
check('all six gear pieces placed before their danger', () => {
  for (let s = 0; s < 30; s++) {
    const w = createWorld(`gear-${s}`);
    for (const kind of Object.keys(GEAR)) {
      assert.ok(w.gearPlaced[kind], `seed gear-${s}: ${kind} missing`);
    }
    assert.ok(w.gearPlaced.rope.region !== 4, 'rope must precede the chasm');
    assert.ok(w.gearPlaced.lantern.region !== 3, 'lantern must precede the dark pines');
    assert.ok(w.gearPlaced.crampons.region !== 1, 'crampons must precede the icefall');
    assert.ok(w.gearPlaced.machete.region !== 5, 'machete must precede bramble hollow');
    if (w.questType === 'curse') assert.ok(w.gearPlaced.bell.region !== 2);
  }
});
check('objective sits on the summit', () => {
  for (let s = 0; s < 30; s++) {
    const w = createWorld(`obj-${s}`);
    const summit = w.regions[2];
    if (w.questType === 'relic') assert.ok(summit.items.some(i => i.kind === 'relic'));
    if (w.questType === 'curse') assert.ok(summit.items.some(i => i.kind === 'curse-stone'));
    if (w.questType === 'beast') assert.ok(summit.enemies.some(e => e.kind === 'beast'));
  }
});

// --- movement, terrain, gear ----------------------------------------------
check('bumping a wall is free and explains it', () => {
  const { game, region } = stage();
  region.grid[11][23] = '#';
  const turn = game.turn;
  assert.equal(tryMove(game, 1, 0), false);
  assert.equal(game.turn, turn);
  assert.ok(game.log.at(-1).text.includes('rock'));
});
check('chasm blocks without rope, rope rigs a bridge', () => {
  const { game, region } = stage();
  region.grid[11][23] = '~';
  assert.equal(tryMove(game, 1, 0), false);
  assert.ok(game.log.at(-1).text.includes('rope'));
  game.player.gear.push('rope');
  assert.equal(tryMove(game, 1, 0), true);
  assert.equal(region.grid[11][23], '=');
});
check('ice slides without crampons, not with', () => {
  const { game, region } = stage();
  region.grid[11][23] = '*';
  tryMove(game, 1, 0);
  assert.equal(game.player.x, 24, 'slid one extra tile');
  const g2 = stage('ice-2');
  g2.region.grid[11][23] = '*';
  g2.game.player.gear.push('crampons');
  tryMove(g2.game, 1, 0);
  assert.equal(g2.game.player.x, 23);
});
check('bramble bites without machete, parts with it', () => {
  const { game, region } = stage();
  region.grid[11][23] = '%';
  tryMove(game, 1, 0);
  assert.equal(game.player.hp, 23);
  const g2 = stage('bramble-2');
  g2.region.grid[11][23] = '%';
  g2.game.player.gear.push('machete');
  tryMove(g2.game, 1, 0);
  assert.equal(g2.game.player.hp, 24);
});
check('gear pickup teaches its use', () => {
  const { game, region } = stage();
  region.items.push({ kind: 'gear', gear: 'firebrand', glyph: 'F', x: 23, y: 11 });
  tryMove(game, 1, 0);
  assert.ok(game.player.gear.includes('firebrand'));
  assert.ok(game.log.some(l => l.text.includes('firebrand')));
});
check('clue pickup reads the true clue', () => {
  const { game, region } = stage();
  region.items.push({ kind: 'clue', glyph: '?', x: 23, y: 11 });
  tryMove(game, 1, 0);
  assert.equal(game.clueFound, true);
  assert.ok(game.log.some(l => l.kind === 'clue'));
});
check('dash moves two, costs stamina, refuses walls', () => {
  const { game, region } = stage();
  assert.equal(dash(game, 1, 0), true);
  assert.equal(game.player.x, 24);
  assert.ok(game.player.stamina <= 5);
  region.grid[11][26] = '#';
  assert.equal(dash(game, 1, 0), false);
});
check('brace halves the next hit and restores stamina', () => {
  const { game } = stage();
  game.player.stamina = 1;
  waitTurn(game);
  assert.ok(game.player.stamina >= 4);
  game.player.brace = true;
  hurtPlayer(game, 6, 'test hit');
  assert.equal(game.player.hp, 21);
});
check('potion heals, clears poison, refuses at full health', () => {
  const { game } = stage();
  assert.equal(drinkPotion(game), false);
  game.player.hp = 10; game.player.poison = 2;
  assert.equal(drinkPotion(game), true);
  assert.equal(game.player.hp, 18);
  assert.equal(game.player.poison, 0);
});

// --- tactical encounters ----------------------------------------------------
check('ram telegraphs charge, sidestep crashes it stunned', () => {
  const { game, region } = stage();
  const ram = makeEnemy('ram', game.player.region, 22, 7);
  ram.awake = true;
  region.enemies.push(ram);
  waitTurn(game); // ram paws the ground
  assert.ok(ram.windup, 'ram winding up');
  computeIntents(game);
  assert.equal(ram.intent.type, 'charge');
  assert.ok(ram.intent.tiles.some(t => t.x === 22 && t.y === 11));
  tryMove(game, 1, 0); // sidestep: ram charges past / crashes
  assert.equal(game.player.hp, 24, 'sidestep avoided the charge');
});
check('ram charge hits a player who stays in line', () => {
  const { game, region } = stage();
  const ram = makeEnemy('ram', game.player.region, 22, 7);
  ram.awake = true;
  region.enemies.push(ram);
  waitTurn(game);
  waitTurn(game);
  assert.ok(game.player.hp < 24, `hp ${game.player.hp}`);
});
check('archer aims along a line, cover breaks the shot', () => {
  const { game, region } = stage();
  const archer = makeEnemy('archer', game.player.region, 28, 11);
  archer.awake = true;
  region.enemies.push(archer);
  waitTurn(game);
  assert.ok(archer.aim, 'archer aiming');
  computeIntents(game);
  assert.equal(archer.intent.type, 'shoot');
  region.grid[11][25] = 'T'; // step behind a pine: line broken
  assert.equal(hasLineOfSight(region, 28, 11, 22, 11), false);
  const hp = game.player.hp;
  waitTurn(game);
  assert.equal(game.player.hp, hp, 'cover stopped the arrow');
});
check('shove into chasm kills, into rock stuns', () => {
  const { game, region } = stage();
  const wolf = makeEnemy('wolf', game.player.region, 23, 11);
  wolf.awake = true;
  region.enemies.push(wolf);
  region.grid[11][24] = '~';
  assert.equal(shove(game, 1, 0), true);
  assert.equal(region.enemies.includes(wolf), false);
  const g2 = stage('shove-2');
  const ram = makeEnemy('ram', g2.game.player.region, 23, 11);
  ram.awake = true;
  g2.region.enemies.push(ram);
  g2.region.grid[11][24] = '#';
  shove(g2.game, 1, 0);
  assert.ok(ram.stun >= 1 || ram.hp < ram.maxHp);
});
check('firebrand scatters wolves, bell freezes wraiths', () => {
  const { game, region } = stage();
  game.player.gear.push('firebrand', 'bell');
  const wolf = makeEnemy('wolf', game.player.region, 24, 11); wolf.awake = true;
  const wraith = makeEnemy('wraith', game.player.region, 20, 11); wraith.awake = true;
  region.enemies.push(wolf, wraith);
  waveFirebrand(game);
  assert.ok(wolf.scared > 0 || wolf.x > 24);
  ringBell(game);
  assert.ok(wraith.stun > 0);
});
check('firebrand and bell refuse when not carried', () => {
  const { game } = stage();
  assert.equal(waveFirebrand(game), false);
  assert.equal(ringBell(game), false);
});
check('stone throw stings and lures', () => {
  const { game, region } = stage();
  const wolf = makeEnemy('wolf', game.player.region, 26, 11); wolf.awake = true;
  region.enemies.push(wolf);
  const stones = game.player.stones;
  throwStone(game, 1, 0);
  assert.equal(game.player.stones, stones - 1);
  assert.ok(wolf.hp < wolf.maxHp || wolf.x !== 26);
});
check('yeti marks a 3x3 slam, stepping out leaves it open', () => {
  const { game, region } = stage();
  const yeti = makeEnemy('yeti', game.player.region, 24, 11); yeti.awake = true;
  region.enemies.push(yeti);
  waitTurn(game);
  assert.ok(yeti.windup, 'yeti winding up');
  computeIntents(game);
  assert.equal(yeti.intent.type, 'slam');
  assert.equal(yeti.intent.tiles.length, 9);
  tryMove(game, -1, 0); // step away from the marked ground
  assert.equal(game.player.hp, 24);
});
check('wolf pack flank bonus applies', () => {
  const { game, region } = stage();
  const w1 = makeEnemy('wolf', game.player.region, 21, 11); w1.awake = true;
  const w2 = makeEnemy('wolf', game.player.region, 23, 11); w2.awake = true;
  region.enemies.push(w1, w2);
  throwStone(game, 0, -1); // spend a turn without bracing
  assert.ok(game.player.hp <= 24 - 5, `hp ${game.player.hp} (2+1 flank + 2)`);
});
check('cutpurse steals a tonic and flees', () => {
  const { game, region } = stage();
  const g = makeEnemy('cutpurse', game.player.region, 23, 11); g.awake = true;
  region.enemies.push(g);
  const potions = game.player.potions;
  waitTurn(game);
  assert.equal(game.player.potions, potions - 1);
  assert.equal(g.hasLoot, true);
});
check('snake venom poisons over turns', () => {
  const { game, region } = stage();
  const snake = makeEnemy('snake', game.player.region, 23, 11); snake.awake = true;
  region.enemies.push(snake);
  waitTurn(game);
  assert.ok(game.player.poison > 0 || game.player.hp < 23);
});
check('examine reads intent and terrain tactics', () => {
  const { game, region } = stage();
  const ram = makeEnemy('ram', game.player.region, 22, 7);
  ram.awake = true; ram.windup = { dx: 0, dy: 1 };
  region.enemies.push(ram);
  computeIntents(game);
  assert.ok(examineTile(game, 22, 7).includes('CHARGE'));
  region.grid[11][25] = '^';
  assert.ok(examineTile(game, 25, 11).includes('High ground'));
});
check('high ground adds attack damage', () => {
  let sawBonus = false;
  for (let i = 0; i < 12 && !sawBonus; i++) {
    const { game, region } = stage(`hg-${i}`);
    region.grid[11][22] = '^';
    const wolf = makeEnemy('wolf', game.player.region, 23, 11);
    wolf.hp = 99; wolf.maxHp = 99;
    region.enemies.push(wolf);
    tryMove(game, 1, 0);
    sawBonus = game.log.some(l => l.text.includes('high ground'));
  }
  assert.ok(sawBonus);
});

// --- the changing pass, travel, endings ------------------------------------
check('travelling east arrives at the matching west gap', () => {
  const game = createGame('travel');
  const region = game.regions[6];
  const exit = exitTiles(6).find(e => e.to === 7);
  game.player.x = exit.x - 1; game.player.y = exit.y;
  region.enemies = [];
  clearArea(region, exit.x - 1, exit.y, 2);
  game.player.x = exit.x - 1; game.player.y = exit.y;
  tryMove(game, 1, 0);
  assert.equal(game.player.region, 7);
  assert.equal(game.player.x, 1);
});
check('turning back shifts the pass but never seals it', () => {
  for (let s = 0; s < 20; s++) {
    const game = createGame(`shift-${s}`);
    game.player.gear = ['rope'];
    for (const region of game.regions) {
      region.visited = true;
      game.player.region = region.idx;
      game.player.x = 22; game.player.y = 11;
      shiftRegion(game, region, true);
      const exits = exitTiles(region.idx);
      const reach = reachable(region, exits[0].x, exits[0].y, ['rope']);
      for (const e of exits) {
        assert.ok(reach.has(`${e.x},${e.y}`),
          `seed shift-${s} ${region.name} sealed after shift`);
      }
    }
  }
});
check('relic quest: take it, storm rises, gate wins', () => {
  let game = null;
  for (let i = 0; i < 60 && !game; i++) {
    const g = createGame(`relic-${i}`);
    if (g.questType === 'relic') game = g;
  }
  assert.ok(game);
  game.player.region = 2;
  game.player.x = game.objective.x; game.player.y = game.objective.y;
  game.regions[2].enemies = [];
  waitTurn(game);
  // stepping onto the relic tile triggers pickup; simulate the step
  game.player.x = game.objective.x - 1; game.player.y = game.objective.y;
  clearArea(game.regions[2], game.objective.x, game.objective.y, 2);
  game.regions[2].items.push({ kind: 'relic', glyph: '*', x: game.objective.x, y: game.objective.y });
  tryMove(game, 1, 0);
  assert.equal(game.objectiveDone, true);
  assert.equal(game.storm, true);
  assert.ok(questStatusLine(game).includes('trailhead'));
  game.player.region = 6;
  game.regions[6].enemies = [];
  const gate = { x: 3, y: MAP_H - 3 };
  game.player.x = gate.x + 1; game.player.y = gate.y;
  clearArea(game.regions[6], gate.x, gate.y, 2);
  game.regions[6].grid[gate.y][gate.x] = '>';
  tryMove(game, -1, 0);
  assert.equal(game.phase, 'won');
  assert.ok(runRating(game).score > 50);
});
check('curse needs the bell', () => {
  let game = null;
  for (let i = 0; i < 60 && !game; i++) {
    const g = createGame(`curse-${i}`);
    if (g.questType === 'curse') game = g;
  }
  assert.ok(game);
  game.player.region = 2;
  game.regions[2].enemies = [];
  clearArea(game.regions[2], game.objective.x, game.objective.y, 2);
  game.regions[2].items = [{ kind: 'curse-stone', glyph: 'O', x: game.objective.x, y: game.objective.y }];
  game.player.x = game.objective.x - 1; game.player.y = game.objective.y;
  tryMove(game, 1, 0);
  assert.equal(game.objectiveDone, false, 'no bell, no break');
  game.player.gear.push('bell');
  tryMove(game, -1, 0);
  tryMove(game, 1, 0);
  assert.equal(game.objectiveDone, true);
});
check('death is permanent', () => {
  const { game } = stage();
  hurtPlayer(game, 999, 'the mountain');
  assert.equal(game.phase, 'dead');
  assert.equal(tryMove(game, 1, 0), false);
  assert.ok(questStatusLine(game).includes('Dead'));
});
check('fov respects walls and lantern extends dark sight', () => {
  const { game, region } = stage();
  region.grid[11][24] = '#'; region.grid[11][25] = '#';
  const vis = visibleTiles(game);
  assert.ok(vis.has('22,11'));
  assert.ok(!vis.has('27,11'), 'wall blocks sight');
  game.player.region = 3; // Pine Hollow, dark
  game.regions[3].enemies = [];
  const darkCount = visibleTiles(game).size;
  game.player.gear.push('lantern');
  assert.ok(visibleTiles(game).size > darkCount);
});
check('campfire rests once and shifts the pass', () => {
  const { game, region } = stage();
  game.player.hp = 8;
  region.items.push({ kind: 'campfire', glyph: '&', x: 23, y: 11 });
  tryMove(game, 1, 0);
  assert.ok(game.player.hp >= 17);
  assert.equal(region.campfireUsed, true);
  assert.ok(game.stats.shifts >= 1);
});
check('walkable rules per gear', () => {
  assert.equal(walkable('~', []), false);
  assert.equal(walkable('~', ['rope']), true);
  assert.equal(walkable('#', ['rope']), false);
  assert.equal(walkable('%', []), true);
});

console.log(`${passed} checks passed${process.exitCode ? ' (with failures above)' : ''}`);
