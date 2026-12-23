// Réglages as a short menu: which page is where. Pure data; the pages are in
// components/SettingsSections.tsx.

export const SECTIONS = ['account', 'care', 'sensor', 'look', 'today', 'nav', 'push', 'widget', 'shortcuts', 'install', 'circle', 'data'] as const;
export type Section = (typeof SECTIONS)[number];
export const isSection = (s: string | undefined): s is Section => (SECTIONS as readonly string[]).includes(s ?? '');

/** The rows that open a screen of their own, outside Réglages. */
export const ELSEWHERE = { diabetes: '/diabetes-settings', meals: '/meals', emergency: '/emergency', sources: '/sources' } as const;
export type RowKey = Section | keyof typeof ELSEWHERE;

/** The account, then meeds and "remeed design" (components/RewardTiles.tsx), come before the groups. */
export const MENU: { key: 'health' | 'display' | 'phone' | 'people'; rows: RowKey[] }[] = [
  { key: 'health', rows: ['care', 'diabetes', 'sensor', 'meals', 'emergency'] },
  { key: 'display', rows: ['look', 'today', 'nav'] },
  { key: 'phone', rows: ['push', 'widget', 'shortcuts', 'install'] },
  { key: 'people', rows: ['circle', 'sources', 'data'] },
];

/** Pages that only make sense with diabetes. */
export const DIABETES_ROWS: readonly RowKey[] = ['diabetes', 'sensor', 'meals', 'shortcuts'];

export const hrefOf = (k: RowKey): string => (k in ELSEWHERE ? ELSEWHERE[k as keyof typeof ELSEWHERE] : `/settings/${k}`);
