import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { rangeColor, useNow } from '@/components/diabetes';
import { PageSummary } from '@/components/Flow';
import { IconField, ItemIcon } from '@/components/ItemIcon';
import { LIST_ICONS } from '@/components/ListsPanel';
import { Prop3D } from '@/components/Prop3D';
import { Reorder } from '@/components/Reorder';
import { BlockSheet, ExercisePicker, ExerciseSheet } from '@/components/RoutineSheets';
import { Body, Button, Card, Eyebrow, Field, FieldLabel, goBack, H2, Icon, Mono, Muted, PageHeader, pressedState, Row, SaveBar, Screen, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { unlockAudio } from '@/lib/alarm';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { classify, formatGlucose, latest } from '@/lib/diabetes';
import { isLow } from '@/lib/medSafety';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, t, tl, tst, two } from '@/lib/i18n';
import type { List, ListItem } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { numberOf } from '@/lib/outline';
import { usePump } from '@/lib/usePump';
import { type Block, blocksOf, buildPlan, estimateSec, exerciseOf, exercisesOf, type Session, sessionsOf, startRun, thisWeek, totalsOf } from '@/lib/workout';
import { useRun } from '@/lib/workoutStore';
import { dayText, exerciseText, setsText, spanText } from '@/lib/workoutText';
import { useConfirm } from '@/lib/useConfirm';

export const playPath = (listId: string) => `/lists/play/${listId}` as Href;

/** A workout routine: start it, plan its days, build it block by block, and look back at what was done. */
export function RoutineScreen({ list }: { list: List }) {
  const c = usePalette();
  const entries = useLists((s) => s.entries);
  const run = useRun((s) => s.run);
  const [options, setOptions] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [block, setBlock] = useState<string | null | undefined>(undefined);

  const items = exercisesOf(entries, list.id);
  const blocks = blocksOf(list.chapters, items);
  const names = blocks.map((b) => b.name).filter(Boolean);
  const plan = buildPlan(blocks);
  const sessions = sessionsOf(entries, list.id);
  const week = thisWeek(sessions.map((s) => s.session), Date.now());
  const mine = run?.listId === list.id;

  const start = () => {
    // iOS lets sound start only from a tap: now, for the end of each rest.
    unlockAudio();
    if (!mine) useRun.getState().set(startRun(list, plan, Date.now()));
    router.push(playPath(list.id));
  };

  return (
    <Screen>
      <PageHeader
        back
        mark={<ItemIcon name={list.icon ?? LIST_ICONS.workout} size={20} />}
        title={list.name}
        onClose={() => goBack('/plan?tab=lists')}
        right={
          <Row style={{ gap: 0 }}>
            <DiscussionButton kind="list" id={list.id} title={list.name} />
            <Button variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tl.options(list.name)} aria-expanded={options} onPress={() => setOptions(!options)} />
          </Row>
        }
      />
      <PageSummary facts={[two.facts(items.length, Math.max(1, Math.round(estimateSec(plan) / 60))), week ? two.week(week) : ''].filter(Boolean).join(' · ')} />
      {options && <Options list={list} onClose={() => setOptions(false)} />}

      {/* While reordering, only the order is on screen. */}
      {ordering ? null : plan.length > 0 || mine ? (
        <View style={{ gap: space.md }}>
          <GlucoseNote />
          {run && !mine ? (
            <Row style={{ flexWrap: 'wrap' }}>
              <Muted style={{ flexShrink: 1 }}>{two.otherRun(run.name)}</Muted>
              <Button compact variant="soft" icon="play" label={two.resumeOf(run.name)} onPress={() => router.push(playPath(run.listId))} />
            </Row>
          ) : (
            <Button icon="play" label={mine ? two.resume : two.start} onPress={start} style={{ minHeight: 56 }} />
          )}
        </View>
      ) : (
        <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
          <Prop3D scene="dumbbell" size={132} fallback={<Icon name="barbell-outline" size={40} color={c.accentText} />} />
          <H2 style={{ textAlign: 'center' }}>{two.emptyTitle}</H2>
          <Muted style={{ textAlign: 'center' }}>{two.emptyHint}</Muted>
          <Button icon="add" label={two.addExercise} onPress={() => setAdding(names[0] ?? '')} />
        </Card>
      )}

      {!ordering && <Days list={list} />}

      {(items.length > 0 || names.length > 0) && (
        <View style={{ gap: space.md }}>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {items.length + names.length > 1 && (
              <Button compact variant={ordering ? 'primary' : 'ghost'} icon={ordering ? 'checkmark' : 'swap-vertical'} label={ordering ? tst.reorderDone : tst.reorder} onPress={() => setOrdering(!ordering)} />
            )}
            {!ordering && <Button compact variant="ghost" icon="add" label={two.addBlock} onPress={() => setBlock(null)} />}
          </Row>
          {ordering ? (
            <View style={{ gap: space.sm }}>
              <Muted style={{ fontSize: 13 }}>{tst.reorderHint}</Muted>
              <Reorder
                sections={blocks.map((b) => ({ key: b.name, ids: b.exercises.map((e) => e.id) }))}
                label={(id) => items.find((e) => e.id === id)?.text ?? ''}
                noSection={two.noBlock}
                onChange={(next) => useLists.getState().arrange(list.id, next)}
              />
            </View>
          ) : (
            blocks.map((b, i) => (
              <BlockView key={b.name || '_'} block={b} n={b.name ? i : undefined} alone={names.length === 0} onOpen={setOpen} onAdd={() => setAdding(b.name)} onEdit={() => setBlock(b.name)} />
            ))
          )}
        </View>
      )}

      <History sessions={sessions} />

      <ExercisePicker list={list} block={adding} onClose={() => setAdding(null)} />
      <ExerciseSheet item={items.find((e) => e.id === open)} blocks={names} onClose={() => setOpen(null)} />
      <BlockSheet list={list} name={block} blocks={names} onClose={() => setBlock(undefined)} />
    </Screen>
  );
}

