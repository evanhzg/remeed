import { describe, expect, it } from 'vitest';
import { type Chapter, chapterList, dueChapters, type Goal, groupSteps, moveChapter, removeChapter, renameChapter, saveChapter, type Step } from './goals';

const mk = (id: string, o: Partial<Step> = {}): Step => ({ id, goalId: 'g', title: id, kind: 'check', createdAt: Number(id.replace(/\D/g, '')) || 1, updatedAt: 1, ...o });
const goal = (o: Partial<Goal> = {}): Goal => ({ id: 'g', title: 'G', accent: 'blue', createdAt: 1, updatedAt: 1, ...o });
const TODAY = '2026-12-17';

describe('chapter metadata', () => {
  const steps = [mk('s1', { chapter: 'Santé' }), mk('s2', { chapter: 'Maison' }), mk('s3', { chapter: 'Santé' })];

  it('lists chapters by first step, then explicit positions first, empty chapters last', () => {
    expect(chapterList(undefined, steps).map((c) => c.name)).toEqual(['Santé', 'Maison']);
    expect(chapterList([{ name: 'Maison', order: 0 }], steps).map((c) => c.name)).toEqual(['Maison', 'Santé']);
    expect(chapterList([{ name: 'Vide' }], steps).map((c) => c.name)).toEqual(['Santé', 'Maison', 'Vide']);
    expect(chapterList([{ name: 'Santé', due: '2026-12-20' }], steps)[0]).toEqual({ name: 'Santé', due: '2026-12-20' });
  });

  it('saves a chapter keeping the rest, dropping bad dates', () => {
    let c = saveChapter(undefined, 'Santé', { due: '2026-12-20' });
    c = saveChapter(c, 'Maison', { due: 'demain' });
    expect(c).toEqual([{ name: 'Santé', due: '2026-12-20' }, { name: 'Maison' }]);
    c = saveChapter(c, 'Santé', { due: undefined });
    expect(c.find((x) => x.name === 'Santé')).toEqual({ name: 'Santé' });
    // Changing only the position keeps the date.
    c = saveChapter([{ name: 'A', due: '2026-12-20' }], 'A', { order: 2 });
    expect(c).toEqual([{ name: 'A', due: '2026-12-20', order: 2 }]);
  });

  it('renames on the goal and reports the steps to rename', () => {
    const r = renameChapter([{ name: 'Santé', due: '2026-12-20', order: 1 }], steps, 'Santé', 'Bien-être');
    expect(r.chapters).toEqual([{ name: 'Bien-être', due: '2026-12-20', order: 1 }]);
    expect(r.stepIds).toEqual(['s1', 's3']);
  });
  it('renaming onto an existing chapter merges, the target keeping its data', () => {
    const r = renameChapter([{ name: 'A', due: '2026-12-20' }, { name: 'B', due: '2026-12-25' }, { name: 'C' }], steps, 'A', 'B');
    expect(r.chapters).toEqual([{ name: 'C' }, { name: 'B', due: '2026-12-25' }]);
    const gap = renameChapter([{ name: 'A', due: '2026-12-20' }, { name: 'B' }], steps, 'A', 'B');
    expect(gap.chapters).toEqual([{ name: 'B', due: '2026-12-20' }]);
  });
  it('ignores a rename to nothing or to the same name', () => {
    expect(renameChapter([{ name: 'A' }], steps, 'A', '  ')).toEqual({ chapters: [{ name: 'A' }], stepIds: [] });
    expect(renameChapter(undefined, steps, 'Santé', 'Santé').stepIds).toEqual([]);
  });
  it('renames a chapter that has no data yet', () => {
    const r = renameChapter(undefined, steps, 'Santé', 'Corps');
    expect(r.stepIds).toEqual(['s1', 's3']);
    expect(r.chapters).toBeUndefined();
  });

  it('removes data, then none at all', () => {
    expect(removeChapter([{ name: 'A' }, { name: 'B' }], 'A')).toEqual([{ name: 'B' }]);
    expect(removeChapter([{ name: 'A' }], 'A')).toBeUndefined();
  });

  it('moves a chapter by writing positions for all', () => {
    const list: Chapter[] = [{ name: 'A' }, { name: 'B', due: '2026-12-20' }, { name: 'C' }];
    expect(moveChapter(list, 'C', -1)).toEqual([{ name: 'A', order: 0 }, { name: 'C', order: 1 }, { name: 'B', due: '2026-12-20', order: 2 }]);
    expect(moveChapter(list, 'A', -1).map((c) => c.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('chapters by date', () => {
  const steps = [mk('s1', { chapter: 'Dossier', done: true }), mk('s2', { chapter: 'Dossier' }), mk('s3', { chapter: 'Fête' }), mk('s4', { chapter: 'Fête' })];
  const chapters: Chapter[] = [{ name: 'Dossier', due: '2026-12-10' }, { name: 'Fête', due: '2026-12-17' }, { name: 'Plus tard', due: '2027-02-01' }];

  it('shows each chapter once in the bucket of its day, none once finished', () => {
    const g = groupSteps(steps, 'time', TODAY, chapters);
    expect(g.map((x) => [x.key, x.marks?.map((m) => m.name)])).toEqual([
      ['late', ['Dossier']],
      ['today', ['Fête']],
      ['later', ['Plus tard']],
      ['none', []],
    ]);
    const finished = steps.map((s) => (s.chapter === 'Dossier' ? { ...s, done: true } : s));
    expect(groupSteps(finished, 'time', TODAY, chapters).some((x) => x.marks?.some((m) => m.name === 'Dossier'))).toBe(false);
  });
  it('chapter groups carry their day, and empty chapters are listed', () => {
    const g = groupSteps(steps, 'chapter', TODAY, chapters);
    expect(g.map((x) => [x.key, x.due, x.steps.length])).toEqual([['Dossier', '2026-12-10', 2], ['Fête', '2026-12-17', 2], ['Plus tard', '2027-02-01', 0]]);
  });

  it('Today: one line per chapter due or overdue and unfinished, not per step', () => {
    const lines = dueChapters([goal({ chapters })], steps, TODAY);
    expect(lines).toEqual([
      { goalId: 'g', name: 'Dossier', due: '2026-12-10', left: 1 },
      { goalId: 'g', name: 'Fête', due: '2026-12-17', left: 2 },
    ]);
    expect(dueChapters([goal({ chapters, archived: true })], steps, TODAY)).toEqual([]);
    const done = steps.map((s) => ({ ...s, done: true }));
    expect(dueChapters([goal({ chapters })], done, TODAY)).toEqual([]);
  });
});
