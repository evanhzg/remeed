import { describe, expect, it } from 'vitest';
import { cleanEmergency, isBlank, vcard } from './emergency';
import { qrMatrix } from './qr';

describe('the card', () => {
  it('starts blank, and a record that isn’t one is refused', () => {
    expect(cleanEmergency(null)).toBeNull();
    expect(cleanEmergency([])).toBeNull();
    expect(isBlank(null)).toBe(true);
    expect(isBlank(cleanEmergency({ name: '  ', blood: 'Z', birth: 'x', people: [{ name: ' ' }] }))).toBe(true);
  });
  it('keeps what is right, within its limits', () => {
    const e = cleanEmergency({ name: ' Camille ', birth: '1990-02-03', blood: 'O−', meds: ['a', 'a', 4], notes: 'x'.repeat(999), people: [{ name: 'Alex', phone: '01 02' }, null, { phone: '3' }, { name: 'trop' }], other: 1 })!;
    expect(e).toEqual({ name: 'Camille', birth: '1990-02-03', blood: 'O−', meds: ['a'], notes: 'x'.repeat(300), people: [{ name: 'Alex', phone: '01 02' }, { name: '', phone: '3' }] });
    expect(isBlank(e)).toBe(false);
  });
});

describe('the contact in the QR code', () => {
  it('has the numbers to call and the rest as a note', () => {
    expect(vcard('URGENCE Camille', [{ label: 'Allergies', value: 'noix, lait; œufs' }], [{ name: 'Alex', phone: '01 02 03 04 05' }, { name: 'Sans numéro' }]).split('\r\n')).toEqual([
      'BEGIN:VCARD', 'VERSION:3.0', 'N:URGENCE Camille;;;;', 'FN:URGENCE Camille', 'item1.TEL:0102030405', 'item1.X-ABLabel:Alex',
      'NOTE:Allergies: noix\\, lait\\; œufs\\nAlex 01 02 03 04 05\\nSans numéro', 'END:VCARD',
    ]);
  });
  it('text typed in cannot add a line of its own', () => expect(vcard('a\nTEL:15', [], [])).not.toContain('\nTEL:15'));
  it('makes a square code, or none when it would be unreadable', () => {
    const m = qrMatrix('été')!;
    expect(m.length).toBe(21);
    expect(m.every((r) => r.length === 21)).toBe(true);
    expect(qrMatrix('é'.repeat(601))).toBeNull();
  });
});
