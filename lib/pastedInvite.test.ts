import { describe, expect, it } from 'vitest';
import { inviteLink } from './circle';
import { pastedInvite } from './pastedInvite';

const code = 'Ab3_-'.repeat(6) + 'xy';

describe('a pasted invitation', () => {
  it('takes the link, a message holding it, or the code alone', () => {
    const link = inviteLink('https://remeed.fr', code);
    expect(pastedInvite(link)).toBe(code);
    expect(pastedInvite(`Rejoins-moi : ${link} (valable 7 jours)`)).toBe(code);
    expect(pastedInvite(`  ${code}\n`)).toBe(code);
  });
  it('refuses anything else', () => {
    for (const bad of ['', 'bonjour', 'https://remeed.fr/', `https://remeed.fr/join?code=${code}x`, code.slice(1)]) expect(pastedInvite(bad)).toBeNull();
  });
});
