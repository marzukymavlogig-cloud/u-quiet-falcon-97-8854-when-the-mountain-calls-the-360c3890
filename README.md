# When the Mountain Calls — The ASCII Roguelike

[![make.fun](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/marzukymavlogig-cloud/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/marzukymavlogig-cloud/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

One adventurer, shown as `@`, crosses a seeded mountain pass of **nine
connected ASCII regions**, one keyboard turn at a time. Each seed sets a
single quest — **recover the Sun Relic, break the Hollow Curse, or drive
out the Hollow Beast** — a true clue-stone points the way, the gear you
find gets you past the danger, and **the pass changes when you turn back
through it**. Death ends the run. Built for the make.fun bounty
**[When the Mountain Calls: The ASCII Roguelike](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)**.

![Mid-pass at the chasm: rope bridge rigged, ram charging along the marked line, archer aiming, wolves closing](screenshots/1-cover.jpg)

Everything runs offline in a desktop browser from this repo's own files:
vanilla JavaScript and canvas, no libraries, no network requests, no art
assets — every glyph is drawn in code and every sound (wind, bell, arrows,
the yeti's slam) is synthesised with WebAudio.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. Node 22+ for
`serve.ts` / `main.ts`; the game itself is plain static files. Type your
own seed on the title screen (Tab), or share one: the same seed rebuilds
the identical mountain, quest, clue and gear.

| Input | Action |
| --- | --- |
| Arrows / WASD / vi-keys | Move, bump to attack |
| Shift + direction | Shove — into chasms, bramble, ice, or rock to stun |
| Space, then direction | Dash two paces |
| `t`, then direction | Throw a stone: sting, or lure beasts to the noise |
| `f` | Wave the firebrand (wolves and snakes flee) |
| `b` | Ring the iron bell (wraiths freeze) |
| `q` | Drink a tonic (+8 health, clears poison) |
| `.` | Brace: +3 stamina, next hit halved |
| `x` | Examine cursor — reads foes, intents and terrain |
| `?` | Help · `m` mute |

## The crossing

- **Nine regions, one pass** — Trailhead Pines, River Ford, Scree Slopes,
  Pine Hollow (dark under the canopy), The Chasm, Bramble Hollow, Windward
  Ridge, The Icefall and the Summit Shrine, exits lined up across borders
  so the grid reads as one place. The minimap tracks where you have been —
  and how often each region has shifted behind you.
- **One quest per seed** — relic, curse or beast, always on the summit,
  always followed by the harder half: getting home through a changed,
  storm-hunted pass to the trailhead gate.
- **A clue that tells the truth** — the clue-stone names the quest, the
  way, and the gear that answers it. No lying stones.
- **Gear decides the road** — rope `/` rigs chasm bridges, lantern `L`
  opens the dark and blunts wraiths, crampons `C` master the ice,
  firebrand `F` scatters packs, machete `M` parts bramble, bell `B`
  freezes the hollow. Gear is placed before the danger it answers, and
  the long way round always exists: a missed item is a harder road, never
  a dead run.
- **The pass changes behind you** — re-entering a region brings rockfalls,
  new ice, creeping bramble, snowstorms and fresh tracks. It can change,
  but it can never seal itself shut. Resting at a campfire shifts it too.

## Ordinary encounters, tactical choices

Every enemy **telegraphs its next move** — red tiles are where pain lands
next turn, `!` marks a windup — so a fight is a decision, not a dice roll:

- **w wolf** — pack-flanks for +1 and lopes fast; fire scatters the pack,
  a thrown stone pulls it off you, the ford slows it.
- **r crag ram** — paws the ground along a marked charge line; sidestep and
  it crashes into rock, stunned. Or shove it somewhere worse.
- **a shrine archer** — draws a dotted aim; pine, boulder and rock break
  the line, high ground makes arrows miss, snowstorms throw shots wide.
- **s snow snake** — venom, and it hides in bramble unless you carry light.
- **W hollow wraith** — drifts through walls; the bell freezes it, the
  lantern blunts it, fire burns it.
- **Y old yeti** — raises both fists over a marked 3×3; bait the slam,
  step out, strike while it recovers. The chasm is also an answer.
- **g cutpurse** — steals a tonic and bolts; chase it, stone it, or let
  it go and keep your health for the summit.
- **V the Hollow Beast** — charges, calls wolves at half health, and
  answers to fire and bell together better than to steel alone.

Terrain fights on both sides: high ground `^` strengthens whoever holds
it, ice `*` slides the unshod (beasts included), bramble `%` bites,
chasms `~` swallow the shoved, and cover `T o #` is a wall against arrows
only. Stamina is the shared budget for shoving and dashing, so position,
gear and timing — not damage numbers — decide ordinary encounters.

## Structure

- `game/index.html` + `game/src/` — the game: `random.js` (seeded RNG),
  `world.js` (nine-region pass generation, quest/clue/gear placement),
  `engine.js` (pure turn rules and telegraphed enemy AI, no DOM),
  `render.js` (ASCII canvas + decision panel), `audio.js` (WebAudio
  synth), `shots.js` (screenshot staging), `main.js` (keyboard shell).
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library in
  `vendor/makefun-game.ts`.
- `tests/sim.test.mjs` — 39 engine checks: seed determinism, connectivity
  across 40 seeds, gear-before-danger placement, every enemy's telegraph
  and counter, the shifting pass never sealing, permadeath, win path.
- `tools/playtest.mjs` — 20 Chromium checks driving the real keyboard
  handler; `tools/shots.mjs` — the four screenshots as real renders.

```sh
node tests/sim.test.mjs
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Original work, written for this bounty. No forks, no ports, no libraries.
MIT licensed.
