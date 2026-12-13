// Canvas renderer: the whole game is ASCII glyphs on a dark slate field,
// coloured so the map reads at a glance — red marked tiles are next turn's
// pain, gold is gear and quest, cyan is ice and water, the @ is you.
// Layout is a fixed 1280x480 desktop stage: map left, decision panel right.

import { MAP_W, MAP_H, GEAR } from './world.js';
import {
  currentRegion, visibleTiles, enemyVisible, sightRadius,
  questStatusLine, runRating,
} from './engine.js';

export const STAGE_W = 1280;
export const STAGE_H = 480;
const MAP_X = 14, MAP_Y = 42, CELL_W = 16, CELL_H = 18;
const PANEL_X = 762, PANEL_W = 504;

const TILE_STYLE = {
  '#': ['#7d90ac', '#232f45'], 'o': ['#b8c6da', '#232f45'], 'T': ['#4cc47a', '#17301f'],
  '.': ['#5a6e92', '#1a2438'], ',': ['#8b9bb5', '#1c2740'], '^': ['#d6e4f6', '#2a3c5e'],
  '~': ['#6e8cff', '#0a1030'], '=': ['#d8a84e', '#2a2113'], '*': ['#8fe3ff', '#16303e'],
  '%': ['#b0567a', '#2a1620'], 'w': ['#4db8e8', '#122c3e'], '+': ['#ffd75e', '#2e2a12'],
  '>': ['#7dff9a', '#12301c'],
};
const ENEMY_COLORS = {
  wolf: '#ff9a5c', ram: '#ffb84d', archer: '#ff6b6b', snake: '#a8e063',
  wraith: '#c792ff', yeti: '#e8f4ff', cutpurse: '#ffe066', beast: '#ff3860',
};

function text(ctx, s, x, y, { size = 14, color = '#dbe6f4', bold = false, align = 'left', font = '"DejaVu Sans Mono", monospace' } = {}) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