/** Rename, duplicate, delete (second tap). */
function Options({ list, onClose }: { list: List; onClose: () => void }) {
  const [name, setName] = useState(list.name);
  const [armed, press] = useConfirm();
  const { renameList, duplicateRoutine, removeList } = useLists.getState();
  const ok = !!name.trim() && name.trim() !== list.name;
  const save = () => {
    if (!ok) return;
    renameList(list.id, name);
    onClose();
  };
  return (
    <Card style={{ gap: space.md }}>
      <Row>
        <Field label={tl.listName} value={name} onChangeText={setName} onSubmitEditing={save} />
      </Row>
      <IconField value={list.icon} auto={LIST_ICONS.workout} onChange={(icon) => useLists.getState().setListIcon(list.id, icon)} />
      <SaveBar inline icon="checkmark" label={tl.rename} onSave={save} disabled={!ok} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button
          compact
          variant="soft"
          icon="copy-outline"
          label={two.duplicate}
          onPress={() => {
            onClose();
            const id = duplicateRoutine(list.id);
            if (id) router.replace(`/lists/${id}` as Href);
          }}
        />
        <Button
          compact
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : tl.deleteList}
          onPress={() =>
            press(() => {
              goBack('/plan?tab=lists');
              if (useRun.getState().run?.listId === list.id) useRun.getState().set(null);
              removeList(list.id);
            })
          }
        />
      </Row>
    </Card>
  );
}

/** For someone who logs glucose: where it stands, and what effort does to it. Nothing for anyone else. */
function GlucoseNote() {
  const c = usePalette();
  const entries = useGlucoseEntries();
  const settings = useDiabetes((s) => s.settings);
  const pump = usePump();
  const now = useNow().getTime();
  const last = latest(entries, 'glucose');
  if (!last) return null;
  const min = Math.max(0, Math.floor((now - Date.parse(last.at)) / 60_000));
  const range = classify(last.value, settings);
  const low = min <= 30 && isLow(last.value, settings);
  return (
    <Card testID="glucose-note" style={[{ padding: space.md, gap: space.xs }, low && { backgroundColor: c.dangerSoft, borderColor: c.danger }]}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 0 }}>
        <Body style={{ fontFamily: font.textMedium }}>{two.glucoseTitle}</Body>
        {min <= 180 ? (
          <Mono style={{ color: c.muted, fontSize: 13 }}>
            <Text style={{ color: rangeColor(c, range), fontFamily: font.monoMedium, fontSize: 16 }}>{`${num(formatGlucose(last.value, settings.unit))} `}</Text>
            {`${settings.unit} · ${t.ago(min)}`}
          </Mono>
        ) : null}
      </Row>
      {low ? <Body style={{ color: c.danger }}>{two.lowNow}</Body> : null}
      <Muted style={{ fontSize: 13 }}>{[two.glucoseHint, pump ? two.pumpHint : '', two.notAdvice].filter(Boolean).join(' ')}</Muted>
    </Card>
  );
}

/** The week days it is planned for, Monday first. */
function Days({ list }: { list: List }) {
  const c = usePalette();
  const days = list.days ?? [];
  return (
    <View style={{ gap: space.sm }}>
      <FieldLabel>{two.days}</FieldLabel>
      <Row style={{ gap: 6 }}>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const on = days.includes(d);
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={two.dayNames[d]}
              {...pressedState(on)}
              onPress={() => useLists.getState().setDays(list.id, on ? days.filter((x) => x !== d) : [...days, d])}
              style={{ flex: 1, maxWidth: 56, height: size.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.bgMuted }}>
              <Mono style={{ color: on ? c.onAccent : c.ink }}>{two.dayShort[d]}</Mono>
            </Pressable>
          );
        })}
      </Row>
      <Muted style={{ fontSize: 13 }}>{two.daysHint}</Muted>
    </View>
  );
}

