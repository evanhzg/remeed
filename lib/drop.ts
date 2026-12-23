// The drop a side bubble of Today becomes as it opens over the whole screen (components/Drop.tsx):
// a wave that swells from the left edge at the bubble's height, then takes the rest with it. Pure.

export const BUBBLE = { w: 32, h: 48 } as const;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};

/** How far from the left edge the drop reaches at height `y`: `t` 0 = the bubble, 1 = the whole screen. `at`: the bubble's middle. */
export function frontAt(y: number, t: number, w: number, h: number, at: number): number {
  // Drawn in a little before it lets go.
  const rest = BUBBLE.w * (1 - 0.4 * Math.sin(Math.PI * clamp(t / 0.12)));
  const bump = rest + (0.72 * w - rest) * smooth((t - 0.05) / 0.45) * (1 - 0.7 * smooth((t - 0.55) / 0.45));
  // A fat drop first, then the whole height.
  const spread = BUBBLE.h * 0.4 + h * 0.14 * smooth((t - 0.04) / 0.32) + h * 0.45 * smooth((t - 0.38) / 0.5);
  const side = (w + 60) * smooth((t - 0.34) / 0.66);
  const ripple = 10 * Math.sin(Math.PI * clamp(t)) * Math.sin(y / 58 + t * 9) * smooth((t - 0.3) / 0.2);
  const u = (y - at) / spread;
  return Math.max(0, side + bump * Math.exp(-u * u) + ripple);
}

/** Its outline, as an SVG path. */
export function dropPath(t: number, w: number, h: number, at: number): string {
  const step = h / 40;
  const pts = Array.from({ length: 43 }, (_, i) => {
    const y = (i - 1) * step;
    return [frontAt(y, t, w, h, at), y] as const;
  });
  const n = (v: number) => v.toFixed(1);
  const curve = pts.slice(1, -1).map(([x, y], i) => `Q${n(x)} ${n(y)} ${n((x + pts[i + 2][0]) / 2)} ${n((y + pts[i + 2][1]) / 2)}`);
  return `M0 ${n(pts[0][1])}L${n(pts[0][0])} ${n(pts[0][1])}${curve.join('')}L0 ${n(pts[42][1])}Z`;
}

/** Droplets that spring ahead of it and are caught up. */
export function droplets(t: number, w: number, h: number, at: number): { x: number; y: number; r: number }[] {
  return [
    { dy: -110, r: 10, lead: 46, from: 0.1, to: 0.46 },
    { dy: 60, r: 14, lead: 58, from: 0.14, to: 0.54 },
    { dy: 130, r: 7, lead: 40, from: 0.2, to: 0.58 },
  ].flatMap((d) => {
    const k = (t - d.from) / (d.to - d.from);
    if (k <= 0 || k >= 1) return [];
    const s = Math.sin(Math.PI * k);
    const y = at + d.dy * (1 + k);
    return [{ x: frontAt(y, t, w, h, at) + d.lead * s, y, r: d.r * s }];
  });
}
