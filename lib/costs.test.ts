import { describe, expect, it } from 'vitest';
import { type Cost, cleanCosts, costsCsv, parseEuros, totals, typedEuros, yearsOf } from './costs';

const c = (p: Partial<Cost>): Cost => ({ id: Math.random().toString(36).slice(2), day: '2027-03-01', what: 'x', kind: 'visit', paid: 0, ...p });

describe('costs', () => {
  it('reads euros as typed', () => {
    expect(parseEuros('12,50')).toBe(1250);
    expect(parseEuros('12.5 €')).toBe(1250);
    expect(parseEuros('1 200')).toBe(120000);
    expect(parseEuros('7')).toBe(700);
    expect(parseEuros('12,505')).toBeNull();
    expect(parseEuros('-3')).toBeNull();
    expect(parseEuros('')).toBeNull();
    expect(typedEuros(1250, true)).toBe('12,50');
    expect(typedEuros(undefined, true)).toBe('');
  });

  it('sums a year: refunds in, awaited, left to pay, late ones', () => {
    const list = [
      c({ day: '2027-01-10', paid: 5000, secu: 3500, secuOk: true, mut: 1500 }),
      c({ day: '2027-03-01', paid: 3000, secu: 2100, mut: 900, mutOk: true }),
      c({ day: '2027-03-05', paid: 1000 }),
      c({ day: '2026-12-30', paid: 9999 }),
    ];
    expect(totals(list, 2027, '2027-03-10')).toEqual({ paid: 9000, secu: 3500, mut: 900, awaited: 3600, left: 1000, late: 1 });
  });

  it('keeps what can be read back, newest first', () => {
    const now = Date.parse('2027-06-01T12:00:00Z');
    const out = cleanCosts(
      [
        { id: 'a', day: '2027-01-01', what: 'A', kind: 'pharmacy', paid: 100, secu: 50, secuOk: 'yes', mutOk: true },
        { id: 'b', day: '2027-02-01', what: 'B', kind: 'spa', paid: 1.5 },
        { id: 'c', day: '2023-12-31', what: 'C', kind: 'visit', paid: 100 },
        { id: 'd', day: '2027-02-01', what: 'D', kind: 'lab', paid: 200 },
      ],
      now,
    );
    expect(out).toEqual([
      { id: 'd', day: '2027-02-01', what: 'D', kind: 'lab', paid: 200 },
      { id: 'a', day: '2027-01-01', what: 'A', kind: 'pharmacy', paid: 100, secu: 50, secuOk: true },
    ]);
    expect(cleanCosts({})).toBeNull();
  });

  it('lists the years, and writes a spreadsheet', () => {
    const list = [c({ day: '2025-05-01', what: 'Lecteur; étui', kind: 'device', paid: 4990, secu: 4990, secuOk: true })];
    expect(yearsOf(list, 2027)).toEqual([2027, 2025]);
    const kinds = { visit: 'Consultation', pharmacy: 'Pharmacie', device: 'Matériel', lab: 'Analyses', other: 'Autre' };
    expect(costsCsv(list, 2025, ['Date', 'Quoi', 'Type', 'Payé', 'Sécu', 'Reçu', 'Mutuelle', 'Reçu'], kinds, true)).toBe('Date;Quoi;Type;Payé;Sécu;Reçu;Mutuelle;Reçu\n2025-05-01;"Lecteur; étui";Matériel;49,90;49,90;1;;');
  });
});
