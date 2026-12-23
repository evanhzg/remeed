import { expect, it } from 'vitest';
import { followed, openedBy, wayOf } from './swipe';

it('tells a swipe from a scroll', () => {
  expect(wayOf(4, 3)).toBeUndefined();
  expect(wayOf(-14, 5)).toBe('side');
  expect(wayOf(12, 11)).toBe('other');
  expect(wayOf(2, -30)).toBe('other');
});
it('follows the finger, stiffly past the first and the last part', () => {
  expect(followed(-80, 1, 4)).toBe(-80);
  expect(followed(100, 0, 4)).toBe(22);
  expect(followed(-100, 3, 4)).toBe(-22);
});
it('opens the next part when pulled far or flicked, and never past the ends', () => {
  expect(openedBy(-120, 600, 390, 1, 4)).toBe(2);
  expect(openedBy(120, 600, 390, 1, 4)).toBe(0);
  expect(openedBy(-60, 600, 390, 1, 4)).toBe(1);
  expect(openedBy(-60, 90, 390, 1, 4)).toBe(2);
  expect(openedBy(-20, 10, 390, 1, 4)).toBe(1);
  expect(openedBy(200, 100, 390, 0, 4)).toBe(0);
  expect(openedBy(-200, 100, 390, 3, 4)).toBe(3);
});
