import { describe, expect, it } from 'vitest';
import { SECTORS } from './defs';
import { useWorld } from './lore';
import { QUESTS } from './quests';
import { BEATS, CAST } from './story';

// its own file: useWorld rewrites the shared tables
describe('the outer worlds have a story of their own (#42)', () => {
  it('gives Titan its own ally, enemy and scenes after the first raid', () => {
    useWorld('titan');
    expect(BEATS.map(b => b.at)).toEqual([0, 1, 4, 7, 10, 12]);
    for (const b of BEATS) for (const [k] of b.lines) expect(CAST[k]).toBeDefined();
    expect([CAST.local.name, CAST.boss.name, CAST.kesh.name]).toEqual(['Ravi Tanaka', 'Don Castell', 'Don Castell']);
    expect(SECTORS[7]).toBe('Don Castell');
    expect(QUESTS.some(q => q.t === 'Defeat Don Castell (sector 8)')).toBe(true);
    expect(JSON.stringify([BEATS, SECTORS, CAST.kesh])).not.toMatch(/Kesh|Tharsis|Mars/);
  });
});
