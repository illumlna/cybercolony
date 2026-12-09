import { describe, expect, it } from 'vitest';
import { esc } from './esc';

describe('esc', () => {
  it('turns markup from a save code into plain text', () => {
    expect(esc('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(esc("Rust & Bone's")).toBe('Rust &amp; Bone&#39;s');
    expect(esc('Crimson Talon')).toBe('Crimson Talon');
  });
});
