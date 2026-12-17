import { describe, expect, it } from 'vitest';
import { EXERCISES, fromTemplate, knownById, TEMPLATES } from './exercises';
import type { ListItem } from './lists';
import { splitEntries } from './lists';
import {
  addRest, backSet, blocksOf, buildPlan, completeSet, dueToday, endRest, estimateSec, exerciseOf, exercisesOf, lastSets, newWeights, pauseWork, plannedSet, records, runOver, secLeft, type Session, sessionsOf,
  skipExercise, startRun, startWork, thisWeek, toSession, totalsOf, withMeasure,
} from './workout';

const item = (id: string, o: Partial<ListItem> = {}): ListItem => ({ id, listId: 'w', text: id, done: false, createdAt: 1, updatedAt: 1, ...o });
const items = [
  item('squat', { order: 2, chapter: 'Force', ex: { measure: 'reps', sets: 2, reps: 10, kg: 20, rest: 60 } }),
  item('march', { order: 1, chapter: 'Échauffement', ex: { measure: 'time', sets: 1, sec: 30, rest: 0 } }),
  item('run', { order: 3, ex: { measure: 'distance', sets: 1, km: 2, rest: 0 } }),
  item('old', { order: 4, session: { startedAt: 1, endedAt: 2, planned: 1, exercises: [] } }),
];
const chapters = [{ name: 'Échauffement', order: 0 }, { name: 'Force', order: 1, rounds: 2 }];
const plan = () => buildPlan(blocksOf(chapters, exercisesOf(items, 'w')));
const T = 1_000_000;

