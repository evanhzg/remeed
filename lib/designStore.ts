import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { DESIGN_KEY, type Extra, type Look, lookOf, paintOf, parseSaved, planActive, type Saved, type Unlock, wornOf } from './look';
import type { PieceKind } from './pieces';
import { supabase } from './supabase';

// "remeed design" on this device: the chosen look, and the plan as last heard
// from the server. One plain key, read synchronously on the web so the first
// frame has the right look.

type State = Saved & {
  /** Being tried on the design page: drawn, never kept. */
  preview: { look: Look; extra: Extra } | null;
  /** May order with test cards, before the sale. */
  test: boolean;
  /** The last order can be taken back until then. */
  withdrawUntil: string | null;
};

export const useDesignStore = create<State>()(() => ({
  ...parseSaved(Platform.OS === 'web' ? globalThis.localStorage?.getItem(DESIGN_KEY) : null),
  preview: null,
  test: false,
  withdrawUntil: null,
}));
if (Platform.OS !== 'web') AsyncStorage.getItem(DESIGN_KEY).then((v) => useDesignStore.setState(parseSaved(v)));

async function save(patch: Partial<Saved>) {
  useDesignStore.setState(patch);
  const { look, extra, plan, selling, unlocked } = useDesignStore.getState();
  await AsyncStorage.setItem(DESIGN_KEY, JSON.stringify({ look, extra, plan, selling, unlocked } satisfies Saved));
}

export const saveLook = (look: Look) => save({ look });
/** Seasons, custom accent, tint. Given whole: what another version wrote is carried over. */
export const saveExtra = (extra: Extra) => save({ extra });
/** What meeds have opened, kept here so the first frame has the right look. */
export const saveUnlocked = (unlocked: Unlock[]) => save({ unlocked });
export const setPreview = (preview: State['preview']) => useDesignStore.setState({ preview });

/** The plan is running. */
export const useDesign = (): boolean => useDesignStore((s) => planActive(s.plan, Date.now()));
/** The look to draw now. */
export const useLook = (): Look => useDesignStore((s) => s.preview?.look ?? lookOf(s, Date.now()));
/** The colours to draw now (lib/look.ts `paintOf`). */
export const usePaint = (): string => useDesignStore((s) => paintOf(s, Date.now(), s.preview));

/** The piece opened with meeds to draw now, of one kind (lib/pieces.ts). */
export const useWorn = <K extends PieceKind>(kind: K) => useDesignStore((s) => wornOf(kind, s, Date.now(), s.preview));

const EVERY_MS = 15 * 60_000;
let asked = 0;

/** Asks the server, signed in only. Offline, what is known holds until its end date. */
export async function refreshDesign(force = false): Promise<void> {
  if (!force && Date.now() - asked < EVERY_MS) return;
  asked = Date.now();
  const { data, error } = await supabase.rpc('design_state');
  if (error || !data) return;
  const d = data as { active: boolean; until: string | null; selling: boolean; test?: boolean; withdraw_until?: string | null };
  useDesignStore.setState({ test: d.test === true, withdrawUntil: d.withdraw_until ?? null });
  await save({ plan: { active: d.active === true, until: d.until ?? null }, selling: d.selling === true });
}

/** Stripe's payment page for one year. */
export async function checkoutUrl(lang: 'fr' | 'en'): Promise<string> {
  const { data, error } = await supabase.functions.invoke('design', { body: { action: 'checkout', lang } });
  const url = (data as { url?: string } | null)?.url;
  // Only ever sends the person to Stripe.
  if (error || !url?.startsWith('https://checkout.stripe.com/')) throw error ?? new Error('checkout');
  return url;
}

/** Takes the last order back: refunded in full, its year removed. Answers when it was recorded. */
export async function withdraw(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('design', { body: { action: 'withdraw' } });
  const at = (data as { at?: string } | null)?.at;
  if (error || !at) throw error ?? new Error('withdraw');
  await refreshDesign(true);
  return at;
}
