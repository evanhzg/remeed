import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { rangeColor, useNow } from '@/components/diabetes';
import { ProgressBar, Segments, Sheet } from '@/components/GoalsBits';
import { Prop3D } from '@/components/Prop3D';
import { SessionDetail } from '@/components/Routine';
import { StepperField } from '@/components/StepperField';
import { Body, Button, Card, Eyebrow, Field, goBack, Icon, Mono, Muted, PageHeader, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { beep, unlockAudio } from '@/lib/alarm';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { classify, formatGlucose, latest } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, two } from '@/lib/i18n';
import { useLists, useListsReady } from '@/lib/listsStore';
import { kgInc } from '@/lib/steps';
import { formatClock } from '@/lib/timers';
import {
  addRest, backSet, clockSec, completeSet, endRest, FEELINGS, finishRun, lastSets, pauseWork, plannedSet, type PlanSet, records, type Run, runOver, secLeft, type SetDone, sessionsOf, skipExercise, startWork, toSession, totalsOf,
} from '@/lib/workout';
import { useRun, useRunReady } from '@/lib/workoutStore';
import { exerciseText, setsText, spanText } from '@/lib/workoutText';

/** A rest or a set that ended longer ago than this (the app was closed) ends without a sound. */
const BEEP_WITHIN_MS = 5000;
const put = (run: Run) => useRun.getState().set(run);

/** One workout under way: a set at a time, the rest between, then the summary. */
export default function Play() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ready = useRunReady();
  const listsReady = useListsReady();
  const run = useRun((s) => (s.run?.listId === id ? s.run : null));
  const left = useRef(false);
  useWakeLock(!!run);

  const home = `/lists/${id}` as Href;
  const leave = () => {
    left.current = true;
    goBack(home);
  };
  // Opened without a workout under way (an old link): its routine is the place to start one.
  useEffect(() => {
    if (ready && listsReady && !run && !left.current) router.replace(home);
  }, [ready, listsReady, run]);

  if (!ready || !listsReady || !run) return null;
  // A finished (or dropped) workout ends on its routine, wherever it was opened from.
  const end = () => {
    left.current = true;
    router.dismissTo(home);
  };
  return runOver(run) ? <Summary run={run} onLeave={end} /> : <Current run={run} onLeave={leave} onDrop={end} />;
}

/** Keeps the screen on during a workout, where the phone or the browser can. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || Platform.OS === 'web') return;
    activateKeepAwakeAsync('workout').catch(() => undefined);
    return () => void deactivateKeepAwake('workout').catch(() => undefined);
  }, [on]);
  useEffect(() => {
    if (!on || Platform.OS !== 'web' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (over) void got.release();
        else lock = got;
      } catch {
        // Low battery, or refused: the workout goes on without it.
      }
    };
    void ask();
    // The lock is lost each time the app goes to the background.
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}

/** Ticks four times a second while something counts down, once a second otherwise (the elapsed time). */
function useTick(fast: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), fast ? 250 : 1000);
    return () => clearInterval(i);
  }, [fast]);
  return now;
}

