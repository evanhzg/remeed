import { expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { telFor } = await import('./callsStore');

it('the number typed for them first, else the one person with that very name', () => {
  const known = [{ name: 'Ana ', phone: '06 00 00 00 01' }, { name: 'Anaïs', phone: '0600000002' }];
  expect(telFor('a', 'Ana', { a: '06 00 00 00 09' }, known)).toBe('0600000009');
  expect(telFor('a', 'ana', {}, known)).toBe('0600000001');
  expect(telFor('a', 'An', {}, known)).toBe('');
  expect(telFor('a', '', {}, [{ name: '', phone: '0600000003' }])).toBe('');
  // Two people of that name: never guess who.
  expect(telFor('a', 'Ana', {}, [...known, { name: 'Ana', phone: '0600000004' }])).toBe('');
});
