import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ConditionPicker } from '@/components/ConditionPicker';
import { Chip } from '@/components/diabetes';
import { Label, Segments, Sheet } from '@/components/GoalsBits';
import { ColorSwatches } from '@/components/PersonColors';
import { Body, Button, Card, Eyebrow, Field, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { knownConditions } from '@/lib/care';
import { tfor } from '@/lib/forText';
import { countFor, livePeople, MAX_PEOPLE, nextColor, type Person, type PersonKind, type ShowFor, SWITCH_CHIPS, type Tag, tagOf, tagsIn } from '@/lib/people';
import { useSharedStock } from '@/lib/householdApi';
import { usePeople } from '@/lib/peopleStore';
import { useShowFor, useShowForStore } from '@/lib/showForStore';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';
import { tnav } from '@/lib/i18n';
import { tplan } from '@/lib/planText';
import { useLists } from '@/lib/listsStore';
import { tun } from '@/lib/undoText';

/** The main person's name, as things call them: "Me" until renamed. */
export const useMainName = () => usePeople((s) => s.people?.main.name) || tfor.me;

/** Whom something is for: a coloured dot and the full name, so the name is never only a colour. */
export function NamePill({ tag }: { tag: Tag }) {
  const c = usePalette();
  return (
    <View
      accessible
      accessibilityLabel={tfor.forOf(tag.name)}
      testID="name-pill"
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, maxWidth: '100%', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: tag.color, backgroundColor: c.surface }}>
      <View aria-hidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tag.color }} />
      <Text style={{ flexShrink: 1, fontFamily: font.textMedium, fontSize: 13, color: c.ink }}>{tag.name}</Text>
    </View>
  );
}

/**
 * "For": the main person, each person and pet, then "+ Person", which opens a sheet over the form
 * (what was typed there stays). `choices`: someone else's stock, where only the tags already on it
 * may be picked, and nobody is added.
 */
export function ForRow({ value, onChange, choices }: { value?: Tag; onChange: (t: Tag | undefined) => void; choices?: Tag[] }) {
  const people = usePeople((s) => s.people);
  const main = useMainName();
  const [adding, setAdding] = useState(false);
  const tags = choices ?? livePeople(people).map(tagOf);
  // A tag from another device or the circle, not (yet) in the list: still shown, so it isn't dropped unseen.
  const shown = value && !tags.some((t) => t.id === value.id) ? [...tags, value] : tags;
  if (choices && !choices.length && !value) return null;
  return (
    <View testID="for-row" style={{ gap: space.sm }}>
      <Label>{tfor.forLabel}</Label>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {choices ? <Chip label={tfor.noName} on={!value} onPress={() => onChange(undefined)} /> : <Chip label={main} accessibilityLabel={tfor.forOf(main)} on={!value} onPress={() => onChange(undefined)} />}
        {shown.map((t) => (
          <Chip key={t.id} label={t.name} dot={t.color} accessibilityLabel={tfor.forOf(t.name)} on={value?.id === t.id} onPress={() => onChange(t)} />
        ))}
        {choices || livePeople(people).length >= MAX_PEOPLE ? null : <Chip label={`+ ${tfor.addChip}`} accessibilityLabel={tfor.addA11y} onPress={() => setAdding(true)} />}
      </Row>
      {adding ? (
        <PersonSheet
          onClose={() => setAdding(false)}
          onSaved={(p) => {
            setAdding(false);
            onChange(tagOf(p));
          }}
        />
      ) : null}
    </View>
  );
}

/** "For" on someone else's stock: the tags already used there, as their items carry them. */
export function SharedForRow({ owner, me, value, onChange }: { owner: string; me: string; value?: Tag; onChange: (t: Tag | undefined) => void }) {
  const stock = useSharedStock(owner, me);
  const choices = useMemo(() => tagsIn(stock.items), [stock.items]);
  return <ForRow value={value} onChange={onChange} choices={choices} />;
}

/**
 * Whose report or card this is: the main person, then each person and pet. Nothing until someone
 * has been added. `value`: 'main' or a person's id.
 */
