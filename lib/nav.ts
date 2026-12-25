// Which tab a screen belongs to, so the tab bar stays highlighted on pushed
// screens and a deep link's back button lands in the right place.

export const TAB_PATHS = ['/', '/stock', '/plan', '/follow', '/objectives', '/groceries'] as const;
export type TabPath = (typeof TAB_PATHS)[number];

export const isTabPath = (path: string): path is TabPath => (TAB_PATHS as readonly string[]).includes(path);

/** True modals (quick-add forms, editors, the set-up), the look back and a workout under way: they cover the tab bar. */
export const isModalPath = (path: string) => ['/add', '/log', '/check', '/reminder', '/welcome', '/consent', '/wrapped'].includes(path) || path.startsWith('/lists/play/');

/** The bar before the person chooses. */
export const DEFAULT_BAR: readonly TabPath[] = ['/', '/stock', '/plan', '/follow'];

/**
 * The tab a path belongs to, among the ones on the bar `bar`. Screens that
 * belong to no tab (settings, the circle, invitations) keep `last`, the tab
 * they were opened from. A section left off the bar falls back to its
 * parent (a goal → Plan) or else to `last`.
 */
export function sectionOf(path: string, last: TabPath = '/', bar: readonly TabPath[] = DEFAULT_BAR): TabPath {
  if (isTabPath(path)) return path;
  const pick = (...candidates: TabPath[]): TabPath => candidates.find((c) => bar.includes(c)) ?? last;
  const [, first, second = ''] = path.split('/');
  if (first === 'item' || first === 'pouch') return pick('/stock');
  if (first === 'lists') return pick('/groceries', '/plan');
  if (first === 'goals') return pick('/objectives', '/plan');
  if (first === 'meals' || first === 'diabetes-settings' || first === 'questionnaire' || first === 'support' || first === 'report' || first === 'glucose-report' || first === 'visits' || first === 'prescriptions' || first === 'prescription') return pick('/follow');
  // /thread/<kind:id>: the discussed element's section.
  if (first === 'thread') {
    if (/^item(:|%3a)/i.test(second)) return pick('/stock');
    if (/^goal(:|%3a)/i.test(second)) return pick('/objectives', '/plan');
    return pick('/groceries', '/plan');
  }
  return last;
}

/**
 * The tab a screen really is part of, to be said as selected. Settings, the circle and the other
 * screens of no section keep a tab lit (`sectionOf`), and none of them is that tab.
 */
export function tabOf(path: string, bar: readonly TabPath[] = DEFAULT_BAR): TabPath | null {
  const a = sectionOf(path, bar[0], bar);
  const b = sectionOf(path, bar[bar.length - 1], bar);
  return a === b ? a : null;
}

/**
 * Without an account: Plan (lists, goals, reminders) and Stock, with what they open, the glucose and meal log
 * (Suivi, kept on the phone only), Réglages, the circle (which asks to sign in) and the pages readable before anything. */
const GUEST = ['stock', 'plan', 'follow', 'log', 'meals', 'diabetes-settings', 'objectives', 'groceries', 'item', 'lists', 'goals', 'reminder', 'add', 'due', 'settings', 'legal', 'consent', 'join', 'connect', 'meedling', 'welcome', 'design', 'circle', 'auth', 'prescriptions', 'prescription', 'visit', 'visits', 'emergency', 'sources', 'sick', 'travel', 'costs', 'wrapped', 'pouch', 'meeds'];
export const guestMay = (path: string) => GUEST.includes(path.split('/')[1] ?? '');
