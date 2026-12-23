// What meeds open with remeed design: small pieces of decoration, kept for good
// (a colour set opened without the plan lasts 30 days, lib/meeds.ts). Drawn only
// while the plan runs. Never anything about health, never a hue that means something.
// Pure, and read before anything draws (lib/look.ts).

import { type Mode, oklch, rgba } from './accent';

/** The background's motif, its glow, and the shape of the meeds. */
export const PIECE_KINDS = ['motif', 'halo', 'mark'] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

export const PIECES = {
  motif: ['constellation', 'ecailles', 'confettis', 'carnet'],
  halo: ['aurore', 'crepuscule', 'large'],
  mark: ['trefle', 'coeur', 'soleil', 'eclat'],
} as const;
export type PieceId = (typeof PIECES)[PieceKind][number];
export const PIECE_COST: Record<PieceKind, number> = { mark: 30, motif: 60, halo: 90 };

/** The piece of this kind with this name, or null. */
export const pieceOf = <K extends PieceKind>(kind: K, id: unknown): (typeof PIECES)[K][number] | null => ((PIECES[kind] as readonly unknown[]).includes(id) ? (id as (typeof PIECES)[K][number]) : null);

/** One piece opened. The names a later version adds are kept as they are. */
export type Opened = { id: string; at: string; cost: number };

/** The valid ones, each once: opened on two devices, it is paid for once, on the first. */
export function cleanOpened(raw: unknown): Opened[] {
  const by = new Map<string, Opened>();
  for (const o of Array.isArray(raw) ? (raw as Partial<Opened>[]) : []) {
    if (!o || typeof o.id !== 'string' || !o.id || typeof o.at !== 'string' || Number.isNaN(Date.parse(o.at)) || !Number.isFinite(o.cost) || o.cost! < 0) continue;
    const had = by.get(o.id);
    if (!had || o.at < had.at) by.set(o.id, { id: o.id, at: o.at, cost: o.cost! });
  }
  return [...by.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}
export const mergeOpened = (a: Opened[], b: Opened[]): Opened[] => cleanOpened([...a, ...b]);
export const isOpened = (opened: Opened[], id: string): boolean => opened.some((o) => o.id === id);
export const spentOn = (opened: Opened[]): number => opened.reduce((n, o) => n + o.cost, 0);

/** Opens a piece for good; null when it is already open or `have` meeds are not enough. */
export function openPiece(opened: Opened[], kind: PieceKind, id: string, have: number, now: number): Opened[] | null {
  const cost = PIECE_COST[kind];
  if (!pieceOf(kind, id) || isOpened(opened, id) || have < cost) return null;
  return cleanOpened([...opened, { id, at: new Date(now).toISOString(), cost }]);
}

/* ---------- How they are drawn ---------- */

/** One square of a background, repeated. `line`: stroked rather than filled. */
export type Tile = { d: string; line?: boolean };
export const TILE = 56;
export const MOTIFS: Record<(typeof PIECES)['motif'][number], Tile> = {
  constellation: { d: 'M10 12l16 9 18-10M26 21l-5 21 21 5M10 10v4M8 12h4M44 9v4M42 11h4M21 40v4M19 42h4M42 45v4M40 47h4', line: true },
  ecailles: { d: 'M0 28a14 14 0 0 1 28 0a14 14 0 0 1 28 0M-14 56a14 14 0 0 1 28 0a14 14 0 0 1 28 0a14 14 0 0 1 28 0', line: true },
  confettis: { d: 'M9 10l5 3M39 7l-3 5M23 25h6M7 41l3-5M44 27l4 4M25 47l5-2M46 48v-5', line: true },
  carnet: { d: 'M0 14h56M0 42h56M14 0v56M42 0v56', line: true },
};

// Only hues far from danger, warning, success and the glucose colours (lib/accent.ts).
const HALO_HUES: Record<(typeof PIECES)['halo'][number], readonly [number, number, number]> = {
  aurore: [210, 285, 250],
  crepuscule: [335, 285, 310],
  large: [235, 210, 260],
};
/** How strong a halo is, faint enough that the text over it reads as well (lib/pieces.test.ts). */
export const HALO_ALPHA: Record<Mode, readonly [number, number, number]> = { light: [0.17, 0.15, 0.1], dark: [0.26, 0.2, 0.14] };
/** The colours of a halo: top right, bottom left, top left. */
export const haloHexes = (id: keyof typeof HALO_HUES, mode: Mode): string[] => HALO_HUES[id].map((h) => oklch(mode === 'light' ? 0.78 : 0.5, 0.14, h));
export const haloOf = (id: keyof typeof HALO_HUES, mode: Mode): string[] => haloHexes(id, mode).map((hex, i) => rgba(hex, HALO_ALPHA[mode][i]));

/** The shapes of a meed, in a 24×24 square. `width`: of the stroke; `fill`: filled as well. */
export const MARKS: Record<'etoile' | (typeof PIECES)['mark'][number], { d: string; width: number; fill?: boolean }> = {
  etoile: { d: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9', width: 4 },
  trefle: { d: 'M12 12m-3.6-5.2a3.6 3.6 0 1 1 7.2 0c0 1.9-1.6 3.6-3.6 5.2-2-1.6-3.6-3.3-3.6-5.2zM12 12c2.4-.9 4.7-.9 6.3.1a3.6 3.6 0 1 1-3.7 6.2c-1.6-1-2.4-3.2-2.6-6.3zM12 12c-.2 3.1-1 5.3-2.6 6.3a3.6 3.6 0 1 1-3.7-6.2c1.6-1 3.9-1 6.3-.1z', width: 0, fill: true },
  coeur: { d: 'M12 20.5C5.5 16 2.8 12.6 2.8 8.9A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 9.2 1.9c0 3.7-2.7 7.1-9.2 11.6z', width: 0, fill: true },
  soleil: { d: 'M12 8.8a3.2 3.2 0 1 0 .01 0zM12 2.4v2M12 19.6v2M2.4 12h2M19.6 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4', width: 2.6, fill: true },
  eclat: { d: 'M12 1.8c1.1 6.4 3.8 9.1 10.2 10.2-6.4 1.1-9.1 3.8-10.2 10.2C10.9 15.8 8.2 13.1 1.8 12 8.2 10.9 10.9 8.2 12 1.8z', width: 0, fill: true },
};
