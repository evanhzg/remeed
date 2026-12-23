// A page in parts, moved sideways by a finger: when it is a swipe, how far the page goes with it, and which part it opens. Pure.

/** Closer to the side of the screen than this, the gesture is the phone's own "back". */
export const EDGE = 22;
/** Held longer than this before moving, the finger is dragging something. */
export const HOLD_MS = 300;
const START = 10;

/** What a finger that went that far is doing; undefined while it can't be told. */
export function wayOf(dx: number, dy: number): 'side' | 'other' | undefined {
  if (Math.abs(dx) > START && Math.abs(dx) > 1.6 * Math.abs(dy)) return 'side';
  return Math.hypot(dx, dy) > START ? 'other' : undefined;
}

/** How far the page follows: with the finger, and stiffly where there is nothing more. */
export const followed = (dx: number, at: number, count: number): number => ((dx > 0 && at === 0) || (dx < 0 && at === count - 1) ? dx * 0.22 : dx);

/** The part to open once let go: pulled far enough, or flicked. */
export function openedBy(dx: number, ms: number, width: number, at: number, count: number): number {
  const far = Math.abs(dx) > width * 0.24 || (Math.abs(dx) > 28 && Math.abs(dx) / Math.max(1, ms) > 0.45);
  const to = far ? at + (dx < 0 ? 1 : -1) : at;
  return to < 0 || to >= count ? at : to;
}
