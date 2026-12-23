// A side bubble of Today stretched over the whole screen as it opens (components/Drop.tsx). It never lets go
// of the edge: its head is pulled across, fat and round, then its root follows and all of it swells. Pure.

export const BUBBLE = { w: 32, h: 48 } as const;
/** Half of its height, which is also how round its end is. */
const R = BUBBLE.h / 2;
/** How far past the screen it goes, so that no corner of it shows. */
const PAST = 60;
const ROUND = 120;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const out = (v: number) => 1 - (1 - clamp(v)) ** 2;

type Size = { w: number; h: number; /** The bubble's middle. */ at: number };
/** Its tip, how long its round end is, and half its height at the edge and at the head, above and below. */
export type Stretch = { tip: number; end: number; root: [number, number]; head: [number, number] };

/** `t` 0 = the bubble, 1 = past every corner of the screen. */
export function stretchAt(t: number, { w, h, at }: Size): Stretch {
  // Pressed in a little first.
  const press = Math.sin(Math.PI * clamp(t / 0.12));
  const tip = BUBBLE.w - 5 * press + (0.74 * w - BUBBLE.w) * out((t - 0.06) / 0.5) + (0.26 * w + ROUND) * smooth((t - 0.42) / 0.58);
  const swell = smooth((t - 0.3) / 0.7) ** 1.2;
  const follow = smooth((t - 0.4) / 0.6);
  const fat = 40 * out((t - 0.06) / 0.42);
  const half = (room: number): [number, number] => [R + 3 * press + (room - R) * follow, R + 3 * press + fat + (room - R - 40) * swell];
  const [above, below] = [half(at + PAST), half(h - at + PAST)];
  return { tip, end: Math.min(above[1], below[1], ROUND), root: [above[0], below[0]], head: [above[1], below[1]] };
}

/** Its outline, as an SVG path. */
export function stretchPath(t: number, size: Size): string {
  const s = stretchAt(t, size);
  const neck = Math.max(1, s.tip - s.end);
  const alive = Math.sin(Math.PI * clamp(t));
  const wave = (x: number) => 5 * alive * smooth(x / 60) * Math.sin(x / 40 - t * 12);
  const side = (k: 0 | 1) =>
    Array.from({ length: 25 }, (_, i) => {
      const x = (i / 24) * neck;
      const half = s.root[k] + (s.head[k] - s.root[k]) * smooth(x / neck);
      return [x, size.at + (k ? half : -half) + wave(x)];
    });
  const round = Array.from({ length: 31 }, (_, i) => {
    const a = -Math.PI / 2 + ((i + 1) / 32) * Math.PI;
    return [neck + s.end * Math.cos(a), size.at + s.head[a > 0 ? 1 : 0] * Math.sin(a) + wave(neck)];
  });
  return `M${[...side(0), ...round, ...side(1).reverse()].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
}
