import { describe, expect, it } from 'vitest';
import { fitSize, isPhotoData } from './photo';

describe('fitSize', () => {
  it('brings the longest side down, keeping the shape', () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3024, 4032)).toEqual({ width: 960, height: 1280 });
  });
  it('never enlarges', () => {
    expect(fitSize(300, 200)).toEqual({ width: 300, height: 200 });
  });
  it('keeps a long strip at least a pixel wide', () => {
    expect(fitSize(20000, 3)).toEqual({ width: 1280, height: 1 });
  });
});

describe('isPhotoData', () => {
  it('takes base64 of a JPEG only', () => {
    expect(isPhotoData('/9j/4AAQSkZJRgABAQ==')).toBe(true);
    expect(isPhotoData('iVBORw0KGgo=')).toBe(false);
    expect(isPhotoData('/9j/<svg onload=x>')).toBe(false);
    expect(isPhotoData(`/9j/${'A'.repeat(700_000)}`)).toBe(false);
  });
});
