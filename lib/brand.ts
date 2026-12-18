// The remeed mark: a tablet with a piece broken off, a cross on a tilted bar. Vector
// outlines in a 512 x 512 box (M, L, C and Z only, all absolute), shared by the flat
// logo, the 3D tablet of the welcome tour and, copied by hand, the loader in public/index.html.

export const BRAND = {
  pill: 'M213.9 42.3L222.6 115.2L135.8 212.9L40.1 225.6C20.2 328.2 70.4 431.6 163.4 479.4C256.3 527.2 369.6 508 441.5 432.1C513.4 356.3 526.6 242.1 474 151.8C421.3 61.6 315.3 16.9 213.9 42.3Z',
  piece: 'M182.4 6.5L193.5 102.9L119.9 186L6 200.4C9.3 101.3 84 19.2 182.4 6.5Z',
  barTop: 'M292.6 37.7L312.6 40.4L299.3 137.9L279.2 135.1L292.6 37.7Z',
  barBottom: 'M242.6 402.9L262.6 405.6L249.2 503.1L229.2 500.3L242.6 402.9Z',
  plus: 'M250 152.4L322.8 162.4L312.3 238.9L388.8 249.4L378.9 322.3L302.4 311.8L291.9 388.3L219 378.3L229.5 301.8L153 291.3L163 218.5L239.5 228.9L250 152.4Z',
} as const;

export const BRAND_MARKS = BRAND.barTop + BRAND.barBottom + BRAND.plus;

export const BRAND_INK = '#26262d';
export const BRAND_CREAM = '#f1ece1';
