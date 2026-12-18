import { describe, expect, it } from 'vitest';
import { nodes, runWidget } from '../scripts/widget-preview/fake.mjs';
import { samples } from '../scripts/widget-preview/samples.mjs';
import { widgetScript } from './widgetScript';

const app = 'https://remeed.fr/';
const code = widgetScript({ feedUrl: 'https://x/functions/v1/widget', token: 'tok', appUrl: app, lang: 'fr' });
const { full: feed, empty, plain } = samples(Date.parse('2026-12-16T17:00:00.000Z'));
// What a script pasted before this redesign had cached.
const { spark: _s, target: _t, steps: _p, ...oldFeed } = feed;

type Response = Parameters<typeof runWidget>[1]['response'];
async function run(response: Response, family = 'medium', cache?: Record<string, string>) {
  const r = await runWidget(code, { response, family, cache, token: 'tok' });
  const all = nodes(r.widget);
  return {
    ...r,
    drawn: all.flatMap((n) => (n.kind === 'text' ? [n.text!] : [])),
    dates: all.flatMap((n) => (n.kind === 'date' ? [n.date!.toISOString()] : [])),
    links: new Set(all.flatMap((n) => (n.url ? [n.url] : []))),
    curves: all.filter((n) => n.image?.drawing).length,
  };
}
const ok = (body: unknown) => ({ status: 200, body });

describe('widget script', () => {
  it('draws the medium widget from the feed and caches it', async () => {
    const s = await run(ok(feed));
    expect(s.drawn).toEqual(
      expect.arrayContaining(['142', '↗', '78 %', 'cible 24 h', 'Lente 21:00', '1.3 U actives · 124 U · 80 %', 'Demain 14:30', 'En retard', 'épuisé', 'Aiguilles 4 mm']),
    );
    expect(s.dates).toContain('2026-12-16T16:56:00.000Z');
    expect(s.curves).toBe(1);
    expect(s.links).toEqual(new Set([app, `${app}plan`, `${app}stock`]));
    expect(JSON.parse(s.cache['/c/remeed-widget.json'])).toEqual(feed);
  });

  it('draws the small widget', async () => {
    const s = await run(ok({ ...feed, basal: { done: true } }), 'small');
    expect(s.drawn).toEqual(expect.arrayContaining(['142', 'Lente faite', 'Demain 14:30 · Psychiatre · Dr Martin']));
    expect(s.curves).toBe(1);
  });

  it('draws everything in the large one, with the goal steps and the notice', async () => {
    const s = await run(ok(feed), 'large');
    expect(s.drawn).toEqual(
      expect.arrayContaining(['142', 'Insuline active', 'Réservoir', 'Psychiatre · Dr Martin', 'Capteurs Simplera', 'Courir 20 minutes', 'Lire 10 pages']),
    );
    expect(s.drawn.some((t) => t.startsWith('Rappel, pas un avis médical.'))).toBe(true);
  });

  it('draws the lock-screen widgets', async () => {
    expect((await run(ok(feed), 'accessoryCircular')).drawn).toEqual(['142', '↗']);
    expect((await run(ok(feed), 'accessoryRectangular')).drawn).toEqual(expect.arrayContaining(['142 ↗ mg/dL', 'Lente 21:00']));
  });

  it.each(['small', 'medium', 'large', 'accessoryCircular', 'accessoryRectangular'])('%s copes with no data and with an old cached feed', async (family) => {
    const s = await run(ok(empty), family);
    expect(s.drawn).toContain('—');
    expect(s.curves).toBe(0);
    if (family !== 'accessoryCircular') expect(s.drawn).toContain(family === 'accessoryRectangular' ? 'Capteur à changer' : 'Pas de courbe');
    expect((await run(ok(oldFeed), family)).drawn.join()).toContain('142');
  });

  it('falls back to the last feed when offline, and says so', async () => {
    const s = await run('fail', 'medium', { '/c/remeed-widget.json': JSON.stringify(feed) });
    expect(s.drawn).toEqual(expect.arrayContaining(['142', 'Hors ligne · maj il y a']));
    const none = await run({ status: 401, body: { error: 'unauthorized' } });
    expect(none.drawn).toEqual(['remeed', 'Hors ligne']);
  });

  it.each(['small', 'medium', 'large', 'accessoryCircular', 'accessoryRectangular'])('%s without glucose shows what there is to do, in the chosen order', async (family) => {
    const s = await run(ok(plain), family);
    expect(s.curves).toBe(0);
    expect(s.drawn.join()).not.toMatch(/mg\/dL|Pas de courbe|Lente/);
    if (family === 'accessoryCircular') expect(s.drawn).toEqual(['10', 'à faire']);
    else expect(s.drawn.findIndex((t) => t === 'Faire le point')).toBeLessThan(s.drawn.findIndex((t) => t.includes('Psychiatre')));
  });

  it('each widget can have its own subject, through its Parameter field', async () => {
    const r = await runWidget(code, { response: ok(feed), family: 'medium', token: 'tok', parameter: 'Stock' });
    const drawn = nodes(r.widget).flatMap((n) => (n.kind === 'text' ? [n.text!] : []));
    expect(drawn).toContain('Aiguilles 4 mm');
    expect(drawn.join()).not.toMatch(/142|Psychiatre/);
    const odd = await runWidget(code, { response: ok(feed), family: 'medium', token: 'tok', parameter: 'zzz' });
    expect(nodes(odd.widget).some((n) => n.text === '142')).toBe(true);
  });
});
