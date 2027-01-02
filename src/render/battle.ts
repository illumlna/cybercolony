/** The battle scene: when the fleet reaches its target, a short film over the whole screen shows the fight. The simulation has
 *  already decided the result and paid the loot; the scene only acts it out. The colony pauses until it closes. */
import { app } from '../game/state';
import { $ as byId } from '../game/env';
import { sfx } from '../game/sound';
import { DESIGNS, armedPic, bareImg } from '../art/buildings';
import { dronePic } from '../art/units';
import { TH } from '../art/kit';
import { SECTORS } from '../sim/defs';
import type { Mission } from '../sim/types';
import shipUrl from '../assets/buildings/spaceport-ship.webp';

type V = [x: number, y: number];
interface Craft { img: HTMLImageElement; w: number; home: V; from: V; in: number; foe: boolean; seed: number; dead: number; hit: number; smoke: boolean; gone?: number }
interface Prop { img: HTMLCanvasElement; x: number; y: number; w: number; h: number; wreck: boolean }
interface Bolt { a: V; b: V; t: number; dur: number; foe: boolean; big: boolean; end?: () => void }
interface Puff { x: number; y: number; vx: number; vy: number; t: number; max: number; r: number; g: number; c: string; add: boolean }
interface Ring { x: number; y: number; t: number; max: number; r: number }

const $ = (id: string) => byId(id) as HTMLElement;
const ship = new Image(); ship.src = shipUrl;
const station = () => bareImg({ type: 'ring', bare: 1 }) as HTMLCanvasElement | null; ship.onload = () => { station(); }; // loads the mask that takes its plate away
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/* soft round sprites, one for each colour */
const DOTS = new Map<string, HTMLCanvasElement>();
function dot(rgb: string) {
  let c = DOTS.get(rgb); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.35, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  DOTS.set(rgb, c); return c;
}
/* an enemy building is one of the painted ones in the raiders' dark red */
function raiderLook(img: HTMLImageElement | HTMLCanvasElement, iw: number, ih: number, w: number, dpr: number) {
  const c = document.createElement('canvas'), k = Math.min(1, w * dpr * 1.3 / iw); c.width = iw * k; c.height = ih * k;
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0, c.width, c.height);
  x.globalCompositeOperation = 'multiply'; x.fillStyle = '#96646c'; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0, c.width, c.height); return c;
}

class Scene {
  t = 0; shake = 0; flash = 0; ended = false; over = 0;
  ours: Craft[] = []; foes: Craft[] = []; props: Prop[] = []; bolts: Bolt[] = []; puffs: Puff[] = []; rings: Ring[] = [];
  plan: [number, () => void][] = []; nextShot = 1.1; nextFoe = 1.3; stars: [number, number, number][] = [];
  cv = $('battleCv') as HTMLCanvasElement; x = this.cv.getContext('2d')!; W = 0; H = 0; u = 1;
  bars: V = [1, 1]; aim: V = [1, 1];

  constructor(public m: Mission, public won: boolean, public msg: string, public orbit: boolean, stage: number) {
    const dpr = Math.min(app.dpr || 1, 2);
    const mine = (w: number, home: V, at: number): Craft => ({ img: ship, w, home, from: [home[0] + 300, home[1] - 230], in: at, foe: false, seed: Math.random() * 9, dead: 0, hit: 0, smoke: false });
    this.ours = [mine(86, [28, -196], .35), mine(150, [92, -92], 0), mine(86, [132, 26], .5)];
    const kinds = stage < 4 ? ['scout', 'scout', 'scout'] : stage < 12 ? ['scout', 'heavy', 'scout'] : stage < 18 ? ['lancer', 'heavy', 'lancer'] : ['heavy', 'siege', 'lancer'];
    const homes: V[] = [[-122, -92], [-58, 0], [-138, 52]], size: Record<string, number> = { scout: 84, heavy: 108, lancer: 96, siege: 128 };
    const foe = (img: HTMLImageElement, w: number, home: V, at: number): Craft => ({ img, w, home, from: [home[0] - 190, home[1] - 90], in: at, foe: true, seed: Math.random() * 9, dead: 0, hit: 0, smoke: false });
    kinds.forEach((k, i) => { const p = dronePic(k); if (p) this.foes.push(foe(p.img, size[k], homes[i], .5 + i * .25)); });
    const boss = m.boss && dronePic('boss'); if (boss) this.foes.push(foe(boss.img, 210, [-46, 118], .3));
    // the outpost, or in orbit a station
    const put = (type: string, x: number, y: number, w: number) => { const p = DESIGNS[type as keyof typeof DESIGNS][0].p; if (!p.img.naturalWidth) return;
      const gun = armedPic(type, -1.3), iw = p.img.naturalWidth, ih = p.img.naturalHeight + (gun?.top || 0), h = w * ih / iw * p.sy; // the guns point at the fleet
      this.props.push({ img: raiderLook(gun?.c || (type === 'ring' && station()) || p.img, iw, ih, w, dpr), x: x - w / 2, y: y - h, w, h, wreck: false }); };
    if (orbit) put('ring', -40, 250, 250);
    else { put('hacker', -48, 186, 104); put('turret', -112, 218, 104); put('storage', 16, 218, 104); put('missile', -48, 250, 104); }
    for (let i = 0; i < 90; i++) this.stars.push([Math.random(), Math.random(), rnd(.4, 1.5)]);
    this.script();
    $('battleN').textContent = m.name; $('battleEnd').hidden = true; $('battleS').hidden = false; $('battle').hidden = false; $('battleS').focus({ preventScroll: true });
  }

