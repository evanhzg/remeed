// Which tab a screen belongs to, so the tab bar stays highlighted on pushed
// screens and a deep link's back button lands in the right place.

export const TAB_PATHS = ['/', '/stock', '/plan', '/follow'] as const;
export type TabPath = (typeof TAB_PATHS)[number];

export const isTabPath = (path: string): path is TabPath => (TAB_PATHS as readonly string[]).includes(path);

/** True modals (quick-add forms, editors): they cover the tab bar. */
export const isModalPath = (path: string) => ['/add', '/log', '/reminder'].includes(path);

/**
 * The tab a path belongs to. Screens that belong to no tab (settings, the
 * circle, invitations) keep `last`, the tab they were opened from.
 */
export function sectionOf(path: string, last: TabPath = '/'): TabPath {
  if (isTabPath(path)) return path;
  const [, first, second = ''] = path.split('/');
  if (first === 'item') return '/stock';
  if (first === 'lists' || first === 'goals') return '/plan';
  if (first === 'meals' || first === 'diabetes-settings') return '/follow';
  // /thread/<kind:id>: the discussed element's section.
  if (first === 'thread') return /^item(:|%3a)/i.test(second) ? '/stock' : '/plan';
  return last;
}
