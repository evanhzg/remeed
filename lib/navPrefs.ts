// Which sections the person pins to the navigation bar, and what matters to
// them. Pure helpers here; the persisted store is in navPrefsStore.ts.

export const NAV_IDS = ['today', 'stock', 'plan', 'follow', 'goals', 'groceries'] as const;
export type NavId = (typeof NAV_IDS)[number];

export const NAV_SLOTS = 4;
export const DEFAULT_TABS: NavId[] = ['today', 'stock', 'plan', 'follow'];

/** Where each section lives. */
export const NAV_HREF: Record<NavId, '/' | '/stock' | '/plan' | '/follow' | '/objectives' | '/groceries'> = {
  today: '/',
  stock: '/stock',
  plan: '/plan',
  follow: '/follow',
  goals: '/objectives',
  groceries: '/groceries',
};

export const isNavId = (v: unknown): v is NavId => (NAV_IDS as readonly unknown[]).includes(v);

/**
 * A valid bar from whatever was saved: known sections only, no repeats, at
 * most NAV_SLOTS; a short or empty list is completed from the defaults.
 */
export function cleanTabs(raw: unknown): NavId[] {
  const out: NavId[] = [];
  if (Array.isArray(raw)) for (const v of raw) if (isNavId(v) && !out.includes(v) && out.length < NAV_SLOTS) out.push(v);
  for (const d of DEFAULT_TABS) if (out.length < NAV_SLOTS && !out.includes(d)) out.push(d);
  for (const d of NAV_IDS) if (out.length < NAV_SLOTS && !out.includes(d)) out.push(d);
  return out;
}

/** Put `id` in slot `slot`; if it was in another slot, the two swap, so no section is lost or doubled. */
export function setSlot(tabs: NavId[], slot: number, id: NavId): NavId[] {
  const next = cleanTabs(tabs);
  const from = next.indexOf(id);
  if (from === slot) return next;
  if (from >= 0) next[from] = next[slot];
  next[slot] = id;
  return next;
}

export const PRIORITY_TOPICS = ['diabetes', 'health', 'stock', 'groceries', 'goals', 'reminders', 'meals'] as const;
export type Topic = (typeof PRIORITY_TOPICS)[number];

const TOPIC_TAB: Record<Topic, NavId> = { diabetes: 'follow', health: 'follow', stock: 'stock', groceries: 'groceries', goals: 'goals', reminders: 'plan', meals: 'follow' };

/**
 * A bar for the topics the person picked, in the order they picked them:
 * "Aujourd'hui" stays first, then the matching sections, then the defaults.
 */
export function suggestTabs(topics: Topic[]): NavId[] {
  const out: NavId[] = ['today'];
  for (const t of topics) {
    const id = TOPIC_TAB[t];
    if (id && !out.includes(id) && out.length < NAV_SLOTS) out.push(id);
  }
  return cleanTabs(out);
}

/** Sections left off the bar: they stay reachable from Réglages. */
export const hiddenTabs = (tabs: NavId[]): NavId[] => NAV_IDS.filter((id) => !tabs.includes(id));
