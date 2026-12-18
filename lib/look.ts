// The app's looks ("remeed design"): colours, titles, corners, background. Pure
// and read before anything draws: constants/theme.ts takes titles and corners
// from it at launch, so those two change with a reload, the colours at once.

export const COLORS = ['encre', 'lagon', 'prune', 'argile', 'graphite'] as const;
export const TITLES = ['ronds', 'sobres', 'machine'] as const;
export const CORNERS = ['doux', 'nets'] as const;
export const GROUNDS = ['points', 'uni'] as const;
export type Look = { colors: (typeof COLORS)[number]; titles: (typeof TITLES)[number]; corners: (typeof CORNERS)[number]; ground: (typeof GROUNDS)[number] };

export const DEFAULT_LOOK: Look = { colors: 'encre', titles: 'ronds', corners: 'doux', ground: 'points' };

/** A valid look from whatever was saved; null when there is none. */
export function cleanLook(raw: unknown): Look | null {
  const r = raw as Partial<Look> | null;
  if (!r || typeof r !== 'object') return null;
  const one = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);
  return {
    colors: one(COLORS, r.colors, DEFAULT_LOOK.colors),
    titles: one(TITLES, r.titles, DEFAULT_LOOK.titles),
    corners: one(CORNERS, r.corners, DEFAULT_LOOK.corners),
    ground: one(GROUNDS, r.ground, DEFAULT_LOOK.ground),
  };
}

/** The plan as last heard from the server. `until` null: no end. */
export type Plan = { active: boolean; until: string | null };

/** Still running now? What the server said holds offline until its end date. */
export const planActive = (p: Plan | null | undefined, now: number): boolean => !!p?.active && (p.until === null || Date.parse(p.until) > now);

/** What is kept on the device, in one plain key read at launch. */
export type Saved = { look: Look | null; plan: Plan | null; selling: boolean; /** Colour sets opened with meeds (lib/meeds.ts). */ unlocked?: Unlock[] };
export type Unlock = { colors: Look['colors']; until: string };
export const DESIGN_KEY = 'remeed-design';

export function parseSaved(text: string | null | undefined): Saved {
  try {
    const r = JSON.parse(text ?? 'null') as Partial<Saved> | null;
    const p = r?.plan;
    const plan = p && typeof p.active === 'boolean' && (p.until === null || (typeof p.until === 'string' && !Number.isNaN(Date.parse(p.until)))) ? { active: p.active, until: p.until } : null;
    const unlocked = (Array.isArray(r?.unlocked) ? r.unlocked : []).filter((u) => u && COLORS.includes(u.colors) && !Number.isNaN(Date.parse(u.until)));
    return { look: cleanLook(r?.look), plan, selling: r?.selling === true, unlocked };
  } catch {
    return { look: null, plan: null, selling: false, unlocked: [] };
  }
}

/** Opened with meeds and still running? */
export const isUnlocked = (s: Saved, colors: Look['colors'], now: number): boolean => !!s.unlocked?.some((u) => u.colors === colors && Date.parse(u.until) > now);

/** The look to draw: the chosen one while the plan runs or its colours are open, else the app's own. */
export const lookOf = (s: Saved, now: number): Look => (planActive(s.plan, now) || (s.look && isUnlocked(s, s.look.colors, now)) ? (s.look ?? DEFAULT_LOOK) : DEFAULT_LOOK);
