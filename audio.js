/* All sound is synthesised here: a slow surf underneath, and small bells, knocks and chimes. */
let ctx = null, out = null, surf = null, on = true;
export function setSound(v) { on = v; if (out) out.gain.setTargetAtTime(v ? .8 : 0, ctx.currentTime, .1); }
export function wake() { // iPhone only lets sound start from a tap
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = on ? .8 : 0; out.connect(ctx.destination);
      const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; d[i] = l * 5; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[n - 4000 + i] * (1 - i / 4000);
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); s.buffer = b; s.loop = true; s.loopEnd = 4 - 4000 / ctx.sampleRate; f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = .10; lfo.frequency.value = .11; lg.gain.value = .055; lfo.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(out); s.start(); lfo.start(); surf = s;
    }
    if (ctx.state !== 'running') ctx.resume();
  } catch (e) { /* the game plays fine silent */ }
}
function tone(f, t, len, vol, type = 'sine', to) { const o = ctx.createOscillator(), g = ctx.createGain(), a = ctx.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); if (to) o.frequency.exponentialRampToValueAtTime(to, a + len); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + .008); g.gain.exponentialRampToValueAtTime(.0001, a + len); o.connect(g); g.connect(out); o.start(a); o.stop(a + len + .05); }
const bell = (f, t, v = .16) => { tone(f, t, 1.6, v); tone(f * 2.76, t, .7, v * .3); tone(f * 5.4, t, .3, v * .12); };
const knock = (t, f = 190) => { tone(f, t, .12, .35, 'triangle', f * .5); };
const S = {
  tap: () => tone(620, 0, .06, .06, 'triangle'), no: () => tone(170, 0, .16, .12, 'triangle', 130),
  moon: () => [392, 523.3, 659.3, 880].forEach((f, i) => tone(f, i * .09, 1.3, .055)),
  goods: () => { bell(1046.5, 0, .07); bell(1318.5, .08, .06); }, sail: () => { tone(240, 0, .7, .05, 'sine', 390); tone(120, .05, .5, .06, 'triangle', 90); },
  dice: () => [0, .13, .24, .42, .55, .72, .9].forEach((t, i) => knock(t, 300 + (i * 97) % 160)), road: () => { knock(0, 150); knock(.12, 170); knock(.24, 160); },
  house: () => { knock(0); knock(.14, 220); bell(784, .32, .13); }, city: () => { knock(0); knock(.12, 210); knock(.24, 235); [523.3, 784, 1046.5].forEach((f, i) => bell(f, .42 + i * .13, .13)); },
  trade: () => { bell(880, 0, .09); bell(1174.7, .1, .09); }, deliver: () => [587.3, 740, 880, 1174.7].forEach((f, i) => bell(f, i * .1, .11)),
  storm: () => { tone(70, 0, 1.4, .4, 'sawtooth', 32); tone(48, .15, 1.6, .4, 'triangle', 28); },
  snow: () => [1568, 1318.5, 1760, 1174.7].forEach((f, i) => tone(f, i * .12, .9, .035)),
  win: () => [523.3, 659.3, 784, 1046.5, 1318.5, 1568].forEach((f, i) => bell(f, i * .16, .14)), lose: () => [523.3, 466.2, 392, 311.1].forEach((f, i) => bell(f, i * .24, .10)),
};
export function play(n) { if (!ctx || !on || ctx.state !== 'running') return; try { S[n](); } catch (e) {} }
export function hush() { if (ctx && ctx.state === 'running') ctx.suspend(); }
