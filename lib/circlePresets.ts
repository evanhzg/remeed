// Presets and relations of the circle (PLAN 5g, 6a and 6b). A preset only fills the
// role and scopes a share already has: there is no access rule of its own, and a
// relation never opens anything. It only suggests a preset.

import { cleanScopes, type Role, type Scope, SCOPES } from './circle';

export const PRESET_IDS = ['daily', 'health', 'emergency'] as const;
export type PresetId = (typeof PRESET_IDS)[number];
/** What is chosen: a preset, or one's own boxes. */
export type Choice = PresetId | 'custom';

export const PRESETS: Record<PresetId, { role: Role; scopes: Scope[] }> = {
  daily: { role: 'editor', scopes: ['reminders', 'stock', 'lists'] },
  health: { role: 'viewer', scopes: ['diabetes', 'reminders'] },
  emergency: { role: 'viewer', scopes: ['reminders'] },
};

/** The preset a share matches exactly, else 'custom' ("Personnalisé"). Reads only. */
export function presetOf(share: { role: Role; scopes: readonly string[] }): Choice {
  const scopes = cleanScopes(share.scopes).join();
  return PRESET_IDS.find((p) => PRESETS[p].role === share.role && PRESETS[p].scopes.join() === scopes) ?? 'custom';
}

/** "Santé" is about diabetes: without it, it is offered only to who already chose it. */
export const offeredPresets = (hasDiabetes: boolean, current?: Choice): PresetId[] =>
  PRESET_IDS.filter((p) => p !== 'health' || hasDiabetes || current === 'health');

/** The boxes "Choisir moi-même" shows: diabetes only for who has it, or already shares it. */
export const offeredScopes = (hasDiabetes: boolean, shared: readonly Scope[] = []): Scope[] =>
  SCOPES.filter((s) => s !== 'diabetes' || hasDiabetes || shared.includes(s));

/** What someone given this will see, whether they can change it, and what stays hidden. */
export function previewOf(role: Role, scopes: readonly Scope[], hasDiabetes: boolean) {
  const sees = cleanScopes(scopes);
  return {
    sees,
    hides: offeredScopes(hasDiabetes).filter((s) => !sees.includes(s)),
    /** An editor adds only outside the diabetes log, which nobody else writes in. */
    changes: role === 'editor' ? sees.filter((s) => s !== 'diabetes') : [],
  };
}

/* ---------- Relations ---------- */

/** "Tuteur" is not here: it gives rights, and comes with Meed Tutors. */
export const RELATIONS = ['partner', 'parent', 'child', 'sibling', 'grandparent', 'friend', 'carer', 'nurse', 'other'] as const;
export type Relation = (typeof RELATIONS)[number];

export const LABEL_MAX = 30;
export const NICKNAME_MAX = 60;

/** My own words for someone: what they are to me, and the name I remember them by. */
export type Words = { relation: Relation | null; label: string | null; nickname: string | null };

export const NO_WORDS: Words = { relation: null, label: null, nickname: null };

const isRelation = (r: unknown): r is Relation => (RELATIONS as readonly unknown[]).includes(r);
const clip = (s: string | null | undefined, max: number) => [...(s ?? '').trim()].slice(0, max).join('').trim() || null;

/** As the database takes them: a word of one's own goes with 'other', and only with it. */
export function cleanWords(w: { relation?: unknown; label?: string | null; nickname?: string | null }): Words {
  let relation = isRelation(w.relation) ? w.relation : null;
  const label = relation === 'other' ? clip(w.label, LABEL_MAX) : null;
  if (relation === 'other' && !label) relation = null;
  return { relation, label, nickname: clip(w.nickname, NICKNAME_MAX) };
}

export const noWords = (w: Words) => !w.relation && !w.nickname;

/** The preset a relation suggests; never applied by itself. */
export function suggestedPreset(relation: Relation | null, hasDiabetes: boolean): PresetId | null {
  if (relation === null || relation === 'other') return null;
  if (relation === 'partner' || relation === 'parent' || relation === 'child' || relation === 'carer') return 'daily';
  if (relation === 'nurse') return hasDiabetes ? 'health' : 'daily';
  return 'emergency';
}
