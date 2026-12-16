import { describe, expect, it } from 'vitest';
import { widgetScript } from './widgetScript';

// A tiny stand-in for Scriptable's API: enough to run the script and see what it draws.
function scriptable(response: { status: number; body: unknown } | 'fail', family: string, cache: Record<string, string> = {}) {
  const drawn: string[] = [];
  let widget: unknown;
  const stack = (): Record<string, unknown> => {
    const s: Record<string, unknown> = {
      addText: (t: string) => (drawn.push(t), {}),
      addDate: (d: Date) => (drawn.push(`date:${d.toISOString()}`), { applyRelativeStyle() {} }),
      addStack: () => stack(),
      addSpacer() {},
      centerAlignContent() {},
      layoutVertically() {},
      setPadding() {},
    };
    return s;
  };
  class Request {
    headers: Record<string, string> = {};
    response = { statusCode: 0 };
    constructor(public url: string) {}
    async loadJSON() {
      if (response === 'fail') throw new Error('offline');
      expect(this.headers['x-widget-token']).toBe('tok');
      this.response.statusCode = response.status;
      return response.body;
    }
  }
  const color = () => ({});
  const env = {
    Request,
    FileManager: {
      local: () => ({
        cacheDirectory: () => '/c',
        joinPath: (a: string, b: string) => `${a}/${b}`,
        fileExists: (p: string) => p in cache,
        readString: (p: string) => cache[p],
        writeString: (p: string, s: string) => (cache[p] = s),
      }),
    },
    Color: Object.assign(function () {}, { dynamic: color }),
    Font: { boldRoundedSystemFont: color, semiboldMonospacedSystemFont: color, systemFont: color },
    Size: function () {},
    ListWidget: function (this: Record<string, unknown>) {
      Object.assign(this, stack());
    },
    config: { runsInWidget: true, widgetFamily: family },
    Script: { setWidget: (w: unknown) => (widget = w), complete() {} },
  };
  return { env, drawn, cache, widget: () => widget };
}

async function run(response: Parameters<typeof scriptable>[0], family = 'medium', cache?: Record<string, string>) {
  const s = scriptable(response, family, cache);
  const code = widgetScript({ feedUrl: 'https://x/functions/v1/widget', token: 'tok', appUrl: 'https://tools.evanhz.fr/remeed/', lang: 'fr' });
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  await new AsyncFunction(...Object.keys(s.env), code)(...Object.values(s.env));
  return s;
}

const feed = {
  v: 1,
  at: '2026-12-16T17:00:00.000Z',
  lang: 'fr',
  glucose: { text: '142', unit: 'mg/dL', arrow: '↗', range: 'in', minutes: 4, sensor: true },
  basal: { done: false, due: '21:00' },
  next: [{ title: 'Psychiatre · Dr X', when: 'Demain 14:30', late: false }],
  stock: [{ name: 'Aiguilles', text: 'épuisé', now: true }],
  pump: { reservoir: 120, battery: 80, stale: false },
};

describe('widget script', () => {
  it('draws the medium widget from the feed and caches it', async () => {
    const s = await run({ status: 200, body: feed });
    expect(s.drawn).toEqual(
      expect.arrayContaining(['142', '↗', 'Lente 21:00', 'Pompe 120 U · 80 %', 'Demain 14:30', 'Psychiatre · Dr X', 'épuisé', 'Aiguilles']),
    );
    expect(s.drawn).toContain('date:2026-12-16T16:56:00.000Z');
    expect(s.widget()).toBeTruthy();
    expect(JSON.parse(s.cache['/c/remeed-widget.json'])).toEqual(feed);
  });

  it('draws the small widget', async () => {
    const s = await run({ status: 200, body: { ...feed, basal: { done: true } } }, 'small');
    expect(s.drawn).toEqual(expect.arrayContaining(['142', 'Lente ✓', 'Demain 14:30 · Psychiatre · Dr X']));
  });

  it('falls back to the last feed when offline, and says so', async () => {
    const s = await run('fail', 'medium', { '/c/remeed-widget.json': JSON.stringify(feed) });
    expect(s.drawn).toEqual(expect.arrayContaining(['142', 'Hors ligne · données anciennes']));
    const empty = await run({ status: 401, body: { error: 'unauthorized' } });
    expect(empty.drawn).toEqual(['remeed', 'Hors ligne']);
  });
});
