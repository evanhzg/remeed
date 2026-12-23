// How a page flows around the side bubbles of Today (components/useFlow.ts): a liquid edge that the
// cards take, and how far what they hold steps aside. Pure; distances in px from the left edge.

import { BUBBLE } from './drop';

/** Between a bubble and the edge that goes around it, then from that edge to a word. */
const GAP = 6;
export const PAD = 8;
/** The furthest the edge reaches, in front of a bubble. */
export const REACH = BUBBLE.w + GAP;
/** How far above and below a bubble the edge starts to bend. */
const SOFT = 34;
const FAR = 64;

/** Where the edge is at height `y`, for bubbles whose middles are at `mids`: one wave per bubble, melted together. */
export function edgeAt(y: number, mids: readonly number[]): number {
  let sum = 0;
  for (const m of mids) sum += (REACH * Math.exp(-((Math.abs(y - m) / SOFT) ** 4))) ** 4;
  const x = sum ** 0.25;
  return x < 0.3 ? 0 : x;
}

export type Edge = { from: number; to: number; /** One value per px. */ x: number[] };
export function edgeOf(mids: readonly number[]): Edge {
  if (!mids.length) return { from: 0, to: 0, x: [] };
  const from = Math.floor(Math.min(...mids) - FAR);
  const to = Math.ceil(Math.max(...mids) + FAR);
  return { from, to, x: Array.from({ length: to - from + 1 }, (_, i) => edgeAt(from + i, mids)) };
}

/** The furthest the edge reaches between two heights. */
export function reachIn(e: Edge, top: number, bottom: number): number {
  let max = 0;
  for (let y = Math.max(e.from, Math.floor(top)); y <= Math.min(e.to, Math.ceil(bottom)); y++) max = Math.max(max, e.x[y - e.from]);
  return max;
}

const line = (e: Edge) => e.x.flatMap((x, i) => (i % 3 && i !== e.x.length - 1 ? [] : [`${x.toFixed(1)} ${e.from + i}`])).join('L');
/** The edge as a line, and all that is to its right. */
export const edgeLine = (e: Edge) => `M${line(e)}`;
export const pageShape = (e: Edge) => `M0 -9999L0 ${e.from}L${line(e)}L0 ${e.to}L0 9999L9999 9999L9999 -9999Z`;

/** Something on the page: what it draws goes from `left` to `right`, and it may not pass `limit`. */
export type Extent = { left: number; right: number; limit: number };
/** Moved so that its left is `push` further: it slides as far as there is room, then is squeezed. `shift` applies after `scale`, made from its right. */
export function stepAside(b: Extent, push: number): { shift: number; scale: number } {
  const shift = push > 0 ? Math.max(0, Math.min(push, b.limit - b.right)) : push;
  const width = b.right - b.left;
  return { shift, scale: width > 0 ? Math.max(0.7, (width - (push - shift)) / width) : 1 };
}

/** One step of the spring that carries it: quick, and a little past its place. */
export function spring(at: number, speed: number, to: number, dt: number): [number, number] {
  const v = speed + (-520 * (at - to) - 25 * speed) * dt;
  return [at + v * dt, v];
}