function wrap(ctx, s, maxWidth, size = 13) {
  ctx.font = `${size}px "DejaVu Sans Mono", monospace`;
  const words = String(s).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    if (ctx.measureText(line ? `${line} ${w}` : w).width > maxWidth && line) {
      lines.push(line); line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

function bar(ctx, x, y, w, frac, color, label) {
  ctx.fillStyle = '#0d1420';
  ctx.fillRect(x, y - 7, w, 14);
  ctx.fillStyle = color;
  ctx.fillRect(x, y - 7, Math.max(0, Math.min(1, frac)) * w, 14);
  ctx.strokeStyle = '#33415c';
  ctx.strokeRect(x + 0.5, y - 6.5, w - 1, 13);
  text(ctx, label, x + w / 2, y, { size: 11, bold: true, color: '#ffffff', align: 'center' });
}

export function drawGame(ctx, game, ui) {
  const region = currentRegion(game);
  const p = game.player;
  const shake = ui.shake > 0 ? (Math.random() - 0.5) * ui.shake : 0;
  ctx.save();
  ctx.translate(shake, shake * 0.6);
  ctx.fillStyle = '#0b111d';
  ctx.fillRect(-8, -8, STAGE_W + 16, STAGE_H + 16);

  // header
  ctx.fillStyle = '#101a2a';
  ctx.fillRect(0, 0, STAGE_W, 34);
  text(ctx, 'WHEN THE MOUNTAIN CALLS', 14, 17, { size: 16, bold: true, color: '#ffd75e' });
  text(ctx, `${region.name}${region.dark ? ' (dark)' : ''}${region.weather === 'snowstorm' ? ' — snowstorm' : ''}${game.storm ? ' — THE STORM' : ''}`,
    330, 17, { size: 14, bold: true, color: '#9fd8ff' });
  text(ctx, `seed ${game.seed}   turn ${game.turn}   sight ${sightRadius(game)}`,
    STAGE_W - 14, 17, { size: 12, color: '#7d8ea8', align: 'right' });

  drawMap(ctx, game, ui);
  drawPanel(ctx, game, ui);

  // footer controls
  ctx.fillStyle = '#101a2a';
  ctx.fillRect(0, STAGE_H - 24, STAGE_W, 24);
  text(ctx, ui.mode === 'throw' ? 'THROW STONE: choose a direction (Esc cancels)'
    : ui.mode === 'shove' ? 'SHOVE: choose a direction (Esc cancels)'
    : ui.mode === 'dash' ? 'DASH: choose a direction (Esc cancels)'
    : ui.mode === 'examine' ? 'EXAMINE: move the cursor, read the panel, Esc closes'
    : 'Arrows/WASD move+attack · Shift+dir shove · t stone · f firebrand · b bell · q tonic · . brace · x examine · ? help · m mute',
    14, STAGE_H - 12, { size: 12.5, color: ui.mode === 'play' ? '#8fa3bf' : '#ffd75e' });
  ctx.restore();
}

function drawMap(ctx, game, ui) {
  const region = currentRegion(game);
  const p = game.player;
  const visible = visibleTiles(game);
  // threatened tiles from telegraphed intents
  const threat = new Map();
  for (const e of region.enemies) {
    if (!e.intent || !enemyVisible(game, e, visible)) continue;
    for (const t of e.intent.tiles) threat.set(`${t.x},${t.y}`, e.intent.type);
  }
  ctx.fillStyle = '#0d1522';
  ctx.fillRect(MAP_X - 4, MAP_Y - 4, MAP_W * CELL_W + 8, MAP_H * CELL_H + 8);
  ctx.strokeStyle = '#2a3a56';
  ctx.strokeRect(MAP_X - 3.5, MAP_Y - 3.5, MAP_W * CELL_W + 7, MAP_H * CELL_H + 7);

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const key = `${x},${y}`;
      const seen = visible.has(key);
      const remembered = region.explored.has(key);
      if (!seen && !remembered) continue;
      const tile = region.grid[y][x];
      const [fg, bg] = TILE_STYLE[tile] ?? ['#8fa3bf', '#141b28'];
      const px = MAP_X + x * CELL_W, py = MAP_Y + y * CELL_H;
      ctx.globalAlpha = seen ? 1 : 0.62;
      ctx.fillStyle = bg;
      ctx.fillRect(px, py, CELL_W, CELL_H);
      if (seen && threat.has(key)) {
        ctx.fillStyle = threat.get(key) === 'shoot' ? 'rgba(255,170,60,0.30)' : 'rgba(255,56,80,0.38)';
        ctx.fillRect(px, py, CELL_W, CELL_H);
      }
      const glyph = tile === '.' ? '·' : tile;
      text(ctx, glyph, px + CELL_W / 2, py + CELL_H / 2 + 0.5,
        { size: 15, bold: tile !== '.' && tile !== ',', color: fg, align: 'center' });
      ctx.globalAlpha = 1;
    }
  }

  // items
  for (const item of region.items) {
    const key = `${item.x},${item.y}`;
    if (!visible.has(key) && !region.explored.has(key)) continue;
    const px = MAP_X + item.x * CELL_W, py = MAP_Y + item.y * CELL_H;
    const gold = ['gear', 'relic', 'curse-stone'].includes(item.kind);
    const pulse = 0.75 + 0.25 * Math.sin(ui.time / 280);
    ctx.globalAlpha = visible.has(key) ? pulse : 0.4;
    ctx.fillStyle = gold ? 'rgba(255,215,94,0.22)' : 'rgba(125,255,154,0.16)';
    ctx.fillRect(px, py, CELL_W, CELL_H);
    text(ctx, item.glyph, px + CELL_W / 2, py + CELL_H / 2 + 0.5,
      { size: 16, bold: true, color: gold ? '#ffd75e' : item.kind === 'clue' ? '#9fd8ff' : '#7dff9a', align: 'center' });
    ctx.globalAlpha = 1;
  }

  // enemies, with intent marks: ! windup, z stunned, ~ fleeing
  for (const e of region.enemies) {
    if (!enemyVisible(game, e, visible)) continue;
    const px = MAP_X + e.x * CELL_W, py = MAP_Y + e.y * CELL_H;
    if (e.intent && ['charge', 'slam', 'shoot', 'attack'].includes(e.intent.type)) {
      ctx.strokeStyle = '#ff3860';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 0.8, py + 0.8, CELL_W - 1.6, CELL_H - 1.6);
      ctx.lineWidth = 1;
    }
    text(ctx, e.glyph, px + CELL_W / 2, py + CELL_H / 2 + 0.5,
      { size: 16, bold: true, color: ENEMY_COLORS[e.kind] ?? '#ff6b6b', align: 'center' });
    const mark = e.stun > 0 ? 'z' : e.scared > 0 ? '~'
      : e.windup || e.aim ? '!' : null;
    if (mark) {
      text(ctx, mark, px + CELL_W - 2, py + 4,
        { size: 12, bold: true, color: mark === '!' ? '#ff3860' : '#9fd8ff', align: 'right' });
    }
    // slim hp tick under wounded enemies
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#3a1520';
      ctx.fillRect(px + 1, py + CELL_H - 3, CELL_W - 2, 2.4);
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(px + 1, py + CELL_H - 3, (CELL_W - 2) * Math.max(0, e.hp / e.maxHp), 2.4);
    }
  }

  // the adventurer
  const px = MAP_X + p.x * CELL_W, py = MAP_Y + p.y * CELL_H;
  const glow = ctx.createRadialGradient(px + 8, py + 9, 2, px + 8, py + 9, 26);
  glow.addColorStop(0, 'rgba(255,215,94,0.35)');
  glow.addColorStop(1, 'rgba(255,215,94,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - 20, py - 20, 56, 58);
  text(ctx, '@', px + CELL_W / 2, py + CELL_H / 2 + 0.5,
    { size: 17, bold: true, color: '#ffe98a', align: 'center' });
  if (p.poison > 0) text(ctx, '☠', px + CELL_W - 1, py + 4, { size: 10, color: '#a8e063', align: 'right' });

  // examine cursor
  if (ui.mode === 'examine') {
    const cx = MAP_X + ui.cursor.x * CELL_W, cy = MAP_Y + ui.cursor.y * CELL_H;
    ctx.strokeStyle = '#9fd8ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 1, cy - 1, CELL_W + 2, CELL_H + 2);
    ctx.lineWidth = 1;
  }

  // snowfall
  ctx.fillStyle = 'rgba(220,235,255,0.5)';
  const flakes = region.weather === 'snowstorm' || game.storm ? 90 : 26;
  for (let i = 0; i < flakes; i++) {
    const fx = MAP_X + ((i * 173 + ui.time * (0.02 + (i % 5) * 0.008)) % (MAP_W * CELL_W));
    const fy = MAP_Y + ((i * 97 + ui.time * (0.03 + (i % 7) * 0.01)) % (MAP_H * CELL_H));
    ctx.fillRect(fx, fy, 1.8, 1.8);
  }

  // floating event flashes
  for (const f of ui.flashes) {
    const fx = MAP_X + f.x * CELL_W + CELL_W / 2;
    const fy = MAP_Y + f.y * CELL_H - f.age * 0.03;
    ctx.globalAlpha = Math.max(0, 1 - f.age / 700);
    text(ctx, f.text, fx, fy, { size: 14, bold: true, color: f.color, align: 'center' });
    ctx.globalAlpha = 1;
  }
}

