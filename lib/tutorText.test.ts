import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CONSENT_VERSION } from './consent';
import { agreedEn, agreedFr, TUTOR_TEXT_VERSION, ttu } from './tutorText';

/** The words people say yes to, with a name in them. */
const flat = (a: typeof agreedFr) => JSON.stringify({ ...a, declareBox: a.declareBox('X'), storage: a.storage('X'), storageBox: a.storageBox('X') });

describe('the texts agreed to', () => {
  it('are the ones recorded: another meaning needs another TUTOR_TEXT_VERSION', () => {
    const print = createHash('sha256').update(flat(agreedFr) + flat(agreedEn)).digest('hex').slice(0, 16);
    expect({ version: TUTOR_TEXT_VERSION, print }).toEqual({ version: 1, print: '781fd165bc481b7c' });
  });
  it('say about a child what the ordinary consent says: read this one again when that one changes', () => {
    expect(CONSENT_VERSION).toBe(1);
    const all = flat(agreedFr);
    for (const w of ['Francfort', 'HDS', 'chiffrement de bout en bout', 'ni publicité, ni vente', 'questionnaires', 'ordonnances', "carte d'urgence", 'capteur', 'messages et photos', '15 ans']) expect(all).toContain(w);
  });
  it('call the declaration what it is', () => {
    expect(agreedFr.declareNote.join(' ')).toMatch(/une déclaration, pas une preuve.*justificatif pourra vous être demandé/);
  });
  it('hide nothing from the child, and speak to them simply', () => {
    for (const l of [...agreedFr.sees, ...agreedFr.does, ...agreedFr.hidden, ...agreedFr.rules.child, ...agreedFr.rules.teen]) expect(l).not.toMatch(/(?<!rendez-)\bvous\b|\bvotre\b|\bvos\b/i);
    for (const rules of [agreedFr.rules.child, agreedFr.rules.teen]) expect(rules.join(' ')).toMatch(/119/);
  });
});

it('gives the help lines', () => {
  // The words of the brief, in French; the tests run in one language or the other.
  expect(ttu.helpLines.map((l) => l.tel).sort()).toEqual(['112', '119', '15', '3114']);
  expect(ttu.helpUnsafe).toContain('119');
});

it('has words for every refusal of the server', () => {
  for (const e of ['server', 'closed', 'invalid', 'expired', 'rate', 'age', 'form', 'name', 'mismatch', 'own_sign_in', 'not_yours', 'consent', 'too_many', 'self', 'has_tutor', 'is_tutor', 'minor', 'already', 'not_tutor', 'last_tutor', 'own_answer', 'too_soon', 'not_asked', 'opening']) expect(ttu.errors[e], e).toBeTruthy();
});