export function PersonChoice({ value, onChange, label }: { value: string; onChange: (k: string) => void; label: string }) {
  const people = usePeople((s) => s.people);
  const main = useMainName();
  const live = livePeople(people);
  if (!live.length) return null;
  return (
    <View testID="person-choice" role="group" aria-label={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      <Chip label={main} on={value === 'main'} onPress={() => onChange('main')} />
      {live.map((p) => (
        <Chip key={p.id} label={p.name} dot={p.color} on={value === p.id} onPress={() => onChange(p.id)} />
      ))}
    </View>
  );
}

/** The name a choice of the switch goes by. */
export function useShowName(show: ShowFor): string {
  const people = usePeople((s) => s.people);
  const main = useMainName();
  return show === 'all' ? tfor.everyone : show === 'main' ? main : (livePeople(people).find((p) => p.id === show)?.name ?? tfor.everyone);
}

/**
 * Whose things Stock, Plan and Lists show (decision 3 A): one remembered choice for the three, with a
 * banner while it hides others. Nothing at all until someone has been added.
 */
export function PersonSwitch() {
  const c = usePalette();
  const people = usePeople((s) => s.people);
  const show = useShowFor();
  const main = useMainName();
  const name = useShowName(show);
  const [picking, setPicking] = useState(false);
  const live = livePeople(people);
  if (!live.length) return null;
  const set = (k: ShowFor) => useShowForStore.getState().setShow(k);
  const options: { key: ShowFor; label: string; dot?: string }[] = [{ key: 'all', label: tfor.everyone }, { key: 'main', label: main }, ...live.map((p) => ({ key: p.id, label: p.name, dot: p.color }))];
  return (
    <View testID="person-switch" style={{ gap: space.sm }}>
      {live.length > SWITCH_CHIPS ? (
        <Button compact variant="soft" icon="chevron-down" label={tfor.pickFor(name)} accessibilityLabel={`${tfor.showLabel}: ${name}`} onPress={() => setPicking(true)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <View role="group" aria-label={tfor.showLabel} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {options.map((o) => (
            <Chip key={o.key} label={o.label} dot={o.dot} on={show === o.key} onPress={() => set(o.key)} />
          ))}
        </View>
      )}
      {show !== 'all' ? (
        <Row testID="show-banner" role="status" style={{ flexWrap: 'wrap', gap: space.sm, alignItems: 'center', paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
          <Body style={{ flexShrink: 1, color: c.accentText }}>{tfor.only(name)}</Body>
          <Button compact variant="ghost" label={tfor.showAll} onPress={() => set('all')} />
        </Row>
      ) : null}
      {picking ? (
        <Sheet open title={tfor.showLabel} onClose={() => setPicking(false)} testID="show-sheet">
          <View role="group" aria-label={tfor.showLabel} style={{ gap: space.xs }}>
            {options.map((o) => (
              <Chip
                key={o.key}
                label={o.label}
                dot={o.dot}
                on={show === o.key}
                onPress={() => {
                  set(o.key);
                  setPicking(false);
                }}
              />
            ))}
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

/** "Retirer Mamie ? 1 article, 2 rappels et 1 liste restent, sans le nom." with the shared counts. */
function removeAsk(person: Person, items: { for?: Tag }[], reminders: { for?: Tag }[], lists: { for?: Tag }[]): string {
  const n = [countFor(person.id, items), countFor(person.id, reminders), countFor(person.id, lists)];
  const what = [n[0] ? tnav.items(n[0]) : '', n[1] ? tplan.reminders(n[1]) : '', n[2] ? tplan.lists(n[2]) : ''].filter(Boolean);
  return tfor.removeAsk(person.name, what, n[0] + n[1] + n[2]);
}

/** Adds a person or pet, or changes one (`person`): name, kind, colour, the conditions on their report, removal. */
export function PersonSheet({ person, onClose, onSaved }: { person?: Person; onClose: () => void; onSaved?: (p: Person) => void }) {
  const c = usePalette();
  const people = usePeople((s) => s.people);
  const [name, setName] = useState(person?.name ?? '');
  const [kind, setKind] = useState<PersonKind>(person?.kind ?? 'person');
  const [color, setColor] = useState(person?.color ?? nextColor(people));
  const [conditions, setConditions] = useState(knownConditions(person?.conditions));
  const [asking, setAsking] = useState(false);
  const items = useStore((s) => s.items);
  const reminders = useReminders((s) => s.reminders);
  const lists = useLists((s) => s.lists);
  const full = !person && livePeople(people).length >= MAX_PEOPLE;
  const ok = !!name.trim() && !full;

  const save = () => {
    if (!ok) return;
    const { add, change } = usePeople.getState();
    if (person) {
      // A pet has no conditions on its report.
      change(person.id, { name, kind, color, conditions: kind === 'person' ? conditions : undefined });
      onSaved?.(livePeople(usePeople.getState().people).find((p) => p.id === person.id)!);
    } else {
      const id = add({ name, kind, color });
      const made = id ? livePeople(usePeople.getState().people).find((p) => p.id === id) : undefined;
      if (made) onSaved?.(made);
    }
    onClose();
  };
  const remove = () => {
    if (!person) return;
    const had = (list: { id: string; for?: Tag }[]) => list.filter((x) => x.for?.id === person.id).map((x) => x.id);
    const ids = { items: had(useStore.getState().items), reminders: had(useReminders.getState().reminders), lists: had(useLists.getState().lists) };
    usePeople.getState().remove(person.id);
    useToast.getState().show({ text: tfor.removed(person.name), action: tun.undo, onUndo: () => usePeople.getState().restore(person, ids) });
    onClose();
  };

  return (
    <Sheet open title={person ? tfor.editTitle(person.name) : tfor.newTitle} onClose={onClose} testID="person-sheet">
      <Field label={tfor.name} value={name} onChangeText={setName} autoFocus={!person} maxLength={40} onSubmitEditing={save} returnKeyType="done" />
      <View style={{ gap: space.sm }}>
        <Label>{tfor.kindLabel}</Label>
        <Segments options={[{ key: 'person', label: tfor.kinds.person }, { key: 'pet', label: tfor.kinds.pet }]} value={kind} onChange={setKind} />
      </View>
      <View style={{ gap: space.sm }}>
        <Label>{tfor.color}</Label>
        <ColorSwatches value={color} onChange={(v) => v && setColor(v)} />
      </View>
      {person && kind === 'person' ? (
        <View style={{ gap: space.sm }}>
          <Label>{tfor.conditions}</Label>
          <Muted style={{ fontSize: 13 }}>{tfor.conditionsHint}</Muted>
          <ConditionPicker value={conditions} onChange={setConditions} chosenFirst />
        </View>
      ) : null}
      {full ? <Muted role="alert">{tfor.full}</Muted> : null}
      <Button testID="save-button" icon="checkmark" label={person ? tfor.save : tfor.add} disabled={!ok} onPress={save} />
      {person ? (
        asking ? (
          <View role="alert" style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.danger }}>
            <Body>{removeAsk(person, items, reminders, lists)}</Body>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button variant="danger" label={tfor.removeYes(person.name)} onPress={remove} />
              <Button variant="ghost" label={tfor.keep} onPress={() => setAsking(false)} />
            </Row>
          </View>
        ) : (
          <Button variant="ghost" icon="trash-outline" label={tfor.remove} onPress={() => setAsking(true)} />
        )
      ) : null}
    </Sheet>
  );
}

/**
 * The main person's name. Shown once the saved one is read (typing before would be overwritten), and
 * following the store (a name synced from another phone) whenever the field isn't being typed in.
 * Saved as it is typed, so leaving the page never loses it.
 */
function MainName() {
  const [ready, setReady] = useState(usePeople.persist.hasHydrated());
  useEffect(() => usePeople.persist.onFinishHydration(() => setReady(true)), []);
  const saved = usePeople((s) => s.people?.main.name ?? '');
  const [typed, setTyped] = useState<string | null>(null);
  if (!ready) return null;
  return (
    <Field
      label={tfor.mainName}
      value={typed ?? saved}
      maxLength={40}
      onFocus={() => setTyped(saved)}
      onBlur={() => setTyped(null)}
      onChangeText={(v) => {
        setTyped(v);
        usePeople.getState().renameMain(v);
      }}
    />
  );
}

/** Réglages › People: the main person's name, and the people and pets looked after. */
export function PeopleSettings() {
  const c = usePalette();
  const people = usePeople((s) => s.people);
  const [editing, setEditing] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const list = livePeople(people);
  return (
    <>
      <Muted>{tfor.intro}</Muted>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tfor.main}</Eyebrow>
        <Muted style={{ fontSize: 13 }}>{tfor.mainHint}</Muted>
        <MainName />
      </Card>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tfor.others}</Eyebrow>
        {list.length ? null : <Muted>{tfor.none}</Muted>}
        {list.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}, ${tfor.kinds[p.kind]}`}
            {...pressedState(false)}
            onPress={() => setEditing(p)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
            <View aria-hidden style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.color }} />
            <Body style={{ flex: 1 }}>{p.name}</Body>
            <Muted style={{ fontSize: 13 }}>{tfor.kinds[p.kind]}</Muted>
          </Pressable>
        ))}
        {list.length >= MAX_PEOPLE ? <Muted>{tfor.full}</Muted> : <Button variant="soft" icon="add" label={tfor.addA11y} onPress={() => setAdding(true)} />}
      </Card>
      {adding ? <PersonSheet onClose={() => setAdding(false)} /> : null}
      {editing ? <PersonSheet person={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