  /* what happens when */
  script() {
    const { foes, ours, plan } = this, at = (t: number, f: () => void) => plan.push([t, f]), n = foes.length, boss = !!this.m.boss;
    if (this.won) {
      foes.forEach((f, i) => { const big = boss && i === n - 1; at(big ? 5 : 2 + i * .85, () => { this.kill(f, big ? 2.6 : 1); this.aim[1] = big ? 0 : 1 - (i + 1) * (boss ? .2 : .22); }); });
      at(2.9, () => { this.hurt(ours[2]); this.aim[0] = .8; });
      // the last salvo goes into the outpost
      this.props.forEach((p, i) => at(4.15 + i * .2, () => { const o = ours[i % 3], s = this.at(o); this.bolts.push({ a: [s[0] - o.w * .3, s[1] + o.w * .2], b: [p.x + p.w / 2, p.y + p.h * .6], t: 0, dur: .62, foe: false, big: true, end: () => { p.wreck = true; this.boom(p.x + p.w / 2, p.y + p.h * .55, this.orbit ? 2.6 : 1.5); if (i === this.props.length - 1 && !boss) this.aim[1] = 0; } }); }));
      at(6.1, () => this.end());
    } else {
      at(2.3, () => { if (foes[0]) this.kill(foes[0], 1); this.aim[1] = .78; });
      at(2.7, () => { this.hurt(ours[2], true); this.aim[0] = .7; });
      at(3.4, () => { this.hurt(ours[0], true); this.aim[0] = .45; });
      at(4.1, () => { this.hurt(ours[1], true); this.boom(...this.at(ours[1]), .9); this.aim[0] = .15; });
      at(4.4, () => ours.forEach((o, i) => { o.gone = this.t + i * .15; }));
      at(5.9, () => this.end());
    }
  }

