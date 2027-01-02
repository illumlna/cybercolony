import { DEF, MAXL, N, N0, OFF, RES, RNAME, SECT_N, TECH } from './defs';
import { addB, caps, clamp, inArea, maxHp } from './economy';
import { newBank, tickBank } from './bank';
import { makeRivals } from './campaign';
import { newContests } from './contest';
import { tickResearch } from './research';
import { beatsPassed } from './story';
import { genTerrain } from './terrain';
import type { BuildingType, Hooks, Rand, State, Tiles } from './types';

export const KEY = 'dustfall-colony-v1';
/** offline progress is capped at 4 hours */
export const OFFLINE_MAX = 4 * 3600;

export function newGame(av: unknown, rand: Rand = Math.random): { S: State; tiles: Tiles } {
  const seed = Math.floor(rand() * 1e9);
  const S: State = {
    v: 2, seed, res: { metal: 220, water: 60, food: 60, crystal: 20, credit: 0 }, pop: 4, b: [], nid: 1, quest: 0, beat: 0, wave: 0, raidT: 300, raidOn: false,
    wins: 0, raids: 0, cool: 0, rivals: [], cleared: [], grow: 0, starve: 0, t: 0, stage: 0, tech: {}, rs: null, contests: newContests(), bank: newBank(), av, saved: Date.now(),
    rate: { metal: 0, water: 0, food: 0, crystal: 0 },
  };
  const tiles = genTerrain(seed);
  addB(S, tiles, 'hq', OFF + 7, OFF + 7, 1, true, rand); addB(S, tiles, 'solar', OFF + 10, OFF + 7, 1, true, rand); addB(S, tiles, 'habitat', OFF + 7, OFF + 10, 1, true, rand);
  makeRivals(S, rand);
  return { S, tiles };
}

/** Parses a saved game, checks it and fills in fields older saves lack. Returns null for no, unreadable or broken saves.
 *  okAv checks the avatar, which the UI layer owns; a bad one is replaced with defaultAv(). */
export function parseSave(json: string | null, defaultAv: () => unknown, okAv: (av: unknown) => boolean = () => true): { S: State; tiles: Tiles } | null {
  let d: any = null;
  try { d = JSON.parse(json || 'null'); } catch { /* corrupt save: start fresh */ }
  if (!isObj(d) || (d.v !== 1 && d.v !== 2) || !repair(d, d.v === 1 ? N0 : N, okAv, defaultAv)) return null;
  // v1 saves are from the 16x16 map, which now sits in the middle of the bigger one
  if (d.v === 1) {
    for (const b of d.b) { b.gx += OFF; b.gy += OFF; }
    d.cleared = d.cleared.map((k: number) => (Math.floor(k / N0) + OFF) * N + k % N0 + OFF);
    d.v = 2;
  }
  const S = d as State;
  growHQ(S);
  const tiles = genTerrain(S.seed);
  for (const k of S.cleared) { const x = Math.floor(k / N), y = k % N; if (tiles[x] && tiles[x][y]) tiles[x][y].plant = 0; }
  return { S, tiles };
}

const isObj = (o: unknown): o is Record<string, any> => typeof o === 'object' && o !== null && !Array.isArray(o);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const STATES = ['active', 'building', 'repair', 'damaged'];
const goods = (g: unknown) => isObj(g) && Object.entries(g).every(([k, v]) => (RES as string[]).includes(k) && num(v));
const result = (r: unknown) => isObj(r) && typeof r.rival === 'string' && num(r.score) && num(r.rivalScore) && typeof r.win === 'boolean';

/** Checks a parsed save on a map of n tiles a side, in place. Fixes what has a safe default; returns false when the colony
 *  itself (seed, resources, buildings) is unusable, so that a bad save code can't replace a working colony with a broken one. */
