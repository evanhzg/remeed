// Where a first visit was heading: the welcome tour goes there when it ends.
// Kept for the tab (a provider's sign-in page reloads the app on the way).

const KEY = 'remeed-entry';
let kept: string | null = null;
const store = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage);

/** The path and its query. A dynamic segment is also listed among the params: not repeated. */
export function entryHref(path: string, params: Record<string, string | string[] | undefined>): string {
  const segments = path.split('/').map((s) => decodeURIComponent(s));
  const query = Object.entries(params)
    .filter((e): e is [string, string] => typeof e[1] === 'string' && !segments.includes(e[1]))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return query ? `${path}?${query}` : path;
}

export function keepEntry(href: string) {
  // Home is where the tour ends anyway; `//` would leave the app.
  if (href === '/' || !href.startsWith('/') || href.startsWith('//')) return;
  kept = href;
  store()?.setItem(KEY, href);
}

/** The kept address, once. */
export function takeEntry(): string | null {
  const href = kept ?? store()?.getItem(KEY) ?? null;
  kept = null;
  store()?.removeItem(KEY);
  return href;
}
