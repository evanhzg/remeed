import { describe, expect, it } from 'vitest';
import snapshot from '../dev/roadmap-snapshot.json';
import { parseRoadmap, parseTicks, stepOf, toggleTick } from './devRoadmap';

describe('the preview roadmap', () => {
  it('reads the bundled copy', () => {
    const r = parseRoadmap(snapshot)!;
    expect(r.phases.length).toBeGreaterThan(0);
    expect(r.whatToTest.length).toBeGreaterThan(0);
  });

  it('refuses what is not a roadmap', () => {
    for (const bad of [null, '<html>', [], {}, { schema: 2, generatedAt: '2026-12-25', phases: [] }, { schema: 1, phases: [] }]) expect(parseRoadmap(bad)).toBeNull();
  });

  it('tolerates missing and unknown fields', () => {
    const r = parseRoadmap({ schema: 1, generatedAt: '2026-12-25T00:00:00Z', phases: [{ items: [{ pr: 'x', repo: '../..?' }] }], waiting: ['a', { text: 'b' }, {}], extra: 1 })!;
    expect(r.waiting).toEqual(['a', 'b']);
    expect(r.phases[0].items[0]).toMatchObject({ pr: null, repo: '', findings: [] });
    expect(r.active).toEqual([]);
  });

  it('puts the newest entry first', () => {
    const r = parseRoadmap({ schema: 1, generatedAt: '2026-12-25', phases: [], whatToTest: [{ id: 'old', date: '2026-12-24' }, { id: 'new', date: '2026-12-25' }] })!;
    expect(r.whatToTest.map((t) => t.id)).toEqual(['new', 'old']);
  });

  it('places a stage on the track', () => {
    expect(['todo', 'planning', 'building', 'review', 'ready', 'merged', '?'].map(stepOf)).toEqual([-1, 0, 1, 2, 3, 5, -1]);
  });

  it('keeps ticks by entry, and survives a damaged save', () => {
    const t = toggleTick(toggleTick({}, 'a', 'one'), 'a', 'two');
    expect(toggleTick(t, 'a', 'one')).toEqual({ a: ['two'] });
    expect(parseTicks(JSON.stringify(t))).toEqual(t);
    expect(parseTicks('{oops')).toEqual({});
    expect(parseTicks(null)).toEqual({});
  });
});
