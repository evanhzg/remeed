// Chapters and their elements as one movable outline: what a drag or an arrow
// does to it. Pure; the goal steps, the workouts and the plain lists share it.

/** A chapter and its elements, in order. Key '' holds the elements outside any chapter: always last, never moved. */
export type Section = { key: string; ids: string[] };

export type Row = { type: 'section'; key: string } | { type: 'item'; id: string; section: number };

/** One row per chapter heading (when there are chapters) and per element. */
export function rowsOf(sections: Section[]): Row[] {
  const heads = sections.some((s) => s.key);
  return sections.flatMap((s, i): Row[] => [...(heads ? [{ type: 'section', key: s.key } as const] : []), ...s.ids.map((id) => ({ type: 'item', id, section: i }) as const)]);
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** Elements split by chapter, in the given chapter order; the rest under ''. Empty chapters are kept. */
export function sectionsOf(items: { id: string; chapter?: string }[], chapters: string[]): Section[] {
  const named = chapters.map((key) => ({ key, ids: items.filter((i) => i.chapter === key).map((i) => i.id) }));
  const loose = items.filter((i) => !i.chapter || !chapters.includes(i.chapter)).map((i) => i.id);
  return loose.length || !named.length ? [...named, { key: '', ids: loose }] : named;
}

/** The element placed so that it is the row number `at` of the outline. Never above the first heading. */
export function dropItem(sections: Section[], id: string, at: number): Section[] {
  const heads = sections.some((s) => s.key);
  const next = sections.map((s) => ({ ...s, ids: s.ids.filter((x) => x !== id) }));
  const rows = rowsOf(next);
  let left = clamp(Math.round(at), heads ? 1 : 0, rows.length);
  for (const s of next) {
    if (heads) left -= 1;
    if (left <= s.ids.length) {
      s.ids.splice(left, 0, id);
      return next;
    }
    left -= s.ids.length;
  }
  next[next.length - 1].ids.push(id);
  return next;
}

/** The chapter moved, with its elements, so that its heading is as near as possible to row `at`. */
export function dropSection(sections: Section[], key: string, at: number): Section[] {
  const moving = sections.find((s) => s.key === key);
  if (!moving || !key) return sections;
  const others = sections.filter((s) => s.key && s.key !== key);
  const loose = sections.filter((s) => !s.key);
  let best = 0;
  let top = 0;
  let gap = Infinity;
  for (let i = 0; i <= others.length; i++) {
    if (Math.abs(top - at) < gap) [best, gap] = [i, Math.abs(top - at)];
    if (i < others.length) top += 1 + others[i].ids.length;
  }
  return [...others.slice(0, best), moving, ...others.slice(best), ...loose];
}

/** One step up or down; past a heading, the element goes into the neighbouring chapter. Undefined at either end. */
export function nudgeItem(sections: Section[], id: string, dir: -1 | 1): Section[] | undefined {
  const i = sections.findIndex((s) => s.ids.includes(id));
  if (i < 0) return undefined;
  const at = sections[i].ids.indexOf(id);
  const next = sections.map((s) => ({ ...s, ids: [...s.ids] }));
  next[i].ids.splice(at, 1);
  const to = at + dir;
  if (to >= 0 && to <= next[i].ids.length) next[i].ids.splice(to, 0, id);
  else if (!next[i + dir]) return undefined;
  else if (dir < 0) next[i - 1].ids.push(id);
  else next[i + 1].ids.unshift(id);
  return next;
}

export function nudgeSection(sections: Section[], key: string, dir: -1 | 1): Section[] | undefined {
  const i = sections.findIndex((s) => s.key === key);
  const j = i + dir;
  if (i < 0 || !key || !sections[j]?.key) return undefined;
  const next = [...sections];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** What to write: each element's position over the whole outline, and its chapter. */
export function placesOf(sections: Section[]): Map<string, { order: number; chapter?: string }> {
  const out = new Map<string, { order: number; chapter?: string }>();
  for (const s of sections) for (const id of s.ids) out.set(id, { order: out.size + 1, chapter: s.key || undefined });
  return out;
}

/** "2.1" in the second chapter, "3" in a list without chapters. */
export const numberOf = (section: number | undefined, index: number) => (section === undefined ? String(index + 1) : `${section + 1}.${index + 1}`);

/** The name of a copy: "Semaine 1" → "Semaine 2", "Matériel" → "Matériel 2"; the first one free. */
export function copyName(name: string, taken: string[], max = 40): string {
  const m = /^(.*?)\s*(\d{1,4})$/.exec(name);
  const base = (m ? m[1] : name).trim();
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) {
    const end = base ? ` ${n}` : String(n);
    const next = base.slice(0, max - end.length).trim() + end;
    if (!taken.includes(next)) return next;
  }
}
