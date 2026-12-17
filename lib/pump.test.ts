import { describe, expect, it } from 'vitest';
import { basalTitle, usesPump } from './pump';

describe('usesPump', () => {
  it('reads it from CareLink, pump entries or infusion sets', () => {
    expect(usesPump({})).toBe(false);
    expect(usesPump({ carelink: {} })).toBe(true);
    expect(usesPump({ carelink: { provider: 'dexcom' } })).toBe(false);
    expect(usesPump({ entries: [{}, { source: 'pump' }] })).toBe(true);
    expect(usesPump({ items: [{ type: 'pumpSite', name: 'x', icon: 'cube' }] })).toBe(true);
    expect(usesPump({ items: [{ type: 'insulin', name: 'Lantus', icon: 'eyedrop' }] })).toBe(false);
  });
  it('the choice in the settings wins', () => {
    expect(usesPump({ settings: { therapy: 'pens' }, carelink: {} })).toBe(false);
    expect(usesPump({ settings: { therapy: 'pump' } })).toBe(true);
  });
});

it('renames only the title the app gave', () => {
  expect(basalTitle('Insuline lente', true)).toBe('Insuline basale');
  expect(basalTitle('Insuline lente', false)).toBe('Insuline lente');
  expect(basalTitle('Tresiba du soir', true)).toBe('Tresiba du soir');
});