function drawPanel(ctx, game, ui) {
  const p = game.player;
  const x = PANEL_X;
  let y = 52;
  ctx.fillStyle = '#0f1828';
  ctx.fillRect(x - 6, 38, PANEL_W + 12, STAGE_H - 38 - 24);
  ctx.strokeStyle = '#2a3a56';
  ctx.strokeRect(x - 5.5, 38.5, PANEL_W + 11, STAGE_H - 38 - 25);

  // quest
  text(ctx, `QUEST — ${game.quest.title.toUpperCase()}`, x, y, { size: 13, bold: true, color: '#ffd75e' });
  y += 16;
  for (const line of wrap(ctx, questStatusLine(game), PANEL_W - 8, 12.5).slice(0, 3)) {
    text(ctx, line, x, y, { size: 12.5, color: game.objectiveDone ? '#7dff9a' : '#dbe6f4' });
    y += 15;
  }
  if (!game.clueFound) {
    text(ctx, 'The clue-stone (?) tells the truth. Find it early.', x, y, { size: 12, color: '#9fd8ff' });
    y += 15;
  }
  y += 4;

  // vitals
  bar(ctx, x, y, 300, p.hp / p.maxHp, p.hp <= 6 ? '#ff3860' : '#3fae6a',
    `HP ${p.hp}/${p.maxHp}${p.poison ? `  POISON ${p.poison}` : ''}`);
  bar(ctx, x + 312, y, 184, p.stamina / p.maxStamina, '#d8a84e', `STAMINA ${p.stamina}/${p.maxStamina}`);
  y += 22;
  text(ctx, `tonics (!) ${p.potions} [q]    stones (;) ${p.stones} [t]    kills ${game.stats.kills}    regions ${game.stats.regionsSeen}/9`,
    x, y, { size: 12.5, color: '#aebfd8' });
  y += 20;

  // gear: decisions come from what you carry
  text(ctx, 'GEAR — what you carry decides the road', x, y, { size: 12, bold: true, color: '#9fd8ff' });
  y += 16;
  const gearKeys = Object.keys(GEAR);
  gearKeys.forEach((kind, i) => {
    const gx = x + (i % 2) * 252, gy = y + Math.floor(i / 2) * 17;
    const owned = p.gear.includes(kind);
    const cd = kind === 'firebrand' && p.fireCooldown ? ` (${p.fireCooldown})`
      : kind === 'bell' && p.bellCooldown ? ` (${p.bellCooldown})` : '';
    text(ctx, owned ? `${GEAR[kind].glyph} ${GEAR[kind].name}${cd}` : `${GEAR[kind].glyph} ········`,
      gx, gy, { size: 12.5, bold: owned, color: owned ? '#ffd75e' : '#54657f' });
  });
  y += 3 * 17 + 6;

  // pass minimap: nine regions, you, the summit, the gate
  text(ctx, 'THE PASS — nine regions', x, y, { size: 12, bold: true, color: '#9fd8ff' });
  const mmX = x + 330, mmY = y - 14, cell = 52, cellH = 30;
  for (let idx = 0; idx < 9; idx++) {
    const col = idx % 3, row = Math.floor(idx / 3);
    const rx = mmX + col * (cell + 3), ry = mmY + row * (cellH + 3);
    const region = game.regions[idx];
    ctx.fillStyle = idx === p.region ? '#2e4a2a' : region.visited ? '#1a2a44' : '#111a2a';
    ctx.fillRect(rx, ry, cell, cellH);
    ctx.strokeStyle = idx === p.region ? '#7dff9a' : '#33415c';
    ctx.strokeRect(rx + 0.5, ry + 0.5, cell - 1, cellH - 1);
    const SHORT = ['RIDGE','ICEFALL','* SUMMIT','PINES','CHASM','BRAMBLE','> GATE','RIVER','SCREE'];
    const label = region.visited || idx === 2 || idx === 6 ? SHORT[idx] : '?';
    text(ctx, label, rx + cell / 2, ry + 10, { size: 9.5, bold: true, align: 'center',
      color: idx === p.region ? '#c9ffd6' : region.visited ? '#aebfd8' : '#54657f' });
    if (idx === p.region) text(ctx, '@', rx + cell / 2, ry + 22, { size: 12, bold: true, color: '#ffe98a', align: 'center' });
    else if (region.shifts > 0) text(ctx, `~${region.shifts}`, rx + cell / 2, ry + 22, { size: 9.5, color: '#d8a84e', align: 'center' });
  }
  // tactical legend beside the minimap
  const legend = [
    ['red tile', 'next turn hurts there'],
    ['! over foe', 'windup: charge / aim / slam'],
    ['^ high ground', '+1 dmg, arrows miss'],
    ['T o # cover', 'breaks archer lines'],
    ['~ chasm', 'shove them in; rope crosses'],
    ['* ice  % bramble', 'slides / bites; gear answers'],
  ];
  legend.forEach(([a, b], i) => {
    text(ctx, a, x, y + 16 + i * 15, { size: 11.5, bold: true, color: '#dbe6f4' });
    text(ctx, b, x + 118, y + 16 + i * 15, { size: 11.5, color: '#8fa3bf' });
  });
  y += 16 + 6 * 15 + 8;

  // examine readout or log
  if (ui.mode === 'examine' && ui.examineText) {
    text(ctx, 'EXAMINE', x, y, { size: 12, bold: true, color: '#9fd8ff' });
    y += 16;
    for (const line of wrap(ctx, ui.examineText, PANEL_W - 8, 12.5).slice(0, 4)) {
      text(ctx, line, x, y, { size: 12.5, color: '#dbe6f4' });
      y += 15;
    }
    return;
  }
  text(ctx, 'LOG', x, y, { size: 12, bold: true, color: '#9fd8ff' });
  y += 15;
  const colors = { info: '#aebfd8', warn: '#ffb84d', hurt: '#ff6b6b', good: '#7dff9a',
    clue: '#9fd8ff', quest: '#ffd75e', region: '#c9ffd6', shift: '#d8a84e',
    hint: '#7d8ea8', death: '#ff3860' };
  const lines = [];
  for (const entry of game.log.slice(-8)) {
    for (const line of wrap(ctx, entry.text, PANEL_W - 8, 12)) {
      lines.push({ line, kind: entry.kind });
    }
  }
  for (const { line, kind } of lines.slice(-7)) {
    if (y > STAGE_H - 36) break;
    text(ctx, line, x, y, { size: 12, color: colors[kind] ?? '#aebfd8' });
    y += 14.5;
  }
}