function repair(d: Record<string, any>, n: number, okAv: (av: unknown) => boolean, defaultAv: () => unknown): boolean {
  if (!int(d.seed, -(2 ** 53), 2 ** 53) || !isObj(d.res) || !Array.isArray(d.b) || !d.b.length) return false;
  for (const k of RES) if (!num(d.res[k])) return false;
  if (d.res.credit == null) d.res.credit = 0; else if (!num(d.res.credit)) return false;
  let hqs = 0, maxId = 0;
  for (const b of d.b) {
    if (!isObj(b) || typeof b.type !== 'string' || !Object.prototype.hasOwnProperty.call(DEF, b.type)) return false;
    // the corner tile must be on the map; buildings that grew since (the 2x2 Command Center, #100) may reach past the edge until growHQ moves them
    if (!int(b.id, 0, 1e9) || !int(b.gx, 0, n - 1) || !int(b.gy, 0, n - 1) || !int(b.lvl, 1, MAXL) || !STATES.includes(b.state)) return false;
    const bd: Record<string, number> = { prog: 1, hp: DEF[b.type as BuildingType].hp, upg: 0, cd: 0, ang: 0 };
    for (const k of Object.keys(bd)) { if (b[k] == null) b[k] = bd[k]; else if (!num(b[k])) return false; }
    if (b.style != null && typeof b.style !== 'string') delete b.style;
    if (b.bare !== true) delete b.bare;
    if (b.type === 'hq') hqs++; maxId = Math.max(maxId, b.id);
  }
  if (hqs !== 1) return false;
  // counters: a missing one starts as in a new game, a wrong type means the save is broken
  const dflt: Record<string, number> = { pop: 4, quest: 0, wave: 0, raidT: 300, wins: 0, raids: 0, cool: 0, grow: 0, starve: 0, t: 0, stage: 0, saved: Date.now() };
  for (const k of Object.keys(dflt)) { if (d[k] == null) d[k] = dflt[k]; else if (!num(d[k])) return false; }
  if (!int(d.quest, 0, 1e6) || !int(d.stage, 0, SECT_N) || d.pop < 0) return false;
  d.nid = num(d.nid) ? Math.max(d.nid, maxId + 1) : maxId + 1;
  if (!int(d.beat, 0, 1e6)) d.beat = beatsPassed(d.quest);
  if (typeof d.raidOn !== 'boolean') d.raidOn = false;
  if (d.cleared == null) d.cleared = [];
  if (!Array.isArray(d.cleared) || !d.cleared.every((k: unknown) => int(k, 0, n * n - 1))) return false;
  if (d.capMin != null && !num(d.capMin)) delete d.capMin;
  // the rest is replaced when it doesn't look right
  if (!isObj(d.tech)) d.tech = {};
  if (!(isObj(d.rs) && TECH.some(T => T.id === d.rs.id) && num(d.rs.left) && num(d.rs.total))) d.rs = null;
  if (!(Array.isArray(d.rivals) && d.rivals.length === 3 && d.rivals.every((r: unknown) => isObj(r) && typeof r.name === 'string' && num(r.power) && r.power > 0 && goods(r.loot)))) makeRivals(d as State);
  const c = d.contests;
  if (!(isObj(c) && num(c.cool) && int(c.n, 0, 1e9) && int(c.wins, 0, 1e9) && typeof c.hacked === 'boolean' && (c.last === null || result(c.last)) && Array.isArray(c.board) && c.board.every(result))) d.contests = newContests();
  if (!(isObj(d.bank) && num(d.bank.saved) && d.bank.saved >= 0)) d.bank = newBank();
  if (!(isObj(d.rate) && RES.every(k => num(d.rate[k])))) d.rate = { metal: 0, water: 0, food: 0, crystal: 0 };
  if (!d.av || !okAv(d.av)) d.av = defaultAv();
  return true;
}

/** the Command Center grew from 2x2 to 3x3 tiles (#100): when its new row and column are taken, it moves to the nearest free 3x3 spot */
export function growHQ(S: State) {
  const h = S.b.find(b => b.type === 'hq'); if (!h) return;
  const free = (x: number, y: number) => {
    for (let i = x; i < x + 3; i++) for (let j = y; j < y + 3; j++) { if (i < 0 || j < 0 || i >= N || j >= N || !inArea(S, i, j)) return false; }
    return !S.b.some(b => { const s = DEF[b.type].size; return b !== h && b.gx < x + 3 && x < b.gx + s && b.gy < y + 3 && y < b.gy + s; });
  };
  if (free(h.gx, h.gy)) return;
  // ponytail: scans the whole map nearest first; 26x26 tiles, once per load
  const spots: [number, number][] = [];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - h.gx, a[1] - h.gy) - Math.hypot(b[0] - h.gx, b[1] - h.gy));
  const s = spots.find(([x, y]) => free(x, y));
  if (s) { h.gx = s[0]; h.gy = s[1]; }
}

/**
 * Catches up on time spent away, using the last known rates: resources (capped by storage), finished
 * construction and upgrades, research, taxes and interest. Returns what was gained, e.g. ['+120 metal'], or null if under 30 s.
 */
export function applyOffline(S: State, seconds: number, h: Hooks): string[] | null {
  const el = Math.min(OFFLINE_MAX, Math.max(0, seconds));
  let got: string[] | null = null;
  if (el > 30) {
    const c = caps(S); got = [];
    for (const k of RES) {
      const before = S.res[k]; S.res[k] = clamp(S.res[k] + (S.rate[k] || 0) * el, 0, c[k]);
      const g = Math.floor(S.res[k] - before); if (g > 0) got.push('+' + fmt(g) + ' ' + RNAME[k]);
    }
    for (const b of S.b) {
      if (b.state === 'building' || b.state === 'repair') { b.state = 'active'; b.prog = 1; b.hp = maxHp(S, b); }
      if (b.upg > 0) { if (b.upg <= el) { b.upg = 0; b.lvl++; b.hp = maxHp(S, b); } else b.upg -= el; }
    }
    const wallet = S.res.credit, saved = S.bank.saved; tickBank(S, el);
    const g = Math.floor(S.res.credit - wallet), i = Math.floor(S.bank.saved - saved);
    if (g > 0) got.push('+' + fmt(g) + ' credits'); if (i > 0) got.push('+' + fmt(i) + ' credits interest');
    S.t += Math.min(el, 600); tickResearch(S, el, h); S.contests.cool = Math.max(0, S.contests.cool - el);
  }
  if (S.raidOn) { S.raidOn = false; S.raidT = Math.max(S.raidT, 90); }
  return got;
}

export const fmt = (n: number) => { n = Math.floor(n); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(n); };