function Current({ run, onLeave, onDrop }: { run: Run; onLeave: () => void; onDrop: () => void }) {
  const c = usePalette();
  const [asking, setAsking] = useState(false);
  const resting = run.restUntil !== undefined;
  const working = run.workUntil !== undefined;
  const now = useTick(resting || working);
  const p = run.plan[run.at];
  const next = run.plan.slice(run.at + 1).find((x) => x.itemId !== p.itemId || x.round !== p.round);

  // The end of a rest, the change of side, the end of a timed set.
  const half = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (run.restUntil !== undefined && run.restUntil <= now) {
      if (now - run.restUntil < BEEP_WITHIN_MS) beep();
      put(endRest(run));
    } else if (run.workUntil !== undefined) {
      if (run.workUntil <= now) {
        if (now - run.workUntil < BEEP_WITHIN_MS) beep();
        put(completeSet(run, plannedSet(p), now));
      } else if (p.sides && run.workUntil - now <= (p.sec ?? 0) * 1000 && half.current !== run.workUntil) {
        half.current = run.workUntil;
        beep();
      }
    }
  }, [now, run]);

  return (
    <Screen>
      <PageHeader back title={run.name} onClose={() => setAsking(true)} right={<Mono accessibilityLabel={two.duration} style={{ color: c.muted }}>{formatClock(Math.max(0, (now - run.startedAt) / 1000))}</Mono>} />
      <View style={{ gap: 6 }}>
        <ProgressBar value={run.at / run.plan.length} height={8} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Mono style={{ color: c.muted, fontSize: 13 }}>{two.position(run.at + 1, run.plan.length)}</Mono>
          <LiveGlucose />
        </Row>
      </View>

      {resting ? (
        <Resting run={run} now={now} />
      ) : (
        // A new set starts from its own numbers.
        <SetCard key={`${run.at}`} run={run} p={p} now={now} />
      )}

      <View style={{ gap: space.xs, alignItems: 'center' }}>
        {next ? <Muted testID="next-exercise">{two.next(next.name)}</Muted> : null}
        <Row style={{ flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
          <Button compact variant="ghost" icon="play-back" label={two.previous} disabled={run.at === 0} style={run.at === 0 && { opacity: 0.4 }} onPress={() => put(backSet(run))} />
          <Button compact variant="ghost" icon="play-forward" label={two.skip} onPress={() => put(skipExercise(run))} />
        </Row>
      </View>

      <Sheet open={asking} title={two.leaveTitle} onClose={() => setAsking(false)} testID="leave-sheet">
        <Leaving run={run} onStay={() => setAsking(false)} onLeave={onLeave} onDrop={onDrop} />
      </Sheet>
    </Screen>
  );
}

function Leaving({ run, onStay, onLeave, onDrop }: { run: Run; onStay: () => void; onLeave: () => void; onDrop: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Muted>{two.leaveText}</Muted>
      <Button icon="play" label={two.keepGoing} onPress={onStay} />
      <Button variant="soft" icon="time-outline" label={two.later} onPress={onLeave} />
      {run.done.some(Boolean) && <Button variant="soft" icon="checkmark-done" label={two.finishEarly} onPress={() => put(finishRun(run, Date.now()))} />}
      <Button
        variant="danger"
        icon="trash-outline"
        label={armed ? two.dropConfirm : two.drop}
        onPress={() => {
          if (!armed) return setArmed(true);
          onDrop();
          useRun.getState().set(null);
        }}
      />
    </View>
  );
}

/** What a set asks for, the numbers to adjust, and the button that records it. */
function SetCard({ run, p, now }: { run: Run; p: PlanSet; now: number }) {
  const c = usePalette();
  const [got, setGot] = useState<SetDone>(() => plannedSet(p));
  const entries = useLists((s) => s.entries);
  const before = lastSets(sessionsOf(entries).map((e) => e.session), { id: p.itemId, text: p.name });
  const total = clockSec(p);
  const running = run.workUntil !== undefined;
  const leftSec = running ? secLeft(run.workUntil, now) : (run.workLeft ?? total);
  const done = (result: SetDone) => {
    unlockAudio();
    put(completeSet(run, result, Date.now()));
  };
  return (
    <Card testID="set-card" style={{ gap: space.lg, alignItems: 'center', paddingVertical: space.xl }}>
      <View style={{ gap: 4, alignItems: 'center' }}>
        <Mono style={{ color: c.accentText, fontSize: 13 }}>{[p.block, p.rounds > 1 ? two.roundOf(p.round, p.rounds) : ''].filter(Boolean).join(' · ')}</Mono>
        <Title numberOfLines={3} style={{ fontSize: 30, lineHeight: 36, textAlign: 'center' }}>
          {p.name}
        </Title>
        <Mono style={{ color: c.ink2 }}>{[p.sets > 1 ? two.setOf(p.set, p.sets) : '', exerciseText({ ...p, sets: 1 }).replace(/^1 × /, p.measure === 'reps' ? '× ' : '')].filter(Boolean).join(' · ')}</Mono>
        {p.note ? <Muted style={{ textAlign: 'center' }}>{p.note}</Muted> : null}
      </View>

      {p.measure === 'time' ? (
        <Clock value={leftSec / Math.max(1, total)} text={formatClock(leftSec)} label={p.name} sub={p.sides ? (leftSec > (p.sec ?? 0) ? '1 / 2' : '2 / 2') : undefined} />
      ) : null}
      <Row style={{ flexWrap: 'wrap', justifyContent: 'center', gap: space.lg }}>
        {p.measure === 'reps' && <StepperField big label={two.reps} name={two.reps} value={got.reps} onChange={(reps) => setGot({ ...got, reps: Math.round(reps) })} max={500} />}
        {p.measure === 'distance' && <StepperField big label={two.distance} name={two.distance} value={got.km} onChange={(km) => setGot({ ...got, km })} inc={0.1} max={500} unit="km" />}
        {(p.measure === 'reps' || p.kg) && p.measure !== 'distance' ? (
          <StepperField big label={two.weight} name={two.weight} value={got.kg ?? 0} onChange={(kg) => setGot({ ...got, kg: kg || undefined })} inc={kgInc} max={1000} unit="kg" />
        ) : null}
      </Row>
      {before ? <Muted style={{ textAlign: 'center', fontSize: 13 }}>{two.lastTime(setsText(before))}</Muted> : null}

      {p.measure === 'time' ? (
        <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button
            icon={running ? 'pause' : 'play'}
            label={running ? two.pause : two.go}
            onPress={() => {
              unlockAudio();
              put(running ? pauseWork(run, Date.now()) : startWork(run, Date.now()));
            }}
            style={{ minHeight: 56 }}
          />
          {/* Ended by hand: what was held counts. Never started: as planned. */}
          <Button variant="soft" icon="checkmark" label={two.done} onPress={() => done(leftSec < total ? { ...got, sec: Math.max(1, Math.round((total - leftSec) / (p.sides ? 2 : 1))) } : got)} style={{ minHeight: 56 }} />
        </Row>
      ) : (
        <Button icon="checkmark" label={p.sets > 1 ? two.setDone : two.done} onPress={() => done(got)} style={{ minHeight: 56, alignSelf: 'stretch' }} />
      )}
    </Card>
  );
}

function Resting({ run, now }: { run: Run; now: number }) {
  const c = usePalette();
  const p = run.plan[run.at];
  const left = secLeft(run.restUntil, now);
  const planned = run.plan[run.at - 1]?.rest ?? 0;
  return (
    <Card testID="rest-card" style={{ gap: space.lg, alignItems: 'center', paddingVertical: space.xl }}>
      <Clock value={left / Math.max(1, planned, left)} text={formatClock(left)} label={two.resting} sub={two.resting} warm />
      <Row style={{ justifyContent: 'center', gap: space.sm }}>
        <Button compact variant="soft" label="−15 s" onPress={() => put(addRest(run, -15, Date.now()))} />
        <Button compact variant="soft" label="+15 s" onPress={() => put(addRest(run, 15, Date.now()))} />
      </Row>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Body style={{ fontFamily: font.textMedium, textAlign: 'center' }}>{p.name}</Body>
        <Mono style={{ color: c.muted, fontSize: 13 }}>{[p.sets > 1 ? two.setOf(p.set, p.sets) : '', setsText([plannedSet(p)])].filter(Boolean).join(' · ')}</Mono>
      </View>
      <Button
        icon="play"
        label={two.skipRest}
        onPress={() => {
          unlockAudio();
          put(endRest(run));
        }}
        style={{ minHeight: 56, alignSelf: 'stretch' }}
      />
    </Card>
  );
}

/** A big countdown in a ring that empties. */
function Clock({ value, text, label, sub, warm }: { value: number; text: string; label: string; sub?: string; warm?: boolean }) {
  const c = usePalette();
  const px = 200;
  const r = px / 2 - 8;
  const round = 2 * Math.PI * r;
  return (
    <View style={{ width: px, height: px, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={px} height={px} style={{ position: 'absolute' }}>
        <Circle cx={px / 2} cy={px / 2} r={r} stroke={c.bgMuted} strokeWidth={12} fill="none" />
        <Circle
          cx={px / 2}
          cy={px / 2}
          r={r}
          stroke={warm ? c.warm : c.accent}
          strokeWidth={12}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${round} ${round}`}
          strokeDashoffset={round * (1 - Math.min(1, Math.max(0, value)))}
          transform={`rotate(-90 ${px / 2} ${px / 2})`}
        />
      </Svg>
      <Mono accessibilityRole="timer" accessibilityLabel={`${label} : ${text}`} style={{ fontFamily: font.monoMedium, fontSize: 44, lineHeight: 52 }}>
        {text}
      </Mono>
      {sub ? <Mono style={{ color: c.muted, fontSize: 13 }}>{sub}</Mono> : null}
    </View>
  );
}

/** The latest sensor or logged value, while it is recent. */
function LiveGlucose() {
  const c = usePalette();
  const entries = useGlucoseEntries();
  const settings = useDiabetes((s) => s.settings);
  const now = useNow().getTime();
  const last = latest(entries, 'glucose');
  if (!last || now - Date.parse(last.at) > 20 * 60_000) return null;
  const range = classify(last.value, settings);
  const low = range === 'low' || range === 'veryLow';
  return (
    <Row testID="live-glucose" style={{ gap: 4, flexShrink: 1 }}>
      <Icon name="water" size={14} color={rangeColor(c, range)} />
      <Mono style={{ flexShrink: 1, fontSize: 13, color: c.muted }}>
        <Text style={{ color: rangeColor(c, range), fontFamily: font.monoMedium }}>{num(formatGlucose(last.value, settings.unit))}</Text>
        {low ? ` · ${two.lowNow}` : ` ${settings.unit}`}
      </Mono>
    </Row>
  );
}

/* ---------- Finished ---------- */

function Summary({ run, onLeave }: { run: Run; onLeave: () => void }) {
  const c = usePalette();
  const entries = useLists((s) => s.entries);
  const [feeling, setFeeling] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  // The last set ends it: the time of reading the summary doesn't count.
  useEffect(() => {
    if (run.overAt === undefined) put(finishRun(run, Date.now()));
  }, [run]);
  const session = toSession(run, run.overAt ?? Date.now());
  const sum = totalsOf(session);
  const best = records(session, sessionsOf(entries).map((e) => e.session));
  const save = () => {
    onLeave();
    useLists.getState().saveSession(run.listId, { ...session, ...(feeling ? { feeling } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
    useRun.getState().set(null);
  };
  const drop = () => {
    onLeave();
    useRun.getState().set(null);
  };
  const back = () => put(run.at < run.plan.length ? { ...run, overAt: undefined } : backSet(run));
  return (
    <Screen>
      <PageHeader back title={run.name} onClose={back} />
      <View testID="workout-summary" style={{ alignItems: 'center', gap: space.sm }}>
        <Prop3D scene={sum.sets ? 'party' : 'dumbbell'} size={150} fallback={<Icon name="barbell-outline" size={48} color={c.accentText} />} />
        <Title style={{ textAlign: 'center' }}>{sum.sets ? two.finished : two.nothingDone}</Title>
      </View>
      {sum.sets > 0 && (
        <>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Stat label={two.duration}>{spanText(sum.sec)}</Stat>
            <Stat label={two.setsDone}>{`${sum.sets} / ${session.planned}`}</Stat>
            {sum.kg ? <Stat label={two.lifted}>{`${num(sum.kg)} kg`}</Stat> : null}
            {sum.km ? <Stat label={two.covered}>{`${num(sum.km)} km`}</Stat> : null}
          </Row>
          {best.map((b) => (
            <Row key={b.name} testID="record" style={{ gap: space.sm }}>
              <Icon name="trophy" size={20} color={c.warm} />
              <Body style={{ flex: 1, color: c.warm }}>{two.record(b.name, num(b.kg))}</Body>
            </Row>
          ))}
          <Card>
            <SessionDetail session={session} />
          </Card>
          <View style={{ gap: space.sm }}>
            <Eyebrow>{two.feeling}</Eyebrow>
            <Segments options={FEELINGS.map((f) => ({ key: String(f), label: two.feelings[f - 1] }))} value={String(feeling ?? '')} onChange={(f) => setFeeling(Number(f))} />
          </View>
          <Row>
            <Field label={two.note.split(' (')[0]} value={note} onChangeText={setNote} multiline />
          </Row>
        </>
      )}
      <View style={{ gap: space.sm }}>
        {sum.sets > 0 ? <Button icon="checkmark" label={two.save} onPress={save} style={{ minHeight: 56 }} /> : null}
        {run.at < run.plan.length ? <Button variant="soft" icon="play" label={two.keepGoing} onPress={back} /> : null}
        {sum.sets === 0 ? <Button variant="soft" icon="close" label={two.drop} onPress={drop} /> : null}
      </View>
    </Screen>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  const c = usePalette();
  return (
    <Card style={{ flexGrow: 1, flexBasis: '45%', padding: space.md, gap: 2 }}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Mono style={{ fontFamily: font.monoMedium, fontSize: 20, color: c.ink }}>{children}</Mono>
    </Card>
  );
}
