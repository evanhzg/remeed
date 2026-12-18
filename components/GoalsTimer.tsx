import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { accentOf } from '@/components/GoalsBits';
import { usePersonColorsContext } from '@/components/PersonColors';
import { Button, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { ringAlarm, stopAlarm, unlockAudio, useAlarm } from '@/lib/alarm';
import type { Accent, Step } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tgt } from '@/lib/i18n';
import { finishTimer, formatClock, pauseTimer, resetTimer, startTimer, timerExpired, timerLeft, timerState } from '@/lib/timers';

/** A timer that ended longer ago than this (the app was closed) finishes quietly: the push already told them. */
const RING_WITHIN_MS = 60_000;

/** The end of a running timer: done now, and the alarm if it just rang out. */
export function finishExpired(step: Step, now: number, onPatch: (p: Partial<Step>) => void) {
  onPatch(finishTimer());
  if (step.endsAt !== undefined && now - step.endsAt <= RING_WITHIN_MS) ringAlarm(`${step.id}:${step.endsAt}`, step.title);
}

type Act = { step: Step; accent?: Accent; readOnly?: boolean; onPatch: (patch: Partial<Step>) => void };

/** The clock reading of a timer; ticks each second while it runs. */
function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return now;
}

/** Big remaining time and Start / Pause / Reprendre / Terminer / Reset. */
export function TimerControl({ step, accent, readOnly, onPatch }: Act) {
  const c = usePalette();
  const state = timerState(step);
  const now = useNow(state === 'running');
  const left = timerLeft(step, now);
  const expired = timerExpired(step, now);

  useEffect(() => {
    if (expired && !readOnly) finishExpired(step, now, onPatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired, readOnly]);

  const people = usePersonColorsContext();
  const tint = state === 'done' ? (people.active ? people.colorOf(step.doneBy) : undefined) ?? c.muted : state === 'running' ? accentOf(c, accent) : c.ink;
  const go = (p: Partial<Step>) => onPatch(p);
  return (
    <Row style={{ gap: space.md, paddingLeft: space.xs, flexWrap: 'wrap' }}>
      <Mono
        accessibilityLabel={tgt.left(step.title, formatClock(left))}
        accessibilityRole="timer"
        style={{ fontFamily: font.monoMedium, fontSize: 26, lineHeight: 32, color: tint, minWidth: 84 }}>
        {formatClock(left)}
      </Mono>
      {!readOnly && (
        <Row style={{ gap: space.xs, flexWrap: 'wrap' }}>
          {state === 'running' ? (
            <Button compact variant="soft" icon="pause" label={tgt.pause} onPress={() => go(pauseTimer(step, Date.now()))} />
          ) : state !== 'done' ? (
            <Button
              compact
              variant="soft"
              icon="play"
              label={state === 'paused' ? tgt.resume : tgt.start}
              disabled={left <= 0}
              onPress={() => {
                // iOS lets audio start only from a tap: create the context now, for the alarm later.
                unlockAudio();
                go(startTimer(step, Date.now()));
              }}
            />
          ) : null}
          {state !== 'done' && <Button compact variant="soft" icon="checkmark-done" label={tgt.finish} onPress={() => go(finishTimer())} />}
          {state !== 'idle' && (
            <Button compact variant="ghost" icon="refresh" label={tgt.reset} onPress={() => go(resetTimer())} />
          )}
        </Row>
      )}
    </Row>
  );
}

/** Finishes the running timers of this device wherever the person is in the app, and rings. */
export function TimerWatcher() {
  const running = useGoals((s) => s.steps.some((st) => timerState(st) === 'running'));
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const now = Date.now();
      for (const st of useGoals.getState().steps) {
        if (timerExpired(st, now)) finishExpired(st, now, (p) => useGoals.getState().editStep(st.id, p));
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [running]);
  return null;
}

/** "⏱ … terminé" with a Stop button, while the alarm rings. */
export function AlarmBanner() {
  const c = usePalette();
  const ringing = useAlarm((s) => s.ringing);
  if (!ringing) return null;
  return (
    <View
      role="alert"
      accessibilityLiveRegion="assertive"
      testID="alarm-banner"
      style={{
        position: 'absolute', top: space.md, left: space.md, right: space.md, zIndex: 1000,
        flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
        borderRadius: radius.lg, backgroundColor: c.ink, boxShadow: c.shadowRaised,
      }}>
      <Mono style={{ flex: 1, color: c.bg, fontSize: 16 }}>{tgt.ended(ringing.title)}</Mono>
      <Button compact variant="soft" icon="stop" label={tgt.stop} onPress={stopAlarm} />
    </View>
  );
}
