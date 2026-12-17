import { describe, expect, it } from 'vitest';
import { assignColors, isColor, PERSON_PALETTE, toHex, toHsl, toneOf } from './personColors';

const [BLUE, GREEN, CLAY] = PERSON_PALETTE;
const light = (hex: string) => toHsl(hex).l;

describe('colour maths', () => {
  it('round-trips hex through HSL', () => {
    for (const c of PERSON_PALETTE) expect(toHex(toHsl(c))).toBe(c);
    expect(toHex(toHsl('#000000'))).toBe('#000000');
    expect(toHex(toHsl('#ffffff'))).toBe('#ffffff');
  });
  it('validates preferences', () => {
    expect(isColor('#4f7cdb')).toBe(true);
    for (const bad of ['#4F7CDB', 'red', '#fff', null, undefined, 3]) expect(isColor(bad)).toBe(false);
  });
});

describe('toneOf', () => {
  it('moves lightness by at least 18, lighter first, then darker', () => {
    const a = toneOf(BLUE, [BLUE]);
    expect(light(a) - light(BLUE)).toBeGreaterThanOrEqual(17.5);
    const b = toneOf(BLUE, [BLUE, a]);
    expect(light(BLUE) - light(b)).toBeGreaterThanOrEqual(17.5);
  });
  it('keeps the hue', () => {
    expect(Math.abs(toHsl(toneOf(CLAY, [CLAY])).h - toHsl(CLAY).h)).toBeLessThan(3);
  });
});

describe('assignColors', () => {
  const pairs = (m: Record<string, string>) => Object.values(m);
  const allDistinct = (m: Record<string, string>) => new Set(pairs(m)).size === pairs(m).length;

  it('gives everyone their preference when nobody collides', () => {
    expect(assignColors('o', [{ id: 'o', pref: BLUE }, { id: 'a', pref: GREEN }, { id: 'b', pref: CLAY }])).toEqual({ o: BLUE, a: GREEN, b: CLAY });
  });

  it('three people with the same preference: the owner keeps it, the others get distinct tones of it', () => {
    // The owner sorts last by id: priority is the owner's, not the alphabet's.
    const m = assignColors('z-owner', [{ id: 'a', pref: BLUE }, { id: 'b', pref: BLUE }, { id: 'z-owner', pref: BLUE }]);
    expect(m['z-owner']).toBe(BLUE);
    expect(allDistinct(m)).toBe(true);
    expect(Math.abs(light(m.a) - light(BLUE))).toBeGreaterThanOrEqual(17.5);
    expect(Math.abs(light(m.b) - light(BLUE))).toBeGreaterThanOrEqual(17.5);
    expect(Math.abs(light(m.a) - light(m.b))).toBeGreaterThanOrEqual(17.5);
    // Lighter and darker alternate.
    expect(light(m.a) > light(BLUE)).not.toBe(light(m.b) > light(BLUE));
  });

  it('a member who loses a tie still has that preference as a tone, not another hue', () => {
    const m = assignColors('o', [{ id: 'o', pref: CLAY }, { id: 'a', pref: CLAY }]);
    expect(Math.abs(toHsl(m.a).h - toHsl(CLAY).h)).toBeLessThan(3);
  });

  it('an owner without a preference takes the first swatch nobody chose; others keep theirs', () => {
    const m = assignColors('o', [{ id: 'o' }, { id: 'a', pref: BLUE }, { id: 'b', pref: GREEN }]);
    expect(m).toEqual({ o: CLAY, a: BLUE, b: GREEN });
    // Even when another person with no preference would sort first.
    expect(assignColors('z', [{ id: 'a' }, { id: 'z' }])).toEqual({ z: BLUE, a: GREEN });
  });

  it('people without a preference get the first unused swatches, in id order', () => {
    expect(assignColors('o', [{ id: 'o', pref: GREEN }, { id: 'c' }, { id: 'b' }])).toEqual({ o: GREEN, b: BLUE, c: CLAY });
  });

  it('palette exhausted: everyone still gets a different colour', () => {
    const people = Array.from({ length: 14 }, (_, i) => ({ id: `p${String(i).padStart(2, '0')}` }));
    const m = assignColors('p00', people);
    expect(Object.keys(m)).toHaveLength(14);
    expect(allDistinct(m)).toBe(true);
    expect(PERSON_PALETTE.every((c) => pairs(m).includes(c))).toBe(true);
    expect(pairs(m).every(isColor)).toBe(true);
  });

  it('is deterministic whatever the order and repeats of the input', () => {
    const people = [{ id: 'o', pref: BLUE }, { id: 'a', pref: BLUE }, { id: 'b' }, { id: 'c', pref: BLUE }];
    const m = assignColors('o', people);
    expect(assignColors('o', [...people].reverse())).toEqual(m);
    expect(assignColors('o', [...people, { id: 'a', pref: GREEN }].reverse())).toEqual(assignColors('o', [...people, { id: 'a', pref: GREEN }]));
  });

  it('ignores invalid preferences like none, and handles nobody', () => {
    expect(assignColors('o', [{ id: 'o', pref: 'red' }])).toEqual({ o: BLUE });
    expect(assignColors('o', [])).toEqual({});
  });
});
