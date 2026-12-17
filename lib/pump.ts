// Whether the person is on an insulin pump, and the names that go with it:
// what a pen user calls "lente", a pump user calls "basale". Pure; shared with
// the push and widget functions.
import type { Entry, Settings } from './diabetes';
import { typeOf } from './itemTypes';
import type { Item } from './predict';

export type PumpFacts = {
  settings?: Partial<Settings>;
  entries?: Pick<Entry, 'source'>[];
  items?: Pick<Item, 'type' | 'name' | 'icon'>[];
  /** The sensor/pump status record; Dexcom and FreeStyle name their provider, CareLink (a pump) doesn't. */
  carelink?: { provider?: string } | null;
};

/** The choice made in the diabetes settings, else what the data says: CareLink, pump entries, infusion sets in stock. */
export function usesPump({ settings, entries, items, carelink }: PumpFacts): boolean {
  if (settings?.therapy) return settings.therapy === 'pump';
  if (carelink && !carelink.provider) return true;
  return !!entries?.some((e) => e.source === 'pump') || !!items?.some((i) => typeOf(i) === 'pumpSite');
}

/** Names of the long-acting reminder this app gave it itself: shown the pump way on a pump. */
const PEN_TITLE = 'Insuline lente';
export const basalTitle = (title: string, pump: boolean) => (pump && title.trim() === PEN_TITLE ? 'Insuline basale' : title);
