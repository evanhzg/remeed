import { describe, expect, it } from 'vitest';
import { opensLink } from './enterLinks';

const el = (tagName: string, attrs: Record<string, string>) => ({ tagName, getAttribute: (n: string) => attrs[n] ?? null });
const press = (target: ReturnType<typeof el>, more: Partial<Parameters<typeof opensLink>[0]> = {}) =>
  opensLink({ key: 'Enter', repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, defaultPrevented: false, target: target as unknown as EventTarget, ...more });

describe('Enter on a link row', () => {
  const row = el('DIV', { role: 'link' });

  it('opens it', () => expect(press(row)).toBe(true));

  it('leaves real links and buttons to the browser and react-native-web', () => {
    expect(press(el('A', { role: 'link' }))).toBe(false);
    expect(press(el('DIV', { role: 'button' }))).toBe(false);
    expect(press(el('INPUT', {}))).toBe(false);
  });

  it('ignores other keys, shortcuts, a held key and a disabled row', () => {
    expect(press(row, { key: ' ' })).toBe(false);
    expect(press(row, { repeat: true })).toBe(false);
    expect(press(row, { metaKey: true })).toBe(false);
    expect(press(el('DIV', { role: 'link', 'aria-disabled': 'true' }))).toBe(false);
  });
});
