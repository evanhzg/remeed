import { type ComponentRef, useRef, useState } from 'react';
import { Platform, Pressable, Switch, TextInput, View } from 'react-native';
import { ChipBar } from '@/components/Flow';
import { Segments, Sheet } from '@/components/GoalsBits';
import { Repeat } from '@/components/GoalsSheets';
import { StepperField } from '@/components/StepperField';
import { Body, Button, Field, Icon, inputLook, Mono, Muted, pressedState, Row, SaveBar, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { EXERCISES, type Group, GROUPS } from '@/lib/exercises';
import { MAX_CHAPTER } from '@/lib/goals';
import { isFr, t, two } from '@/lib/i18n';
import { type List, type ListItem, normalize } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { kgInc, secInc } from '@/lib/steps';
import { forgetTyped, typedFields } from '@/lib/useScreenHeading';
import { formatClock, MAX_TIMER_SEC, parseDuration } from '@/lib/timers';
import { DEFAULT_EXERCISE, type Exercise, exerciseOf, MEASURES, withMeasure } from '@/lib/workout';
import { exerciseText } from '@/lib/workoutText';
import { useConfirm } from '@/lib/useConfirm';

/* ---------- Choosing exercises ---------- */

/** The catalogue, by group or by name; a tap adds, so several go in at once. Any other name makes one's own. */
export function ExercisePicker({ list, block, onClose }: { list: List; block: string | null; onClose: () => void }) {
  return (
    <Sheet open={block !== null} title={block ? `${two.addExercise} · ${block}` : two.addExercise} onClose={onClose} testID="exercise-picker">
      {block !== null && <Picker listId={list.id} block={block} />}
    </Sheet>
  );
}

function Picker({ listId, block }: { listId: string; block: string }) {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [group, setGroup] = useState<Group | 'all'>('all');
  // What this visit added, so that each tap shows.
  const [added, setAdded] = useState<Record<string, number>>({});
  const q = normalize(query);
  const nameOf = (e: (typeof EXERCISES)[number]) => (isFr ? e.fr : e.en);
  const found = EXERCISES.filter((e) => (group === 'all' || e.group === group) && (!q || normalize(`${e.fr} ${e.en}`).includes(q)));
  const own = query.trim();
  const known = EXERCISES.some((e) => normalize(nameOf(e)) === q);
  const box = useRef<ComponentRef<typeof View>>(null);
  const add = (key: string, text: string, ex: Exercise) => {
    // What was typed has served: closing the sheet drops nothing now.
    forgetTyped(typedFields(box.current));
    useLists.getState().addExercise(listId, text, ex, block || undefined);
    setAdded((a) => ({ ...a, [key]: (a[key] ?? 0) + 1 }));
  };
  return (
    <View ref={box} style={{ gap: space.md }}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={two.search}
        placeholder={two.search}
        placeholderTextColor={c.muted}
        maxLength={80}
        style={[
          { minHeight: size.tap, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17 },
          inputLook(c, focused),
          Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
        ]}
      />
      <ChipBar>
        {(['all', ...GROUPS] as const).map((g) => (
          <Button key={g} compact variant={g === group ? 'primary' : 'soft'} label={g === 'all' ? two.all : two.groups[g]} {...pressedState(g === group)} onPress={() => setGroup(g)} />
        ))}
      </ChipBar>
      <View>
        {own && !known ? (
          <Line label={two.own(own)} icon="create-outline" count={added[`own:${q}`]} onPress={() => add(`own:${q}`, own, DEFAULT_EXERCISE)} />
        ) : null}
        {found.map((e) => (
          <Line key={e.id} label={nameOf(e)} hint={exerciseText(e.ex)} icon="add" count={added[e.id]} onPress={() => add(e.id, nameOf(e), e.ex)} />
        ))}
        {found.length === 0 && !own ? <Muted>{two.noMatch}</Muted> : null}
      </View>
    </View>
  );
}

function Line({ label, hint, icon, count, onPress }: { label: string; hint?: string; icon: 'add' | 'create-outline'; count?: number; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, × ${count}` : label}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
      <Icon name={count ? 'checkmark-circle' : icon} size={22} color={count ? c.success : c.accentText} />
      <Body style={{ flex: 1 }}>{label}</Body>
      <Mono style={{ color: count ? c.success : c.muted, fontSize: 13 }}>{count && count > 1 ? `× ${count}` : (hint ?? '')}</Mono>
    </Pressable>
  );
}

/* ---------- One exercise ---------- */

/** Sets, reps, weight, time, distance, rest; repeat it elsewhere; delete (second tap). */
export function ExerciseSheet({ item, blocks, onClose }: { item: ListItem | undefined; blocks: string[]; onClose: () => void }) {
  return (
    <Sheet open={!!item} title={item?.text ?? ''} onClose={onClose} testID="exercise-sheet">
      {item && <ExerciseForm key={item.id} item={item} blocks={blocks} onClose={onClose} />}
    </Sheet>
  );
}

const restFormat = (s: number) => (s ? formatClock(s) : '0');
const restParse = (text: string) => (/^0*$/.test(text.trim()) ? 0 : parseDuration(text));

function ExerciseForm({ item, blocks, onClose }: { item: ListItem; blocks: string[]; onClose: () => void }) {
  const c = usePalette();
  const [name, setName] = useState(item.text);
  const [note, setNote] = useState(item.note ?? '');
  const [x, setX] = useState<Exercise>(exerciseOf(item));
  const [armed, press] = useConfirm();
  const put = (p: Partial<Exercise>) => setX((old) => ({ ...old, ...p }));
  const dirty = name !== item.text || note !== (item.note ?? '') || JSON.stringify(x) !== JSON.stringify(exerciseOf(item));
  const { edit, duplicateEntry, removeEntry } = useLists.getState();
  const save = () => {
    if (!name.trim() || !dirty) return;
    edit(item.id, { text: name.trim(), note: note.trim() || undefined, ex: { ...x, kg: x.kg || undefined, sides: x.sides || undefined } });
    onClose();
  };
  return (
    <View style={{ gap: space.lg }}>
      <Row>
        <Field label={two.name} value={name} onChangeText={setName} maxLength={80} />
      </Row>
      <Segments options={MEASURES.map((m) => ({ key: m, label: two.measures[m] }))} value={x.measure} onChange={(m) => setX(withMeasure(x, m))} />
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start', gap: space.lg }}>
        <StepperField label={two.sets} name={two.sets} value={x.sets} onChange={(v) => put({ sets: Math.round(v) })} min={1} max={30} />
        {x.measure === 'reps' && <StepperField label={two.reps} name={two.reps} value={x.reps} onChange={(v) => put({ reps: Math.round(v) })} min={1} max={500} />}
        {x.measure === 'time' && <StepperField label={two.time} name={two.time} value={x.sec} onChange={(sec) => put({ sec })} inc={secInc} min={5} max={MAX_TIMER_SEC} format={formatClock} parse={parseDuration} />}
        {x.measure === 'distance' && <StepperField label={two.distance} name={two.distance} value={x.km} onChange={(km) => put({ km })} inc={0.5} min={0.1} max={500} unit="km" />}
        <StepperField label={two.rest} name={two.rest} value={x.rest} onChange={(rest) => put({ rest })} inc={15} max={1800} format={restFormat} parse={restParse} />
        {x.measure !== 'distance' && (
          <View style={{ gap: 4 }}>
            <StepperField label={two.weight} name={two.weight} value={x.kg ?? 0} onChange={(kg) => put({ kg })} inc={kgInc} max={1000} unit="kg" />
            <Muted style={{ fontSize: 13 }}>{two.bodyweight}</Muted>
          </View>
        )}
      </Row>
      {x.measure !== 'distance' && (
        <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Body>{two.sides}</Body>
            <Muted style={{ fontSize: 13 }}>{two.sidesHint}</Muted>
          </View>
          <Switch
            accessibilityLabel={two.sides}
            value={!!x.sides}
            onValueChange={(sides) => put({ sides })}
            trackColor={{ true: c.accent, false: c.lineDefault }}
            thumbColor={c.surface}
            {...({ activeThumbColor: c.surface } as object)}
          />
        </Row>
      )}
      <Row>
        <Field label={two.note} value={note} onChangeText={setNote} multiline />
      </Row>
      <Repeat
        chapter={item.chapter}
        chapters={blocks}
        onGo={(to) => {
          onClose();
          duplicateEntry(item.id, to);
        }}
      />
      <Button
        compact
        variant="danger"
        icon="trash-outline"
        label={armed ? t.confirmDelete : two.deleteExercise}
        onPress={() =>
          press(() => {
            onClose();
            removeEntry(item.id);
          })
        }
        style={{ alignSelf: 'flex-start' }}
      />
      <SaveBar inline icon="checkmark" onSave={save} disabled={!name.trim() || !dirty} />
    </View>
  );
}

/* ---------- One block ---------- */

/** Name and rounds; duplicate; delete with its exercises (second tap). `name` null: a new block, undefined: closed. */
export function BlockSheet({ list, name, blocks, onClose }: { list: List; name: string | null | undefined; blocks: string[]; onClose: () => void }) {
  return (
    <Sheet open={name !== undefined} title={name ?? two.newBlock} onClose={onClose} testID="block-sheet">
      {name !== undefined && <BlockForm list={list} name={name} blocks={blocks} onClose={onClose} />}
    </Sheet>
  );
}

function BlockForm({ list, name, blocks, onClose }: { list: List; name: string | null; blocks: string[]; onClose: () => void }) {
  const was = list.chapters?.find((x) => x.name === name)?.rounds ?? 1;
  const [title, setTitle] = useState(name ?? '');
  const [rounds, setRounds] = useState(was);
  const [armed, press] = useConfirm();
  const clean = title.trim();
  const taken = clean !== name && blocks.includes(clean);
  const ok = !!clean && !taken && (clean !== name || rounds !== was);
  const { saveBlock, duplicateBlock, deleteBlock } = useLists.getState();
  const save = () => {
    if (!ok) return;
    saveBlock(list.id, name, { name: clean, rounds });
    onClose();
  };
  const leave = (act: () => void) => () => {
    onClose();
    act();
  };
  return (
    <View style={{ gap: space.lg }}>
      <Row>
        <Field label={two.blockName} value={title} onChangeText={setTitle} maxLength={MAX_CHAPTER} onSubmitEditing={save} />
      </Row>
      <View style={{ gap: 6 }}>
        <StepperField label={two.rounds} name={two.rounds} value={rounds} onChange={(v) => setRounds(Math.round(v))} min={1} max={20} />
        <Muted style={{ fontSize: 13 }}>{two.roundsHint}</Muted>
      </View>
      {name && (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button compact variant="soft" icon="copy-outline" label={two.duplicateBlock} onPress={leave(() => duplicateBlock(list.id, name))} />
          <Button compact variant="danger" icon="trash-outline" label={armed ? t.confirmDelete : two.deleteBlock} onPress={() => press(leave(() => deleteBlock(list.id, name)))} />
        </Row>
      )}
      <SaveBar inline icon="checkmark" onSave={save} disabled={!ok} />
    </View>
  );
}
