import { describe, it, expect } from 'vitest';
import { step, fitLine } from './fit';

const f={k:.1,ax:300,ay:300,sy:1};
describe('picture fits', () => {
  it('moves by world pixels', () => {
    expect(step(f,'left',false).ax).toBeCloseTo(340);
    expect(step(f,'up',true).ay).toBeCloseTo(305);
  });
  it('scales and squashes', () => {
    expect(step(f,'bigger',false).k).toBeCloseTo(.103);
    expect(step(step(f,'bigger',true),'smaller',true).k).toBeCloseTo(.1);
    expect(step(f,'flatter',false).sy).toBeCloseTo(.97);
  });
  it('writes a copyable line', () => {
    expect(fitLine('hangar painted',{k:.117647,ax:576,ay:432,sy:.91148})).toBe('hangar painted: k=0.1176 ax=576.0 ay=432.0 sy=0.911');
  });
});
