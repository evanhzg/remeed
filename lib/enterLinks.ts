/**
 * Enter on a row that opens a page. react-native-web leaves `role="link"` to the
 * browser, which only knows what to do with a real <a href>: a Pressable is a
 * div, so from the keyboard nothing happened. Listening once, on the way down
 * (react-native-web stops the event on the way up), covers every such row.
 */
type Key = Pick<KeyboardEvent, 'key' | 'repeat' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'defaultPrevented' | 'target'>;

export function opensLink(e: Key): boolean {
  if (e.key !== 'Enter' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return false;
  const el = e.target as Partial<HTMLElement> | null;
  return !!el && el.tagName !== 'A' && el.getAttribute?.('role') === 'link' && el.getAttribute('aria-disabled') !== 'true';
}

export function enterOpensLinks(doc: Document): void {
  doc.addEventListener('keydown', (e) => opensLink(e) && (e.target as HTMLElement).click(), true);
}
