# BUILD_LOG — u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890

Bounty: "When the Mountain Calls: The ASCII Roguelike" ($8 pot, free —
entryFeeUsd null / 0.00), opened 2026-12-10T16:06:33Z, deadline
2026-12-16T13:00:00Z = Wed 16 Dec 2026 20:00 WIB (converted with
TZ=Asia/Jakarta date -d). Competition JSON saved as
~/workspace/makefun/req-u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.json.
Builder stops at handoff; bundling/submit is the coordinator's job.

## Kit + init

- Fresh kit downloaded from official make.fun source
  (/api/competitions/<slug>/kit manifest + /c/<slug>/kit tarball), unpacked
  untracked under kit/; all 24 manifest file hashes verified; bundle_sha256
  matches the competition JSON.
- `makefun init --competition <slug> --keypair
  ~/workspace/makefun/makefun-keypair.json`; anchor wallet in
  .makefun/freshness.json matches the signing keypair wallet (BM3T…oy5hR).
- Execution-risk-only system notices appeared (reading a previous entry's
  file listing; the init step); covered by the standing approval for free
  entries, continued. No prompt-injection notice appeared during this build.
- vendor/makefun-game.ts copied from the kit starter unchanged (sha256
  identical to kit copy). Kit RULES.txt / CLI help not read.

## The game: When the Mountain Calls

Vanilla JS + canvas, 1280x480, zero dependencies, no network, all ASCII
glyphs drawn in code, WebAudio synth (wind, bell partials, arrows, slam).

- Seeded pass of nine connected regions (3x3: Trailhead, River Ford, Scree,
  Pine Hollow dark, Chasm, Bramble, Ridge, Icefall, Summit), exits aligned
  across borders, FOV + explored memory, weather, minimap with shift counts.
- One quest per seed (relic / curse / beast) on the summit, true clue-stone
  early naming quest + gear, then the return journey through a storm-hunted,
  changed pass to the trailhead gate. Death is permanent; S/A/B/C/D rating.
- Six gear pieces placed before the danger they answer (rope, lantern,
  crampons, firebrand, machete, bell); gear opens shortcuts/safety, the
  long way round always exists.
- Tactical ordinary encounters: telegraphed intents (red threat tiles, !
  windups, dotted archer aim, marked yeti 3x3, ram/beast charge lines),
  shove into chasm/bramble/ice/rock, stone throw sting+lure, firebrand
  scatter, bell freeze, brace, dash, stamina budget, high ground, cover,
  ice slides, bramble, ford, pack flanking, cutpurse theft, snake venom
  and bramble hiding, wraith through walls.
- Pass changes when turning back: rockfalls open/block, new ice/bramble,
  snowstorms, fresh enemies — verified never to seal exits. Campfire rest
  heals once and shifts the pass.
- Title with seed entry + quest preview, help overlay, examine cursor,
  win/death screens with run stats.

Files: game/index.html, game/src/{random,world,engine,render,audio,shots,
main}.js, main.ts (authored in-session), serve.ts, shots.json,
tests/sim.test.mjs, tools/{shots,playtest}.mjs, README with 3 live badges,
MIT LICENSE from init.

## Tests (exact counts)

- `node tests/sim.test.mjs` — 39 checks passed: RNG determinism, daily seed,
  same-seed identical pass/quest, all 3 quests across 120 seeds, exit
  alignment, internal crossability over 40 seeds (chasm rope-gated, others
  bare-crossable), clue early/true, gear-before-danger placement, summit
  objective, wall bump free, rope bridge, ice slide/crampons, bramble/
  machete, pickups, dash, brace, potion, ram telegraph+sidestep crash and
  charge hit, archer aim+cover, shove chasm/rock, firebrand/bell counters
  and refusals, stone throw, yeti slam escape, wolf pack flank, cutpurse
  theft, snake venom, examine, high ground, east travel arrival, shifting
  pass never seals (20 seeds x 9 regions fierce), relic win path, curse
  needs bell, permadeath, FOV/lantern, campfire, walkable rules.
  (One design fix from testing: yeti slam zone leans toward the yeti so
  stepping away truly escapes.)
- `node tools/playtest.mjs` — 20 browser checks passed in Chromium: title,
  typed seed start, trailhead start, movement/turns, brace, throw mode
  open/cancel, examine, help open/close, gear keys without gear safe, long
  walk, death -> Enter new run, 4 shot presets render, zero page errors,
  zero external requests.
- `node tools/shots.mjs` — 4 screenshots, all <=256 KiB, zero errors.
- main.ts run twice into two tmp dirs: diff -r clean, dossier.json
  606,766 bytes.

## Screenshots (real renders, ?shot= presets, seed mountain-calls-1)

1280x480 JPEG: 1-cover.jpg (chasm encounter: ram charge line, archer aim,
wolves, rope bridge), 2-title.jpg (ASCII mountain, seed, quest preview),
3-summit.jpg (relic, wraith, archer, yeti slam, full gear), 4-win.jpg
(S rating, run stats). Viewed and iterated: map brightened, title overflow
fixed, minimap labels shortened, chasm glyph made readable, cover staging
enemies made visible.

## Repo

- https://github.com/marzukymavlogig-cloud/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890
  (public, MIT, About homepage = bounty URL, topic makefun)
- Game commit: 3cc392b (plus this log commit). Not bundled, not submitted —
  coordinator's job.
