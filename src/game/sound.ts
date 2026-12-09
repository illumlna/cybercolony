/** Sound (#44): soft effects and a quiet ambient loop, all generated with Web Audio, so there is nothing to download.
 * iOS only lets audio start inside a tap, so the context is made on the first one. Mute is a setting of this device. */
export const MUTE_KEY = 'dustfall-mute';
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode: not remembered */ }

let ac: AudioContext | null = null, master: GainNode | null = null, amb: GainNode | null = null, world = 'mars';
const last: Record<string, number> = {};

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* not remembered */ }
  if (master && ac) master.gain.setTargetAtTime(m ? 0 : 1, ac.currentTime, .05);
}

/** call once with the world id; audio starts on the first tap */
export function initSound(w: string) {
  world = w;
  const start = () => {
    if (ac) { if (ac.state === 'suspended') void ac.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ac.destination);
    ambient();
  };
  addEventListener('pointerdown', start, true);
  // a click on any button is a soft tap
  addEventListener('click', e => { if ((e.target as Element)?.closest?.('button')) sfx('tap'); }, true);
  // the phone pauses audio in the background
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) void ac.suspend(); else void ac.resume(); });
}

function noise(sec: number) {
  const b = ac!.createBuffer(1, Math.floor(ac!.sampleRate * sec), ac!.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/* wind on worlds with air (Mars, Titan), a faint radio hum on the airless ones */
function ambient() {
  if (!ac || !master) return;
  amb = ac.createGain(); amb.gain.value = 0; amb.connect(master);
  const air = world === 'mars' || world === 'titan';
  const src = ac.createBufferSource(); src.buffer = noise(4); src.loop = true;
  const f = ac.createBiquadFilter(); f.type = air ? 'lowpass' : 'bandpass'; f.frequency.value = air ? 420 : 900; f.Q.value = air ? .7 : 6;
  const g = ac.createGain(); g.gain.value = air ? .5 : .05;
  // a slow swell: the wind gusts
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .07; lg.gain.value = air ? 260 : 120;
  lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  src.connect(f); f.connect(g); g.connect(amb); src.start();
  if (!air) { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.value = 55; og.gain.value = .05; o.connect(og); og.connect(amb); o.start(); }
  amb.gain.setTargetAtTime(.12, ac.currentTime, 2);
}

type Note = [freq: number, at: number, dur: number, type?: OscillatorType, vol?: number, to?: number];
function play(notes: Note[]) {
  const t0 = ac!.currentTime;
  for (const [fq, at, dur, type = 'sine', vol = .15, to] of notes) {
    const o = ac!.createOscillator(), g = ac!.createGain(); o.type = type; o.frequency.setValueAtTime(fq, t0 + at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + at + dur);
    g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(vol, t0 + at + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + at + dur);
    o.connect(g); g.connect(master!); o.start(t0 + at); o.stop(t0 + at + dur + .02);
  }
}
function hiss(dur: number, vol: number, freq: number) {
  const s = ac!.createBufferSource(); s.buffer = noise(dur);
  const f = ac!.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, ac!.currentTime); f.frequency.exponentialRampToValueAtTime(60, ac!.currentTime + dur);
  const g = ac!.createGain(); g.gain.setValueAtTime(vol, ac!.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac!.currentTime + dur);
  s.connect(f); f.connect(g); g.connect(master!); s.start();
}

/* the shortest time between two of the same sound, so a raid's turret fire stays a patter */
const GAP: Record<string, number> = { tap: .05, toast: .3, shot: .09, boom: .12, place: .2, ready: .3, level: .5, alarm: 3 };
const SFX: Record<string, () => void> = {
  tap: () => play([[1400, 0, .04, 'sine', .05]]),
  toast: () => play([[880, 0, .09, 'sine', .05], [1320, .06, .1, 'sine', .04]]),
  place: () => { play([[180, 0, .18, 'triangle', .2, 90]]); hiss(.15, .12, 1200); },
  ready: () => play([[660, 0, .25, 'sine', .1], [990, .1, .35, 'sine', .09]]),
  level: () => play([[523, 0, .3, 'triangle', .1], [659, .1, .3, 'triangle', .1], [784, .2, .3, 'triangle', .1], [1047, .3, .5, 'sine', .1]]),
  alarm: () => play([[520, 0, .35, 'sawtooth', .05, 760], [520, .4, .35, 'sawtooth', .05, 760], [520, .8, .35, 'sawtooth', .05, 760]]),
  shot: () => play([[1800, 0, .08, 'square', .025, 500]]),
  boom: () => hiss(.6, .35, 900),
};
export function sfx(name: keyof typeof GAP) {
  if (!ac || muted || ac.state !== 'running') return;
  const now = ac.currentTime; if (now - (last[name] ?? -9) < GAP[name]) return; last[name] = now;
  SFX[name]();
}