describe('workout', () => {
  it('unrolls the blocks, rounds and sets in order, without the past sessions', () => {
    expect(plan().map((p) => `${p.itemId} ${p.round}/${p.rounds} ${p.set}/${p.sets}`)).toEqual([
      'march 1/1 1/1', 'squat 1/2 1/2', 'squat 1/2 2/2', 'squat 2/2 1/2', 'squat 2/2 2/2', 'run 1/1 1/1',
    ]);
    // 30 + 15, 4 × (30 + 60) + 15, 840
    expect(estimateSec(plan())).toBe(45 + 375 + 840);
    expect(splitEntries(items, 'w').open).toHaveLength(3);
  });

  it('an entry without details is 3 × 10', () => {
    expect(buildPlan(blocksOf(undefined, [item('x')]))).toHaveLength(3);
    expect(exerciseOf({}).reps).toBe(10);
  });

  it('runs: set, rest, changed weight, back, skip, finish', () => {
    let r = startRun({ id: 'w', name: 'W' }, plan(), T);
    r = startWork(r, T);
    expect(secLeft(r.workUntil, T + 10_000)).toBe(20);
    r = pauseWork(r, T + 10_000);
    expect(r.workLeft).toBe(20);
    r = startWork(r, T + 60_000);
    expect(r.workUntil).toBe(T + 80_000);
    r = completeSet(r, plannedSet(r.plan[0]), T);
    expect(r).toMatchObject({ at: 1, restUntil: undefined, workUntil: undefined });
    r = completeSet(r, { reps: 8, kg: 22.5 }, T);
    expect(r.restUntil).toBe(T + 60_000);
    expect(r.plan.filter((p) => p.itemId === 'squat').map((p) => [p.kg, p.reps])).toEqual([[20, 10], [22.5, 10], [22.5, 10], [22.5, 10]]);
    r = addRest(r, 15, T);
    expect(secLeft(r.restUntil, T)).toBe(75);
    r = addRest(r, -300, T);
    expect(secLeft(r.restUntil, T)).toBe(0);
    r = backSet(endRest(r));
    expect(r).toMatchObject({ at: 1 });
    expect(r.done).toHaveLength(1);
    r = completeSet(r, { reps: 10, kg: 20 }, T);
    r = skipExercise(r);
    // The second round of squats is another go.
    expect(r.at).toBe(3);
    r = skipExercise(r);
    expect(r.at).toBe(5);
    r = completeSet(r, { km: 2.5 }, T);
    expect(runOver(r)).toBe(true);
    expect(r.restUntil).toBeUndefined();
    expect(completeSet(r, {}, T)).toBe(r);
    const s = toSession(r, T + 600_000);
    expect(s.exercises).toEqual([
      { itemId: 'march', name: 'march', sets: [{ sec: 30 }] },
      { itemId: 'squat', name: 'squat', sets: [{ reps: 10, kg: 20 }] },
      { itemId: 'run', name: 'run', sets: [{ km: 2.5 }] },
    ]);
    expect(totalsOf(s)).toEqual({ sec: 600, sets: 3, reps: 10, kg: 200, km: 2.5 });
  });

  const past = (at: number, kg: number, name = 'squat', itemId = 'squat'): Session => ({ startedAt: at, endedAt: at, planned: 1, exercises: [{ itemId, name, sets: [{ reps: 5, kg }] }] });

  it('remembers the last time, by name in another routine too, and spots records', () => {
    const list = [past(1, 10), past(5, 30), past(9, 99, 'Squats', 'other')];
    expect(lastSets(list.slice(0, 2), { id: 'squat', text: 'squat' })![0].kg).toBe(30);
    expect(lastSets(list, { id: 'new', text: 'squat' })![0].kg).toBe(99);
    expect(lastSets(list, { id: 'x', text: 'Planche' })).toBeUndefined();
    expect(records(past(10, 31), list.slice(0, 2))).toEqual([{ name: 'squat', kg: 31 }]);
    expect(records(past(10, 30), list.slice(0, 2))).toEqual([]);
    expect(records(past(10, 30), [])).toEqual([]);
  });

  it('next time starts from the last weight used', () => {
    expect(newWeights(past(1, 25), items)).toEqual([{ id: 'squat', ex: { measure: 'reps', sets: 2, reps: 10, kg: 25, rest: 60 } }]);
    expect(newWeights(past(1, 20), items)).toEqual([]);
  });

  it('planned days, this week, history', () => {
    const wed = new Date(2026, 11, 16, 10).getTime();
    const list = { id: 'w', kind: 'workout' as const, days: [3] };
    expect(dueToday(list, items, wed)).toBe(true);
    expect(dueToday({ ...list, days: [4] }, items, wed)).toBe(false);
    expect(dueToday(list, [item('s', { session: past(wed - 3600_000, 1) })], wed)).toBe(false);
    const monday = new Date(2026, 11, 14, 0, 1).getTime();
    const sunday = new Date(2026, 11, 13, 23, 59).getTime();
    expect(thisWeek([past(monday, 1), past(sunday, 1), past(wed, 1)], wed)).toBe(2);
    expect(sessionsOf([item('a', { session: past(1, 1) }), item('b', { session: past(2, 1) })]).map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('changing the measure keeps what still applies', () => {
    const x = { measure: 'reps' as const, sets: 4, reps: 8, kg: 20, rest: 90, sides: true };
    expect(withMeasure(x, 'time')).toEqual({ measure: 'time', sets: 4, sec: 30, kg: 20, rest: 90, sides: true });
    expect(withMeasure(x, 'distance')).toEqual({ measure: 'distance', sets: 4, km: 1, rest: 90 });
  });

  it('every template uses known exercises, every exercise is complete', () => {
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
    for (const e of EXERCISES) expect(e.ex[e.ex.measure === 'reps' ? 'reps' : e.ex.measure === 'time' ? 'sec' : 'km'], e.id).toBeGreaterThan(0);
    for (const t of TEMPLATES) {
      for (const p of t.parts) for (const [id] of p.ids) expect(knownById(id), id).toBeTruthy();
      const { chapters: ch, items: it } = fromTemplate(t, true);
      expect(new Set(ch.map((c) => c.name)).size).toBe(ch.length);
      expect(it.every((i) => ch.some((c) => c.name === i.chapter))).toBe(true);
    }
  });
});
