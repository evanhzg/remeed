import { describe, expect, it } from 'vitest';
import { pushOnce } from './pushOnce';

/** push_log and the devices: each device's answers, run after run. */
function server(answers: Record<string, (boolean | 'throws')[]>) {
  const log = new Set<string>();
  const taken: string[] = [];
  const run = (loud: boolean) =>
    pushOnce(Object.keys(answers), loud, {
      claim: async () => !log.has('k') && !!log.add('k'),
      release: async () => void log.delete('k'),
      send: async (d) => {
        const a = answers[d].shift() ?? true;
        if (a === 'throws') throw new Error('x');
        if (a) taken.push(d);
        return a;
      },
    });
  return { log, taken, run };
}

describe('a call for help', () => {
  it('that no device took is tried again by the next run, until one takes it, then never more', async () => {
    const s = server({ a: [false, 'throws', true], b: [false, false, false] });
    expect(await s.run(true)).toBe(0);
    expect(await s.run(true)).toBe(0);
    expect(await s.run(true)).toBe(1);
    expect(await s.run(true)).toBe(0);
    expect(s.taken).toEqual(['a']);
  });
  it('that one device took is not sent again for the other', async () => {
    const s = server({ a: [true], b: [false] });
    expect(await s.run(true)).toBe(1);
    expect(await s.run(true)).toBe(0);
    expect(s.taken).toEqual(['a']);
  });
  it('a device that hangs counts as not taken; if it did take it after all, nothing more is sent', async () => {
    let answer: (ok: boolean) => void = () => undefined;
    const log = new Set<string>();
    const on = { claim: async () => !log.has('k') && !!log.add('k'), release: async () => void log.delete('k'), send: () => new Promise<boolean>((r) => (answer = r)) };
    expect(await pushOnce(['a'], true, on, 5)).toBe(0);
    expect(log.size).toBe(0);
    answer(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(await pushOnce(['a'], true, on, 5)).toBe(0);
    expect(log.size).toBe(1);
  });
  it('two runs at the same time send it once', async () => {
    const s = server({ a: [] });
    await Promise.all([s.run(true), s.run(true)]);
    expect(s.taken).toEqual(['a']);
  });
});

it('any other notification keeps its key, as before: tried once', async () => {
  const s = server({ a: [false] });
  expect(await s.run(false)).toBe(0);
  expect(await s.run(false)).toBe(0);
  expect(s.taken).toEqual([]);
});