const MOUNTAIN_ART = [
  '                    /\\',
  '                   /  \\        *',
  '                  / /\\ \\',
  '                 / /  \\ \\   /\\',
  '            /\\  / /    \\ \\ /  \\',
  '           /  \\/ /  /\\  \\/ /\\  \\',
  '          / /\\  \\  /  \\    /  \\  \\',
  '         / /  \\  \\/ /\\ \\  / /\\ \\  \\',
  '        /_/____\\____/_/  \\/_/__\\_\\__\\',
  '       T  T   @  .  .   T   T    T',
];

export function drawTitle(ctx, ui, questPreview) {
  ctx.fillStyle = '#0b111d';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  // stars
  ctx.fillStyle = 'rgba(220,235,255,0.7)';
  for (let i = 0; i < 70; i++) {
    const sx = (i * 331) % STAGE_W, sy = (i * 149) % 210;
    ctx.fillRect(sx, sy, i % 7 === 0 ? 2.4 : 1.4, 1.4);
  }
  MOUNTAIN_ART.forEach((line, i) => {
    text(ctx, line, 36, 58 + i * 21, { size: 17, bold: true, color: i === 9 ? '#3fae6a' : '#9fc4e8' });
  });
  text(ctx, 'WHEN THE', 586, 66, { size: 40, bold: true, color: '#dbe6f4' });
  text(ctx, 'MOUNTAIN CALLS', 586, 112, { size: 42, bold: true, color: '#ffd75e' });
  text(ctx, 'an ASCII roguelike: nine regions, one quest, your gear', 586, 144, { size: 14, color: '#9fd8ff' });
  const lines = [
    'One adventurer (@) crosses a seeded mountain pass,',
    'one keyboard turn at a time.',
    'Each seed sets one quest: recover a relic, break a',
    'curse, or drive out a beast.',
    'A true clue points the way. The gear you find gets you past the danger.',
    'The pass changes when you turn back through it. Death ends the run.',
  ];
  lines.forEach((line, i) => text(ctx, line, 586, 172 + i * 19, { size: 13.5, color: '#aebfd8' }));
  if (questPreview) {
    text(ctx, `This seed's quest: ${questPreview}`, 586, 292, { size: 15, bold: true, color: '#7dff9a' });
  }
  // seed box + start
  ctx.fillStyle = '#101a2a';
  ctx.fillRect(586, 310, 620, 44);
  ctx.strokeStyle = ui.editingSeed ? '#ffd75e' : '#33415c';
  ctx.strokeRect(586.5, 310.5, 619, 43);
  text(ctx, `SEED  ${ui.seedText}${ui.editingSeed ? '_' : ''}`, 602, 332, { size: 17, bold: true, color: '#ffe98a' });
  text(ctx, 'ENTER begin      TAB type your own seed      R random seed', 586, 376,
    { size: 14, bold: true, color: '#dbe6f4' });
  text(ctx, 'Every enemy shows its next move: sidestep the ram,', 586, 404, { size: 13, color: '#8fa3bf' });
  text(ctx, 'break the archer\'s line, shove the yeti to the chasm.', 586, 422, { size: 13, color: '#8fa3bf' });
  text(ctx, 'Arrows/WASD move · Shift+dir shove · t stone · f firebrand · b bell · q tonic · . brace · x examine · ? help',
    92, 452, { size: 13, color: '#7d8ea8' });
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(5,8,14,0.88)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.fillStyle = '#101a2a';
  ctx.fillRect(190, 36, 900, 408);
  ctx.strokeStyle = '#ffd75e';
  ctx.strokeRect(190.5, 36.5, 899, 407);
  text(ctx, 'HOW TO CROSS THE PASS', 640, 66, { size: 22, bold: true, color: '#ffd75e', align: 'center' });
  const cols = [
    ['MOVE & FIGHT', [
      'Arrows / WASD / vi-keys: move, bump to attack',
      'Shift + direction: shove (2 stamina) — into',
      '   chasms, bramble, ice, or rock to stun',
      'Space then direction: dash two paces',
      '.  brace: +3 stamina, next hit halved',
      't then direction: throw a stone (sting/lure)',
      'f firebrand · b bell · q tonic · x examine',
    ]],
    ['READ THE MOUNTAIN', [
      'Red tiles = where pain lands next turn',
      '! over a foe = charge, aim, or slam winding up',
      '^ high ground: +1 damage, arrows miss more',
      'T pine, o boulder, # rock: cover from arrows',
      '~ chasm: rope crosses, shoves kill',
      '* ice slides · % bramble bites · w ford slows',
      'Gear answers terrain. The long way always exists.',
    ]],
  ];
  cols.forEach(([title, rows], c) => {
    const x = 230 + c * 450;
    text(ctx, title, x, 104, { size: 15, bold: true, color: '#9fd8ff' });
    rows.forEach((row, i) => text(ctx, row, x, 130 + i * 21, { size: 13.5, color: '#dbe6f4' }));
  });
  const foeLines = [
    'w wolf: pack-flanks (+1), lopes fast, fears fire      r ram: charges the marked line — sidestep it into rock',
    'a archer: dotted aim, cover breaks it                 s snake: venom, hides in bramble without a lantern',
    'W wraith: through walls, bell freezes it              Y yeti: marked 3x3 slam — bait it, then strike',
    'g cutpurse: steals a tonic and bolts                  V the Hollow Beast: charge, wolves, fire and bell',
  ];
  foeLines.forEach((line, i) => text(ctx, line, 230, 300 + i * 21, { size: 13, color: '#aebfd8' }));
  text(ctx, 'Finish the quest on the summit, then return to the trailhead gate (>) through a changed pass. Death is permanent.',
    640, 402, { size: 13.5, bold: true, color: '#7dff9a', align: 'center' });
  text(ctx, 'press ? or Esc to return', 640, 428, { size: 12.5, color: '#7d8ea8', align: 'center' });
}

