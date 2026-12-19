import { describe, expect, it } from 'vitest';
import { encode, Pdf, textWidth, wrap } from './pdf';

const raw = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('the PDF writer', () => {
  it('French and typographic letters have their byte; others lose their accent', () => {
    expect(encode('été à 9 h')).toBe('été à 9 h');
    expect(encode('l’œuf – 5 €')).toBe('l\x92\x9cuf \x96 5 \x80');
    expect(encode('Wiśniewska 😀\n')).toBe('Wisniewska ? ');
  });
  it('parentheses and backslashes cannot end a text early', () => {
    const p = new Pdf('a');
    p.page();
    p.text(0, 0, 'a) Tj (b\\');
    expect(raw(p.bytes())).toContain('(a\\) Tj \\(b\\\\) Tj');
  });
  it('the table points at each object, and streams have their length', () => {
    const p = new Pdf('Bilan');
    p.page();
    p.text(10, 10, 'été');
    p.page();
    p.line([[0, 0], [10, 10]], '#ff0000');
    p.eachPage((n, of) => p.text(0, 20, `${n}/${of}`));
    const s = raw(p.bytes());
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const at = [...s.slice(start).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    expect(at).toHaveLength(9);
    at.forEach((pos, i) => expect(s.slice(pos).startsWith(`${i + 1} 0 obj`)).toBe(true));
    for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) expect(s.slice(m.index + m[0].length + Number(m[1])).startsWith('\nendstream')).toBe(true);
    expect(s).toContain('(1/2)');
    expect(s).toContain('(2/2)');
  });
  it('measures and wraps', () => {
    expect(textWidth('00', 10)).toBeCloseTo(11.12);
    expect(wrap('un deux trois', 10, 40)).toEqual(['un deux', 'trois']);
  });
});
