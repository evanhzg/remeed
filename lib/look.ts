// The app's looks ("remeed design"): colours, titles, corners, background. Pure
// and read before anything draws: constants/theme.ts takes titles and corners
// from it at launch, so those two change with a reload, the colours at once.

import { allowedHue } from './accent';
import { PIECE_KINDS, type PieceKind, pieceOf } from './pieces';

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

/* ---------- Seasons, the custom accent, the tint (settings/look-extra) ---------- */

export const SEASONS = ['printemps', 'ete', 'automne', 'hiver'] as const;
export type Season = (typeof SEASONS)[number];
/** 'auto': the calendar's season, "au fil des saisons". */
export type SeasonChoice = Season | 'auto';

/**
 * Kept apart from the look, so an older version of the app, which rewrites the
 * look with the four fields it knows, leaves these alone. Held exactly as saved:
 * what this version can't read is kept for the one that can.
 */
export type Extra = { season?: unknown; accent?: unknown; rangeTint?: unknown; /** Pieces opened with meeds and in use (lib/pieces.ts). */ motif?: unknown; halo?: unknown; mark?: unknown; /** Today's blocks shown as a line (lib/todayLayout.ts). */ todayLines?: unknown; [later: string]: unknown };

export const cleanExtra = (raw: unknown): Extra | null => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Extra) : null);
export const seasonChoice = (x: Extra | null | undefined): SeasonChoice | null => (x?.season === 'auto' || SEASONS.includes(x?.season as Season) ? (x!.season as SeasonChoice) : null);
export const accentHue = (x: Extra | null | undefined): number | null => (typeof x?.accent === 'number' && Number.isFinite(x.accent) ? allowedHue(x.accent) : null);
export const rangeTintOn = (x: Extra | null | undefined): boolean => x?.rangeTint === true;

/** The season of a day, northern hemisphere, by the usual dates of the calendar. */
export function seasonOn(date: Date): Season {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  if (day >= 1221 || day < 320) return 'hiver';
  if (day < 621) return 'printemps';
  return day < 923 ? 'ete' : 'automne';
}

/** The plan as last heard from the server. `until` null: no end. */
export type Plan = { active: boolean; until: string | null };

/** Still running now? What the server said holds offline until its end date. */
export const planActive = (p: Plan | null | undefined, now: number): boolean => !!p?.active && (p.until === null || Date.parse(p.until) > now);

/** What is kept on the device, in one plain key read at launch. */
export type Saved = { look: Look | null; extra?: Extra | null; plan: Plan | null; selling: boolean; /** Colour sets opened with meeds (lib/meeds.ts). */ unlocked?: Unlock[] };
export type Unlock = { colors: Look['colors']; until: string };
export const DESIGN_KEY = 'remeed-design';

export function parseSaved(text: string | null | undefined): Saved {
  try {
    const r = JSON.parse(text ?? 'null') as Partial<Saved> | null;
    const p = r?.plan;
    const plan = p && typeof p.active === 'boolean' && (p.until === null || (typeof p.until === 'string' && !Number.isNaN(Date.parse(p.until)))) ? { active: p.active, until: p.until } : null;
    const unlocked = (Array.isArray(r?.unlocked) ? r.unlocked : []).filter((u) => u && COLORS.includes(u.colors) && !Number.isNaN(Date.parse(u.until)));
    return { look: cleanLook(r?.look), extra: cleanExtra(r?.extra), plan, selling: r?.selling === true, unlocked };
  } catch {
    return { look: null, extra: null, plan: null, selling: false, unlocked: [] };
  }
}

/** Opened with meeds and still running? */
export const isUnlocked = (s: Saved, colors: Look['colors'], now: number): boolean => !!s.unlocked?.some((u) => u.colors === colors && Date.parse(u.until) > now);

/** The look to draw: the chosen one while the plan runs or its colours are open, else the app's own. */
export const lookOf = (s: Saved, now: number): Look => (planActive(s.plan, now) || (s.look && isUnlocked(s, s.look.colors, now)) ? (s.look ?? DEFAULT_LOOK) : DEFAULT_LOOK);

/**
 * The colours to draw, as one short word: a colour set or a season, then the
 * custom hue. Seasons and hue come with the plan only, never with meeds. `tried`:
 * what the design page is showing.
 */
export function paintOf(s: Saved, now: number, tried?: { look: Look; extra: Extra } | null): string {
  const extra = tried ? tried.extra : planActive(s.plan, now) ? s.extra : null;
  const season = seasonChoice(extra);
  const base = season ? (season === 'auto' ? seasonOn(new Date(now)) : season) : (tried?.look ?? lookOf(s, now)).colors;
  const hue = accentHue(extra);
  return hue === null ? base : `${base}:${hue}`;
}

/** The piece of a kind to draw (lib/pieces.ts), or null: like the seasons, only with the plan. */
export const wornOf = <K extends PieceKind>(kind: K, s: Saved, now: number, tried?: { extra: Extra } | null) => pieceOf(kind, (tried ? tried.extra : planActive(s.plan, now) ? s.extra : null)?.[kind]);
/** Is any piece in use in these choices? */
export const wearsPiece = (x: Extra): boolean => PIECE_KINDS.some((k) => pieceOf(k, x[k]) !== null);
