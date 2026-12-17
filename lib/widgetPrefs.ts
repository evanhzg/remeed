// What the iPhone widget shows, and in which order. Pure: the choice is the synced
// record settings/widget, read by the server (supabase/functions/widget), so a
// change reaches the home screen without copying the script again.

export const BLOCKS = ['glucose', 'basal', 'pump', 'check', 'next', 'stock', 'steps'] as const;
export type Block = (typeof BLOCKS)[number];
export const LOOKS = ['auto', 'light', 'dark'] as const;
export type Look = (typeof LOOKS)[number];
export type WidgetPrefs = { /** Shown, in order; the others are not even sent to the phone. */ show: Block[]; look: Look; /** Titles of reminders and names of items stay out: 'Rendez-vous', 'Rappel'. */ discreet?: boolean };

/** These only mean something with diabetes. */
export const DIABETES_BLOCKS: readonly Block[] = ['glucose', 'basal', 'pump'];

/** Before any choice: what the widget has always shown, or the same without diabetes and with the check-in. */
export const defaultPrefs = (diabetes: boolean, checks = false): WidgetPrefs => ({
  show: diabetes ? ['glucose', 'basal', 'pump', 'next', 'stock', 'steps'] : [...(checks ? (['check'] as const) : []), 'next', 'stock', 'steps'],
  look: 'auto',
});

/** A valid choice from whatever was saved; null when there is none. An empty list is a choice too. */
export function cleanPrefs(raw: unknown): WidgetPrefs | null {
  const r = raw as Partial<WidgetPrefs> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.show)) return null;
  return {
    show: [...new Set(r.show.filter((b) => (BLOCKS as readonly unknown[]).includes(b)))],
    look: (LOOKS as readonly unknown[]).includes(r.look) ? r.look! : 'auto',
    ...(r.discreet === true ? { discreet: true } : {}),
  };
}
