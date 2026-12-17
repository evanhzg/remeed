// Where the on-screen keyboard is, on the web. Pure, unit-tested.

/** Smaller gaps are a page still settling or a browser bar moving, not a keyboard (an iPad's shortcut bar is about 55 px). */
export const MIN_KEYBOARD = 50;

/** Height the keyboard covers, from the page's height and what is really visible of it. */
export function keyboardInset(pageHeight: number, vv: { height: number; offsetTop: number; scale: number }): number {
  // Pinch zoom also shrinks the visual viewport; that is not a keyboard.
  if (vv.scale > 1.01) return 0;
  const hidden = Math.round(pageHeight - vv.height - vv.offsetTop);
  return hidden >= MIN_KEYBOARD ? hidden : 0;
}

/** How far up a pinned footer sits: on the keyboard, or on the tab bar; never under either. */
export const footerLift = (keyboard: number, bar: number) => Math.max(keyboard, bar);
