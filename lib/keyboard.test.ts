import { describe, expect, it } from 'vitest';
import { footerLift, keyboardInset } from './keyboard';

const vv = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

describe('keyboardInset', () => {
  it('reads a real keyboard', () => {
    expect(keyboardInset(844, vv(508))).toBe(336);
    expect(keyboardInset(844, vv(508, 100))).toBe(236);
  });
  it('is not fooled by a few pixels while the page settles', () => {
    expect(keyboardInset(839, vv(826))).toBe(0);
    expect(keyboardInset(839, vv(822))).toBe(0);
  });
  it('ignores pinch zoom and a viewport taller than the page', () => {
    expect(keyboardInset(844, vv(400, 0, 2))).toBe(0);
    expect(keyboardInset(800, vv(844))).toBe(0);
  });
});

describe('footerLift', () => {
  it('never puts the footer under the tab bar', () => {
    expect(footerLift(0, 67)).toBe(67);
    expect(footerLift(55, 67)).toBe(67);
    expect(footerLift(336, 67)).toBe(336);
    expect(footerLift(0, 0)).toBe(0);
  });
});
