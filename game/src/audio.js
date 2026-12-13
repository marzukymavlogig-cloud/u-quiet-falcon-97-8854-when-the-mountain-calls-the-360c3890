// Synthesised sound: no audio files, just WebAudio oscillators shaped into
// footsteps in snow, a bell that really rings, wind over the ridge, and the
// small hard noises of a tactical fight. Mute with [m].

let ctx = null;
let master = null;
let muted = false;
let windNodes = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  startWind();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function startWind() {
  // Filtered noise, slowly breathing — the pass is never silent.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 420; filter.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 180;
  lfo.connect(lfoGain); lfoGain.connect(filter.frequency);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(); lfo.start();
  windNodes = { gain };
}

export function setStorm(on) {
  if (windNodes) windNodes.gain.gain.value = on ? 0.09 : 0.035;
}

function tone(freq, dur, { type = 'sine', gain = 0.16, slideTo = null, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, { freq = 900, gain = 0.12, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master);
  src.start(t);
}

export function playCue(type) {
  if (!ctx || muted) return;
  switch (type) {
    case 'hit': noiseBurst(0.09, { freq: 700, gain: 0.18 }); tone(140, 0.1, { type: 'triangle', gain: 0.14, slideTo: 80 }); break;
    case 'kill': tone(320, 0.22, { type: 'triangle', gain: 0.16, slideTo: 90 }); noiseBurst(0.16, { freq: 500 }); break;
    case 'hurt': tone(110, 0.2, { type: 'sawtooth', gain: 0.12, slideTo: 70 }); break;
    case 'bump': tone(90, 0.07, { type: 'square', gain: 0.05 }); break;
    case 'shove': noiseBurst(0.14, { freq: 400, gain: 0.16 }); break;
    case 'crash': noiseBurst(0.3, { freq: 300, gain: 0.22 }); tone(70, 0.3, { gain: 0.18, slideTo: 45 }); break;
    case 'slam': noiseBurst(0.4, { freq: 180, gain: 0.26 }); tone(55, 0.45, { gain: 0.24, slideTo: 35 }); break;
    case 'stone': tone(900, 0.08, { type: 'triangle', gain: 0.08, slideTo: 500 }); break;
    case 'arrow': noiseBurst(0.12, { freq: 2400, gain: 0.1 }); break;
    case 'aim': case 'windup': tone(660, 0.12, { type: 'square', gain: 0.045 }); break;
    case 'fire': noiseBurst(0.35, { freq: 600, gain: 0.14 }); tone(220, 0.3, { type: 'sawtooth', gain: 0.05, slideTo: 440 }); break;
    case 'bell':
      // inharmonic partials, like a real cast bell
      for (const [f, g] of [[523, 0.2], [784, 0.1], [1046, 0.07], [1318, 0.04]]) {
        tone(f, 1.4, { gain: g });
      }
      break;
    case 'gear': tone(523, 0.14, { type: 'triangle', gain: 0.14 }); tone(784, 0.2, { type: 'triangle', gain: 0.14, delay: 0.09 }); break;
    case 'clue': tone(392, 0.25, { type: 'triangle', gain: 0.13 }); tone(587, 0.35, { type: 'triangle', gain: 0.12, delay: 0.14 }); break;
    case 'potion': tone(440, 0.18, { gain: 0.1, slideTo: 660 }); break;
    case 'rest': tone(262, 0.4, { type: 'triangle', gain: 0.1 }); tone(392, 0.5, { type: 'triangle', gain: 0.09, delay: 0.16 }); break;
    case 'rope': noiseBurst(0.18, { freq: 1200, gain: 0.08 }); break;
    case 'dash': noiseBurst(0.16, { freq: 1600, gain: 0.09 }); break;
    case 'travel': tone(330, 0.2, { type: 'triangle', gain: 0.1, slideTo: 440 }); break;
    case 'shift': tone(98, 0.7, { type: 'sawtooth', gain: 0.07, slideTo: 65 }); noiseBurst(0.5, { freq: 250, gain: 0.12 }); break;
    case 'objective': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.14, delay: i * 0.12 })); break;
    case 'win': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.15, delay: i * 0.15 })); break;
    case 'death': tone(220, 1.2, { type: 'triangle', gain: 0.16, slideTo: 55 }); break;
    default: break;
  }
}