/** A numbered block: its exercises, one tap to change any of them, and one to add. */
function BlockView({ block, n, alone, onOpen, onAdd, onEdit }: { block: Block; n?: number; alone: boolean; onOpen: (id: string) => void; onAdd: () => void; onEdit: () => void }) {
  const c = usePalette();
  return (
    <Card testID="block" style={{ paddingVertical: space.sm, gap: 0 }}>
      {!alone && (
        <Row style={{ minHeight: size.tap, gap: space.sm }}>
          {n !== undefined && <Mono style={{ color: c.accentText, fontFamily: font.monoMedium, fontSize: 16 }}>{n + 1}</Mono>}
          <Body numberOfLines={1} style={{ flex: 1, fontFamily: font.textMedium, fontSize: 17, color: block.name ? c.ink : c.muted }}>
            {block.name || two.noBlock}
          </Body>
          {block.rounds > 1 && (
            <View style={{ paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.accentSoft }}>
              <Mono style={{ color: c.accentText, fontSize: 12 }}>{two.roundsOf(block.rounds)}</Mono>
            </View>
          )}
          {block.name ? <Button compact variant="ghost" icon="create-outline" accessibilityLabel={two.editBlock(block.name)} onPress={onEdit} /> : null}
        </Row>
      )}
      {block.exercises.map((e, i) => (
        <ExerciseRow key={e.id} item={e} n={numberOf(n, i)} first={alone && i === 0} onPress={() => onOpen(e.id)} />
      ))}
      {block.exercises.length === 0 && <Muted style={{ fontSize: 13 }}>{two.emptyBlock}</Muted>}
      <Button
        compact
        variant="ghost"
        icon="add"
        label={two.addExercise}
        accessibilityLabel={block.name ? `${two.addExercise} · ${block.name}` : two.addExercise}
        onPress={onAdd}
        style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
      />
    </Card>
  );
}

function ExerciseRow({ item, n, first, onPress }: { item: ListItem; n: string; first: boolean; onPress: () => void }) {
  const c = usePalette();
  const x = exerciseOf(item);
  const sub = [exerciseText(x), x.rest ? two.restOf(spanClock(x.rest)) : ''].filter(Boolean).join(' · ');
  return (
    <Pressable
      testID="exercise"
      accessibilityRole="button"
      accessibilityLabel={`${n}. ${item.text}, ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
      <Mono style={{ minWidth: 28, color: c.muted, fontSize: 13 }}>{n}</Mono>
      <View style={{ flex: 1, gap: 2 }}>
        <Body>{item.text}</Body>
        <Mono style={{ color: c.muted, fontSize: 12 }}>{sub}</Mono>
        {item.note ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{item.note}</Mono> : null}
      </View>
      <Icon name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  );
}

/** "45 s", "1:30". */
const spanClock = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

const SHOWN = 5;

function History({ sessions }: { sessions: (ListItem & { session: Session })[] }) {
  const [all, setAll] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{two.history}</Eyebrow>
      {sessions.length === 0 ? <Muted>{two.noHistory}</Muted> : null}
      {sessions.length > 0 && (
        <Card style={{ paddingVertical: space.xs, gap: 0 }}>
          {(all ? sessions : sessions.slice(0, SHOWN)).map((e, i) => (
            <SessionRow key={e.id} id={e.id} session={e.session} first={i === 0} />
          ))}
        </Card>
      )}
      {!all && sessions.length > SHOWN ? <Button compact variant="ghost" label={two.seeAll(sessions.length)} onPress={() => setAll(true)} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  );
}

function SessionRow({ id, session, first }: { id: string; session: Session; first: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const [armed, press] = useConfirm();
  const sum = totalsOf(session);
  const when = dayText(session.startedAt);
  return (
    <View testID="session" style={{ borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Body>{when}</Body>
          <Mono style={{ color: c.muted, fontSize: 12 }}>
            {[spanText(sum.sec), two.setsCount(sum.sets, session.planned), sum.kg ? `${num(sum.kg)} kg` : '', sum.km ? `${num(sum.km)} km` : '', session.feeling ? two.feelings[session.feeling - 1] : ''].filter(Boolean).join(' · ')}
          </Mono>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
      </Pressable>
      {open && (
        <View style={{ gap: space.sm, paddingBottom: space.md }}>
          <SessionDetail session={session} />
          {session.note ? <Muted>{session.note}</Muted> : null}
          <Button
            compact
            variant="danger"
            icon="trash-outline"
            label={armed ? t.confirmDelete : t.delete}
            accessibilityLabel={armed ? t.confirmDelete : two.deleteSession(when)}
            onPress={() => press(() => useLists.getState().removeEntry(id))}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
    </View>
  );
}

/** Exercise by exercise, what was done. */
export function SessionDetail({ session }: { session: Session }) {
  const c = usePalette();
  return (
    <View style={{ gap: 6 }}>
      {session.exercises.map((x) => (
        <Row key={x.itemId} style={{ justifyContent: 'space-between', alignItems: 'baseline', gap: space.md }}>
          <Body style={{ flexShrink: 1 }}>{x.name}</Body>
          <Mono style={{ flexShrink: 1, textAlign: 'right', color: c.ink2, fontSize: 13 }}>{setsText(x.sets)}</Mono>
        </Row>
      ))}
    </View>
  );
}