export function drawEnd(ctx, game, ui) {
  drawGame(ctx, game, ui);
  const won = game.phase === 'won';
  const { score, grade } = runRating(game);
  ctx.fillStyle = 'rgba(5,8,14,0.82)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.fillStyle = '#101a2a';
  ctx.fillRect(340, 52, 600, 376);
  ctx.strokeStyle = won ? '#7dff9a' : '#ff3860';
  ctx.lineWidth = 2;
  ctx.strokeRect(341, 53, 598, 374);
  ctx.lineWidth = 1;
  text(ctx, won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU', 640, 92,
    { size: 27, bold: true, color: won ? '#7dff9a' : '#ff3860', align: 'center' });
  text(ctx, won ? `${game.quest.title} — done, and home alive.`
    : `${game.quest.title} — unfinished. Death ends the run.`,
    640, 124, { size: 14.5, color: '#dbe6f4', align: 'center' });
  text(ctx, grade, 640, 186, { size: 64, bold: true, color: '#ffd75e', align: 'center' });
  text(ctx, `rating ${grade} · score ${score}`, 640, 228, { size: 13, color: '#8fa3bf', align: 'center' });
  const s = game.stats, p = game.player;
  const rows = [
    `seed ${game.seed}      turns ${game.turn}      health left ${p.hp}/${p.maxHp}`,
    `regions seen ${s.regionsSeen}/9      gear found ${s.gearFound}/6      kills ${s.kills}`,
    `shoves ${s.shoves}      stones thrown ${s.stonesThrown}      pass shifts weathered ${s.shifts}`,
    `damage taken ${s.damageTaken}      clue ${game.clueFound ? 'read' : 'never found'}      objective ${game.objectiveDone ? 'done' : 'not done'}`,
  ];
  rows.forEach((row, i) => text(ctx, row, 640, 262 + i * 22, { size: 13.5, color: '#aebfd8', align: 'center' }));
  text(ctx, 'ENTER  new crossing (new seed)      R  retry this seed as a fresh run', 640, 368,
    { size: 14, bold: true, color: '#dbe6f4', align: 'center' });
  text(ctx, 'Share the seed: the same seed rebuilds the identical mountain and quest.', 640, 396,
    { size: 12.5, color: '#7d8ea8', align: 'center' });
}
