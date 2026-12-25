// Who saw what (public.share_views): its words, and the little date math.
import type { Scope } from './circle';
import { dateLocale, isFr, HM } from './i18n';

// The French words take a French region's dates, whatever the app's language is set to.
const frLocale = isFr ? dateLocale : 'fr-FR';

export type SeenRow = { member_id: string; scope: Scope; seen_at: string };

/** One person's last opening per scope still shared with them, and the latest of them. */
export function lastSeen(rows: SeenRow[], member: string, scopes: Scope[]): { at: Partial<Record<Scope, string>>; latest: string | null } {
  const at: Partial<Record<Scope, string>> = {};
  let latest: string | null = null;
  for (const r of rows) {
    if (r.member_id !== member || !scopes.includes(r.scope)) continue;
    at[r.scope] = r.seen_at;
    if (!latest || Date.parse(r.seen_at) > Date.parse(latest)) latest = r.seen_at;
  }
  return { at, latest };
}

/** "today at 14:10", "yesterday at 09:00", "on 3 December at 18:30", on this device's calendar. */
function when(iso: string, now: Date, locale: string, w: { today: string; yesterday: string; on: (day: string) => string; at: (day: string, time: string) => string }) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(locale, locale.startsWith('fr') ? { hour: '2-digit', minute: '2-digit' } : HM);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const day =
    d.toDateString() === now.toDateString()
      ? w.today
      : d.toDateString() === yesterday.toDateString()
        ? w.yesterday
        : w.on(d.toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }));
  return w.at(day, time);
}

const enDays = { today: 'today', yesterday: 'yesterday', on: (day: string) => `on ${day}`, at: (day: string, time: string) => `${day} at ${time}` };
const frDays = { today: "aujourd'hui", yesterday: 'hier', on: (day: string) => `le ${day}`, at: (day: string, time: string) => `${day} à ${time}` };

const en = {
  /** On the member's side, above the owner's space. */
  told: (owner: string): string => `${owner} can see when you open their space.`,
  never: 'Not opened yet',
  seen: (iso: string, now = new Date()): string => `Seen ${when(iso, now, dateLocale, enDays)}`,
  scope: (label: string, iso: string | undefined, now = new Date()): string => `${label}: ${iso ? when(iso, now, dateLocale, enDays) : 'not opened yet'}`,
};

const fr: typeof en = {
  told: (owner) => `${owner} voit quand vous ouvrez son espace.`,
  never: 'Pas encore ouvert',
  seen: (iso, now = new Date()) => `Vu ${when(iso, now, frLocale, frDays)}`,
  scope: (label, iso, now = new Date()) => `${label} : ${iso ? when(iso, now, frLocale, frDays) : 'pas encore ouvert'}`,
};

export const seenWords = { en, fr };
export const tseen = isFr ? fr : en;
