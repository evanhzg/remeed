// The emergency card: what the person chose to show to whoever helps them. Nothing is on it that
// they didn't put there themselves. Pure, no I/O.

import { type Person, telOf } from './care';

export type Emergency = {
  name?: string;
  /** YYYY-MM-DD */
  birth?: string;
  blood?: string;
  conditions?: string;
  allergies?: string;
  /** Stock items shown as treatments: their names stay up to date with the stock. */
  meds: string[];
  notes?: string;
  people: Person[];
};

export const BLOOD = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'] as const;
export const MAX = { name: 80, conditions: 200, allergies: 200, notes: 300, people: 3, meds: 20 } as const;
export const EMPTY_EMERGENCY: Emergency = { meds: [], people: [] };

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** The synced record (settings/emergency), or null when it isn't one. Also what the form saves. */
export function cleanEmergency(v: unknown): Emergency | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const out: Emergency = { meds: [], people: [] };
  for (const k of ['name', 'conditions', 'allergies', 'notes'] as const) {
    const t = text(r[k], MAX[k]);
    if (t) out[k] = t;
  }
  if (typeof r.birth === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.birth) && !Number.isNaN(Date.parse(r.birth))) out.birth = r.birth;
  if ((BLOOD as readonly unknown[]).includes(r.blood)) out.blood = r.blood as string;
  if (Array.isArray(r.meds)) out.meds = [...new Set(r.meds.filter((i): i is string => typeof i === 'string' && i.length <= 64))].slice(0, MAX.meds);
  if (Array.isArray(r.people))
    out.people = r.people.slice(0, MAX.people).flatMap((p: Partial<Person> | null) => {
      const name = text(p?.name, 60) ?? '';
      const phone = text(p?.phone, 30);
      return name || phone ? [{ name, ...(phone ? { phone } : {}) }] : [];
    });
  return out;
}

export const isBlank = (e: Emergency | null): boolean => !e || (!e.name && !e.birth && !e.blood && !e.conditions && !e.allergies && !e.notes && !e.meds.length && !e.people.length);

export type Line = { label: string; value: string };

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/**
 * The card as a contact (vCard): phone cameras open it without a network, where they would only
 * search the web for a plain text. The people to call are its numbers; the rest is its note.
 */
export function vcard(title: string, lines: Line[], people: Person[]): string {
  const tels = people.flatMap((p, i) => {
    const tel = telOf(p.phone);
    return tel ? [`item${i + 1}.TEL:${tel}`, `item${i + 1}.X-ABLabel:${esc(p.name || tel)}`] : [];
  });
  const note = [...lines.map((l) => `${l.label}: ${l.value}`), ...people.map((p) => [p.name, p.phone].filter(Boolean).join(' '))].join('\n');
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(title)};;;;`, `FN:${esc(title)}`, ...tels, `NOTE:${esc(note)}`, 'END:VCARD'].join('\r\n');
}
