// Seeded randomness for When the Mountain Calls. One seed string builds the
// whole pass: the nine regions, the quest, the clue, the gear and every
// encounter. The same seed always rebuilds the identical mountain, so a run
// can be shared, retried and argued about turn by turn.

export function hashSeed(text) {
  // FNV-1a over the seed text, finished with a xorshift avalanche so that
  // near-identical seeds ("falcon-1", "falcon-2") give unrelated mountains.
  let h = 0x811c9dc5;
  const s = String(text ?? 'mountain');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

export class Rng {
  constructor(seedText) {
    this.state = hashSeed(seedText) || 0x9e3779b9;
  }
  // mulberry32: tiny, fast, and good enough for a mountain.
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  range(lo, hi) { return lo + this.int(hi - lo + 1); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[this.int(list.length)]; }
  shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // A child stream for one region / one system, so adding a feature to one
  // region never reshuffles the rest of the pass.
  fork(label) {
    const child = new Rng('fork');
    child.state = (hashSeed(label) ^ Math.imul(this.state, 0x9e3779b1)) >>> 0 || 1;
    return child;
  }
}

export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `pass-${y}-${m}-${d}`;
}
