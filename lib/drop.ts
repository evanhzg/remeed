// The drop a side bubble of Today becomes as it opens over the whole screen (components/Drop.tsx): the
// bubble itself lets go of the edge, still held by a neck, and swells until it covers everything. Pure.

export const BUBBLE = { w: 32, h: 48 } as const;
/** The bubble is the part of a disc that is past the edge: its radius, and its middle. */
const DISC = BUBBLE.h / 2;
const DISC_X = BUBBLE.w - DISC;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const out = (v: number) => 1 - (1 - clamp(v)) ** 2;

type Size = { w: number; h: number; /** The bubble's middle. */ at: number };

/** The body of the drop: its middle and its radius. `t` 0 = the bubble, 1 = past every corner. */
export function bodyAt(t: number, { w, h, at }: Size): { x: number; y: number; r: number } {
  const go = out((t - 0.04) / 0.6);
  const end = { x: w * 0.5, y: at + (h * 0.5 - at) * 0.6 };
  const far = Math.hypot(w - end.x, Math.max(end.y, h - end.y)) + 40;
  // Drawn in a little as it is pressed, then a fat drop, then all of it.
  const press = 1 - 0.14 * Math.sin(Math.PI * clamp(t / 0.1));
  const r = DISC * press + 46 * out((t - 0.05) / 0.4) + (far - DISC - 46) * smooth((t - 0.26) / 0.74) ** 1.25;
  return { x: DISC_X + (end.x - DISC_X) * go, y: at + (end.y - at) * go, r };
}

/** How far its skin is from its middle, in the direction `angle`. */
export function skinAt(angle: number, t: number, size: Size): number {
  const b = bodyAt(t, size);
  const alive = Math.sin(Math.PI * clamp(t));
  const wobble = 1 + alive * (0.05 * Math.sin(3 * angle + t * 11) + 0.035 * Math.sin(2 * angle - t * 8));
  const back = Math.hypot(b.x - DISC_X, b.y - size.at);
  // The neck: a lobe that still reaches the place it came from, until the body is that big.
  const neck = Math.max(0, back + DISC * 0.8 - b.r);
  if (!neck || back < 1) return b.r * wobble;
  const to = Math.atan2(size.at - b.y, DISC_X - b.x);
  const off = Math.atan2(Math.sin(angle - to), Math.cos(angle - to));
  return b.r * wobble + neck * Math.exp(-((off / Math.max(0.17, 19 / back)) ** 2));
}

const POINTS = 72;
/** Its outline, as an SVG path. `part`: the same shape, smaller around its middle. */
export function dropPath(t: number, size: Size, part = 1): string {
  const { x, y } = bodyAt(t, size);
  const pts = Array.from({ length: POINTS }, (_, i) => {
    const a = (i / POINTS) * 2 * Math.PI;
    const r = skinAt(a, t, size) * part;
    return [x + r * Math.cos(a), y + r * Math.sin(a)] as const;
  });
  const n = (v: number) => v.toFixed(1);
  const mid = (i: number) => {
    const [a, b] = [pts[i % POINTS], pts[(i + 1) % POINTS]];
    return `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  };
  return `M${mid(0)}${pts.map((_, i) => `Q${n(pts[(i + 1) % POINTS][0])} ${n(pts[(i + 1) % POINTS][1])} ${mid(i + 1)}`).join('')}Z`;
}

/** Droplets that spring out of it and are caught up. */
export function droplets(t: number, size: Size): { x: number; y: number; r: number }[] {
  const b = bodyAt(t, size);
  return [
    { angle: -0.75, r: 9, lead: 34, from: 0.14, to: 0.46 },
    { angle: 0.35, r: 13, lead: 42, from: 0.18, to: 0.54 },
    { angle: 1.15, r: 7, lead: 30, from: 0.24, to: 0.58 },
  ].flatMap((d) => {
    const k = (t - d.from) / (d.to - d.from);
    if (k <= 0 || k >= 1) return [];
    const s = Math.sin(Math.PI * k);
    const far = skinAt(d.angle, t, size) + d.lead * s;
    return [{ x: b.x + far * Math.cos(d.angle), y: b.y + far * Math.sin(d.angle), r: d.r * s }];
  });
}
