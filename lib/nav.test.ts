import { describe, expect, it } from 'vitest';
import { isModalPath, sectionOf , guestMay } from './nav';

describe('sectionOf', () => {
  it('keeps a tab on itself', () => {
    expect(sectionOf('/', '/plan')).toBe('/');
    expect(sectionOf('/follow')).toBe('/follow');
  });
  it('gives pushed screens their section', () => {
    expect(sectionOf('/item/abc', '/')).toBe('/stock');
    expect(sectionOf('/lists/abc')).toBe('/plan');
    expect(sectionOf('/goals/abc')).toBe('/plan');
    expect(sectionOf('/meals')).toBe('/follow');
    expect(sectionOf('/diabetes-settings')).toBe('/follow');
  });
  it('reads the kind of a thread, encoded or not', () => {
    expect(sectionOf('/thread/item%3Aa1')).toBe('/stock');
    expect(sectionOf('/thread/item:a1')).toBe('/stock');
    expect(sectionOf('/thread/goal%3Aa1')).toBe('/plan');
  });
  it('keeps the last tab on screens of no section', () => {
    expect(sectionOf('/settings', '/follow')).toBe('/follow');
    expect(sectionOf('/circle/x', '/plan')).toBe('/plan');
    expect(sectionOf('/join')).toBe('/');
  });
  it('knows the modals', () => {
    expect(isModalPath('/log')).toBe(true);
    expect(isModalPath('/settings')).toBe(false);
  });
});

describe('sectionOf with a chosen bar', () => {
  const bar = ['/', '/stock', '/objectives', '/groceries'] as const;
  it('sends goals and lists to their own tab when pinned', () => {
    expect(sectionOf('/goals/a', '/', bar)).toBe('/objectives');
    expect(sectionOf('/lists/a', '/', bar)).toBe('/groceries');
    expect(sectionOf('/thread/goal%3Aa', '/', bar)).toBe('/objectives');
  });
  it('falls back to Plan, then to the last tab', () => {
    expect(sectionOf('/goals/a', '/stock', ['/', '/stock', '/plan', '/follow'])).toBe('/plan');
    expect(sectionOf('/meals', '/stock', bar)).toBe('/stock');
  });
  it('knows the set-up is a modal', () => expect(isModalPath('/welcome')).toBe(true));
});

describe('guestMay', () => {
  it('opens Plan, Stock and what they lead to without an account', () => {
    for (const p of ['/plan', '/stock', '/groceries', '/lists/abc', '/goals/x', '/item/1', '/reminder', '/add', '/settings/account', '/legal', '/welcome', '/circle', '/connect', '/meeds', '/follow', '/log', '/meals', '/diabetes-settings']) expect(guestMay(p)).toBe(true);
  });
  it('keeps the rest for an account', () => {
    for (const p of ['/', '/thread/item:1', '/check', '/report']) expect(guestMay(p)).toBe(false);
  });
});
