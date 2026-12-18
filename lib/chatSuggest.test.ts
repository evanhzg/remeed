import { describe, expect, it } from 'vitest';
import { pieces, tagsOf } from './chatSuggest';

describe('chat suggestions', () => {
  it('reads a single word', () => {
    expect(pieces('Il manque /lait, merci')).toEqual([{ text: 'Il manque ' }, { tag: 'lait', raw: '/lait' }, { text: ', merci' }]);
  });
  it('reads words closed by a slash', () => {
    expect(tagsOf('Prends /lait demi-écrémé/ et /pain')).toEqual(['lait demi-écrémé', 'pain']);
  });
  it('takes a known product of several words without a closing slash', () => {
    expect(tagsOf("/huile d'olive pour ce soir")).toEqual(["huile d'olive"]);
    expect(tagsOf('/lait et /pain stp')).toEqual(['lait', 'pain']);
  });
  it('leaves slashes inside words and addresses alone', () => {
    expect(tagsOf('1/2 litre, voir https://remeed.fr/aide et et/ou')).toEqual([]);
    expect(pieces('a/b')).toEqual([{ text: 'a/b' }]);
  });
  it('a lone slash is text', () => {
    expect(pieces('/ rien / ici')).toEqual([{ text: '/ rien / ici' }]);
  });
  it('starts a line or follows a bracket', () => {
    expect(tagsOf('/œufs\n(/beurre)')).toEqual(['œufs', 'beurre']);
  });
  it('keeps the text around exactly', () => {
    const body = 'Achète /lait demi-écrémé/ et /pain.';
    expect(pieces(body).map((p) => ('tag' in p ? p.raw : p.text)).join('')).toBe(body);
  });
});
