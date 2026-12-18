import { cleanTabs, isNavId, type NavId, PRIORITY_TOPICS, type Topic } from './navPrefs';
import type { ThemePref } from './prefs';
import { isStockSort, type StockSort } from './stockView';

/**
 * The person's choices, kept with the account (the synced record settings/prefs), so a
 * new phone or a computer gets them on signing in: the bar, the topics, how Stock shows,
 * the theme, capitals in lists, and whether the end of the set-up (topics, bar) was done.
 */
export type AccountPrefs = {
  tabs: NavId[];
  topics: Topic[];
  stockList: boolean;
  stockSort: StockSort;
  setupDone: boolean;
  theme: ThemePref;
  capitalize: boolean;
};

/** What was saved, made valid; null when it isn't a record of choices. */
export function cleanAccountPrefs(raw: unknown): AccountPrefs | null {
  const r = raw as Partial<AccountPrefs> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.tabs)) return null;
  return {
    tabs: cleanTabs(r.tabs.filter(isNavId)),
    topics: Array.isArray(r.topics) ? r.topics.filter((t): t is Topic => (PRIORITY_TOPICS as readonly unknown[]).includes(t)) : [],
    stockList: r.stockList === true,
    stockSort: isStockSort(r.stockSort) ? r.stockSort : 'urgency',
    setupDone: r.setupDone === true,
    theme: r.theme === 'dark' || r.theme === 'auto' ? r.theme : 'light',
    capitalize: r.capitalize !== false,
  };
}

