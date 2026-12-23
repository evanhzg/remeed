import { describe, expect, it } from 'vitest';
import { consentFr } from './consentText';
import { legal } from './legalText';
import { SELLER, sellerReady } from './seller';
import { PRICE } from './stripe';

const full = { name: 'Camille Exemple', address: '1 rue du Test, 75000 Paris', siret: '12345678900011', email: 'a@exemple.fr', phone: '0100000000', mediator: 'Médiateur, 2 rue du Test, exemple.fr' };
const text = (s: typeof SELLER) => JSON.stringify(legal(s));

describe('legal texts', () => {
  it('say what is missing, and nothing sells until all of it is there', () => {
    expect(sellerReady(full)).toBe(true);
    for (const k of Object.keys(full)) expect(sellerReady({ ...full, [k]: ' ' })).toBe(false);
    expect(text({ ...full, siret: '' })).toContain('[numéro : à compléter]');
  });
  it('once complete, leave no blank, and name the seller and the mediator', () => {
    const t = text(full);
    expect(t).not.toContain('à compléter');
    for (const v of Object.values(full)) expect(t).toContain(v);
  });
  it('hold for a phone app as for the web: no browser is named', () => {
    expect(text(full)).not.toMatch(/navigateur|safari|chrome|edge|firefox/i);
  });
  it('say the same as the consent screen on what matters', () => {
    const data = JSON.stringify(legal(full).donnees);
    for (const words of ['Francfort', 'HDS', 'bout en bout', 'Ne plus stocker en ligne', '15 ans', "photos d'ordonnances restent sur l'appareil"]) {
      expect(data).toContain(words);
      expect(JSON.stringify(consentFr.terms)).toContain(words);
    }
  });
  it('give the price that is charged', () => {
    expect(PRICE.currency).toBe('eur');
    expect(text(full)).toContain(`${(PRICE.amount / 100).toFixed(2).replace('.', ',')} € toutes taxes comprises`);
  });
});
