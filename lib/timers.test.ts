import { describe, expect, it } from 'vitest';
import { clearOtherKinds, goalProgress, isStepDone, kindDefaults, stepProgress, type Step } from './goals';
import { durationText, finishTimer, formatClock, parseDuration, pauseTimer, resetTimer, startTimer, timerExpired, timerLeft, timerState } from './timers';

const base = { id: 't', goalId: 'g', title: 'Pâtes', kind: 'timer', createdAt: 0, updatedAt: 0 } as const;
const t = (p: Partial<Step> = {}): Step => ({ ...base, durationSec: 600, ...p });

describe('timer state machine', () => {
  it('idle → running → paused → running → done', () => {
    let s = t();
    expect(timerState(s)).toBe('idle');
    expect(timerLeft(s, 0)).toBe(600);

    s = { ...s, ...startTimer(s, 1_000) };
    expect(timerState(s)).toBe('running');
    expect(s.endsAt).toBe(601_000);
    expect(timerLeft(s, 1_000)).toBe(600);
    expect(timerLeft(s, 121_500)).toBe(480); // rounded up: 479.5 s left shows 8:00
    expect(timerExpired(s, 600_999)).toBe(false);
    expect(timerExpired(s, 601_000)).toBe(true);

    s = { ...s, ...pauseTimer(s, 121_000) };
    expect(timerState(s)).toBe('paused');
    expect(s.leftSec).toBe(480);
    expect(s.endsAt).toBeUndefined();
    expect(timerLeft(s, 999_999)).toBe(480); // frozen while paused

    s = { ...s, ...startTimer(s, 200_000) };
    expect(s.endsAt).toBe(680_000);
    expect(s.leftSec).toBeUndefined();

    s = { ...s, ...finishTimer() };
    expect(timerState(s)).toBe('done');
    expect(timerLeft(s, 0)).toBe(0);
    expect(s.endsAt).toBeUndefined();
  });

  it('a running timer survives a reload: only endsAt counts', () => {
    const s = t({ endsAt: 50_000 });
    expect(timerLeft(s, 20_000)).toBe(30);
    expect(timerLeft(s, 80_000)).toBe(0);
    expect(timerExpired(s, 80_000)).toBe(true);
  });

  it('quick end works from idle, running and paused; reset starts over', () => {
    for (const s of [t(), t({ endsAt: 9e12 }), t({ leftSec: 5 })]) {
      expect(timerState({ ...s, ...finishTimer() })).toBe('done');
    }
    const r = { ...t({ done: true }), ...resetTimer() };
    expect(timerState(r)).toBe('idle');
    expect(timerLeft(r, 0)).toBe(600);
  });

  it('does nothing to start with no length, or to pause when not running', () => {
    expect(startTimer(t({ durationSec: 0 }), 0)).toEqual({});
    expect(pauseTimer(t(), 0)).toEqual({});
  });

  it('counts 0 until done, then 1', () => {
    expect(stepProgress(t())).toBe(0);
    expect(stepProgress(t({ endsAt: 1e13 }))).toBe(0);
    expect(stepProgress(t({ done: true }))).toBe(1);
    expect(isStepDone(t({ done: true }))).toBe(true);
    expect(goalProgress([t({ done: true }), t()])).toBe(0.5);
  });

  it('has defaults and clears its fields when the kind changes', () => {
    expect(kindDefaults('timer', [])).toEqual({ done: false, durationSec: 300 });
    expect(clearOtherKinds('check')).toMatchObject({ durationSec: undefined, endsAt: undefined, leftSec: undefined });
    expect('durationSec' in clearOtherKinds('timer')).toBe(false);
    expect('value' in clearOtherKinds('timer')).toBe(true);
  });
});

describe('durations', () => {
  it('formats', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3600)).toBe('1:00:00');
    expect(formatClock(3725)).toBe('1:02:05');
  });
  it('parses minutes, mm:ss and h:mm:ss', () => {
    expect(parseDuration('25')).toBe(1500);
    expect(parseDuration('1,5')).toBe(90);
    expect(parseDuration('1:30')).toBe(90);
    expect(parseDuration('90:00')).toBe(5400);
    expect(parseDuration('1:00:00')).toBe(3600);
  });
  it('refuses nonsense, zero and more than a day', () => {
    for (const bad of ['', 'abc', '0', '-3', '1:2:3:4', '1:75x', '25h', '1441']) expect(parseDuration(bad)).toBeUndefined();
    expect(parseDuration('1440')).toBe(86_400);
  });
  it('round-trips', () => {
    expect(durationText(300)).toBe('5');
    expect(durationText(90)).toBe('1:30');
    expect(parseDuration(durationText(90))).toBe(90);
  });
});