  at(c: Craft): V {
    const k = ease((this.t - c.in) / 1.25), b = Math.sin(this.t * 1.7 + c.seed), d = Math.cos(this.t * 1.1 + c.seed * 2);
    let x = c.from[0] + (c.home[0] - c.from[0]) * k + d * 7, y = c.from[1] + (c.home[1] - c.from[1]) * k + b * 6;
    if (c.gone != null && this.t > c.gone) { const g = (this.t - c.gone) ** 2; x += 190 * g; y += 20 * g; } // beaten: away to the right
    if (!c.foe && this.won && this.t > 6) { const g = (this.t - 6) ** 2; x -= 46 * g; y += 30 * g; } // over the burning outpost
    return [x, y];
  }
  puff(x: number, y: number, v: number, t: number, r: number, g: number, c: string, add: boolean) {
    const a = Math.random() * 6.283, s = Math.random() * v; if (this.puffs.length < 260) this.puffs.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * .8, t: 0, max: t * rnd(.7, 1.3), r, g, c, add });
  }
  boom(x: number, y: number, k: number) {
    sfx('boom'); this.shake = Math.max(this.shake, 5 * k); this.flash = Math.max(this.flash, .16 * k); this.rings.push({ x, y, t: 0, max: .55 + k * .12, r: 62 * k });
    for (let i = 0; i < 7 * k; i++) this.puff(x, y, 34 * k, 1.5, 11 * k, 20 * k, '58,48,54', false);
    for (let i = 0; i < 6 * k + 3; i++) this.puff(x + rnd(-9, 9) * k, y + rnd(-7, 7) * k, 95 * k, .7, 13 * k, 12 * k, i % 3 ? '235,92,30' : '255,176,70', true);
    this.puff(x, y, 0, .22, 20 * k, 20 * k, '255,240,210', true);
    for (let i = 0; i < 12 * k; i++) this.puff(x, y, 250 * Math.sqrt(k), .6, 3.4, -2, '255,225,160', true);
  }
  kill(c: Craft, k: number) { c.dead = this.t; this.boom(...this.at(c), k); }
  hurt(c: Craft, smoke = false) { c.hit = this.t; c.smoke ||= smoke; const [x, y] = this.at(c); sfx('boom'); this.shake = Math.max(this.shake, 3); for (let i = 0; i < 10; i++) this.puff(x, y, 130, .45, 5, 0, '140,235,255', true); }

  shoot(from: Craft, to: Craft | undefined, foe: boolean) {
    const [x, y] = this.at(from); let b: V, hit = to;
    if (to) { b = this.at(to); b = [b[0] + rnd(-.16, .16) * to.w, b[1] + rnd(-.12, .12) * to.w]; } else { const p = this.props[Math.floor(Math.random() * this.props.length)]; if (!p) return; b = [p.x + p.w * rnd(.3, .7), p.y + p.h * rnd(.4, .8)]; }
    if (foe && Math.random() < .55) { b = [b[0] + rnd(40, 90), b[1] - rnd(20, 70)]; hit = undefined; }
    const a: V = foe ? [x + from.w * .42, y + from.w * .2] : [x - from.w * .4, y + from.w * .24];
    this.bolts.push({ a, b, t: 0, dur: Math.hypot(b[0] - a[0], b[1] - a[1]) / (foe ? 430 : 620), foe, big: false, end: () => { if (hit) hit.hit = this.t; if (!foe || hit) for (let i = 0; i < 4; i++) this.puff(b[0], b[1], 90, .3, 4, 0, foe ? '140,235,255' : '255,190,110', true); } });
    sfx('shot');
  }

  step(dt: number) {
    this.t += dt; const { t } = this;
    while (this.plan.length) { const i = this.plan.findIndex(p => p[0] <= t); if (i < 0) break; this.plan.splice(i, 1)[0][1](); if (app.battle !== this) return; }
    const live = this.foes.filter(f => !f.dead), able = this.ours.filter(o => o.gone == null);
    if (t > this.nextShot && t < 5.6 && able.length && t > 1.1) { this.nextShot = t + .15; this.shoot(able[Math.floor(Math.random() * able.length)], live[0], false); }
    if (t > this.nextFoe && live.length && t < 5.4) { this.nextFoe = t + .24; this.shoot(live[Math.floor(Math.random() * live.length)], this.ours[Math.floor(Math.random() * 3)], true); }
    for (const b of this.bolts) { b.t += dt; if (b.t >= b.dur) b.end?.(); else if (b.big) { const k = b.t / b.dur; this.puff(b.a[0] + (b.b[0] - b.a[0]) * k, b.a[1] + (b.b[1] - b.a[1]) * k, 10, .5, 5, 9, '190,200,220', false); } }
    this.bolts = this.bolts.filter(b => b.t < b.dur);
    for (const p of this.puffs) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 1.6 * dt; p.vy = p.vy * (1 - 1.6 * dt) - (p.add ? 0 : 14 * dt); } this.puffs = this.puffs.filter(p => p.t < p.max);
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < r.max);
    for (const c of this.ours) if (c.smoke && Math.random() < dt * 22) { const [x, y] = this.at(c); this.puff(x + c.w * .15, y - c.w * .1, 12, 1, 6, 15, '70,62,72', false); }
    for (const p of this.props) if (p.wreck && Math.random() < dt * 11) { this.puff(p.x + p.w * rnd(.3, .7), p.y + p.h * rnd(.4, .7), 8, 1.6, 8, 18, '52,44,50', false); this.puff(p.x + p.w * rnd(.3, .7), p.y + p.h * rnd(.5, .8), 9, .6, 9, 2, '255,140,60', true); }
    this.shake *= Math.exp(-5 * dt); this.flash *= Math.exp(-7 * dt);
    for (const i of [0, 1] as const) { this.bars[i] += (this.aim[i] - this.bars[i]) * Math.min(1, dt * 7); $(i ? 'battleF' : 'battleO').style.transform = `scaleX(${this.bars[i].toFixed(3)})`; }
    this.draw();
    if (this.ended && (this.over += dt) > 9) close(); // nobody tapped: the colony goes on
  }

  draw() {
    const { cv, x, t } = this, d = Math.min(app.dpr || 1, 2), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const u = Math.min(W / 390, H / 620, 1.5), sh = calm.matches ? 0 : this.shake, ox = W / 2 + Math.sin(t * 61) * sh, oy = H / 2 + Math.cos(t * 53) * sh;
    x.setTransform(d, 0, 0, d, 0, 0); x.imageSmoothingQuality = 'high'; this.ground(x, W, H, t);
    x.setTransform(d * u, 0, 0, d * u, ox * d, (oy - 12 * u) * d);
    for (const p of this.props) { x.drawImage(p.img, p.x, p.y, p.w, p.h); if (p.wreck) { x.globalAlpha = .55; x.drawImage(dot('20,10,14'), p.x + p.w * .05, p.y + p.h * .1, p.w * .9, p.h * .9); x.globalAlpha = 1; }
      else { x.globalCompositeOperation = 'lighter'; x.globalAlpha = .45 + .3 * Math.sin(t * 4 + p.x); x.drawImage(dot('255,50,60'), p.x + p.w * .28, p.y + p.h * .2, p.w * .44, p.w * .44); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; } }
    const all = [...this.foes.filter(f => !f.dead), ...this.ours].map(c => ({ c, p: this.at(c) })).sort((a, b) => a.p[1] - b.p[1]);
    if (!this.orbit) for (const { c, p } of all) { x.globalAlpha = .4; x.drawImage(dot('10,8,16'), p[0] - c.w * .3, p[1] + 64, c.w * .9, c.w * .36); x.globalAlpha = 1; }
    for (const p of this.puffs) if (!p.add) this.blob(x, p);
    for (const { c, p } of all) this.craft(x, c, p, t);
    x.globalCompositeOperation = 'lighter';
    for (const p of this.puffs) if (p.add) this.blob(x, p);
    for (const b of this.bolts) { const k = b.t / b.dur, l = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) || 1, q = b.big ? 10 : 15, dx = (b.b[0] - b.a[0]) / l, dy = (b.b[1] - b.a[1]) / l, px = b.a[0] + dx * l * k, py = b.a[1] + dy * l * k, c = b.foe ? '255,70,60' : b.big ? '255,190,110' : '80,225,255';
      x.drawImage(dot(c), px - 13, py - 13, 26, 26); x.lineCap = 'round'; x.strokeStyle = `rgb(${c})`; x.lineWidth = b.big ? 5 : 3.4; x.beginPath(); x.moveTo(px - dx * q, py - dy * q); x.lineTo(px, py); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 1.3; x.stroke(); }
    for (const r of this.rings) { const k = r.t / r.max; x.strokeStyle = `rgba(255,225,180,${.8 * (1 - k)})`; x.lineWidth = 5 * (1 - k) + .5; x.beginPath(); x.ellipse(r.x, r.y, r.r * k ** .6, r.r * .62 * k ** .6, 0, 0, 6.283); x.stroke(); }
    x.globalCompositeOperation = 'source-over'; x.setTransform(d, 0, 0, d, 0, 0);
    if (this.flash > .01 && !calm.matches) { x.fillStyle = `rgba(255,236,210,${Math.min(.3, this.flash)})`; x.fillRect(0, 0, W, H); }
    if (t < .5) { x.fillStyle = `rgba(16,10,26,${1 - t / .5})`; x.fillRect(0, 0, W, H); }
  }
  blob(x: CanvasRenderingContext2D, p: Puff) { const k = p.t / p.max, r = Math.max(.5, p.r + p.g * k); x.globalAlpha = (1 - k) * (p.add && p.r > 8 ? .62 : p.add ? 1 : .6); x.drawImage(dot(p.c), p.x - r, p.y - r, r * 2, r * 2); x.globalAlpha = 1; }
  craft(x: CanvasRenderingContext2D, c: Craft, [px, py]: V, t: number) {
    if (!c.img.naturalWidth) return; const h = c.w * c.img.naturalHeight / c.img.naturalWidth, back = c.gone != null && t > c.gone;
    x.save(); x.translate(px, py); if (back) x.scale(-1, 1); x.rotate(Math.sin(t * 1.3 + c.seed) * .035);
    if (!c.foe) { x.globalCompositeOperation = 'lighter'; for (const [ex, ey] of [[.24, -.24], [.31, -.1]]) for (let i = 0; i < 4; i++) { const r = c.w * (.13 - i * .022) * (1 + .15 * Math.sin(t * 40 + i)), q = i * c.w * .055; x.globalAlpha = .8 - i * .17; x.drawImage(dot('90,215,255'), ex * c.w + q - r, ey * c.w - q * .62 - r, r * 2, r * 2); } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
    x.drawImage(c.img, -c.w / 2, -h / 2, c.w, h);
    const k = 1 - (t - c.hit) / .22; if (c.hit && k > 0) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = k * (c.foe ? .5 : .6); x.drawImage(dot(c.foe ? '255,150,90' : '110,225,255'), -c.w * .62, -h * .75, c.w * 1.24, h * 1.5); }
    x.restore();
  }
  /* the planet's own painted ground drifting by below, or space above its horizon */
  ground(x: CanvasRenderingContext2D, W: number, H: number, t: number) {
    const [r, g, b] = (this.orbit ? TH.sand : TH.haze) as number[], far = this.orbit, T = app.TERR;
    x.fillStyle = far ? '#0b0a1c' : `rgb(${r * .35 | 0},${g * .35 | 0},${b * .35 | 0})`; x.fillRect(0, 0, W, H);
    if (!far && T?.c) { const s = Math.max(1.5, W / 620), cw = T.c.width, ch = T.c.height, k = T.w / cw, w = W / s / k, h = H / s / k, sx = cw * .5 - w / 2 - t * 7, sy = ch * .5 - h / 2 + t * 4;
      x.drawImage(T.c, sx, sy, w, h, 0, 0, W, H); }
    if (far) { for (const [a, c, q] of this.stars) { x.globalAlpha = .4 + .5 * Math.sin(t * 2 + a * 40) ** 2; x.fillStyle = '#fff'; x.fillRect((a * W + t * 3 * q) % W, c * H, q, q); } x.globalAlpha = 1;
      const R = Math.max(W, H) * 1.3, cy = H * .8 + R, gr = x.createRadialGradient(W * .4, cy, R * .9, W * .4, cy, R * 1.05); gr.addColorStop(0, `rgb(${r * .45 | 0},${g * .45 | 0},${b * .45 | 0})`); gr.addColorStop(.62, `rgb(${r},${g},${b})`); gr.addColorStop(.67, `rgba(${r},${g},${b},.45)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); x.fillStyle = gr; x.fillRect(0, 0, W, H); }
    const v = x.createRadialGradient(W / 2, H * .46, Math.min(W, H) * .25, W / 2, H * .46, Math.max(W, H) * .72); v.addColorStop(0, 'rgba(18,10,32,.12)'); v.addColorStop(1, 'rgba(18,10,32,.82)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  end() {
    if (this.ended) return; this.ended = true; sfx(this.won ? 'level' : 'toast');
    $('battleR').textContent = this.won ? 'Victory' : 'Defeat'; $('battle').dataset.won = this.won ? '1' : '0'; $('battleT').textContent = this.msg;
    $('battleS').hidden = true; $('battleEnd').hidden = false; $('battleG').focus({ preventScroll: true });
  }
}

/** Shows the fight. False when the player is busy with something else or wants less motion: then a message has to do. */
app.showBattle = (m: Mission, won: boolean, msg: string): boolean => {
  if (app.battle || calm.matches || document.hidden || app.S.raidOn || app.placing || app.editMode || app.sheetMode || !$('dress').hidden || !$('talk').hidden || !ship.naturalWidth) return false;
  const i = SECTORS.indexOf(m.name), stage = i < 0 ? Math.min(app.S.stage || 0, 23) : i; delete $('battle').dataset.won;
  app.battle = new Scene(m, won, msg, i >= 24, stage); return true;
};
export function close() { if (!app.battle) return; app.battle = null; $('battle').hidden = true; }
/** Skip goes straight to the result; a second tap closes it */
export const skip = () => { const s = app.battle as Scene | null; if (!s) return; if (s.ended) close(); else s.end(); };
$('battleS').onclick = skip; $('battleG').onclick = close;
