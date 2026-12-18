import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { IconField, ItemIcon } from '@/components/ItemIcon';
import { Body, Button, Card, Empty, Field, FieldLabel, Mono, Row, SaveBar, usePalette, type IconName } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { TEMPLATES } from '@/lib/exercises';
import { isFr, t, tcs, tl, tm, two } from '@/lib/i18n';
import { type List, type ListItem, type ListKind, sortLists, splitEntries } from '@/lib/lists';
import { useLists, useListsReady } from '@/lib/listsStore';
import { blocksOf, buildPlan, estimateSec, exercisesOf, sessionsOf } from '@/lib/workout';
import { dayText } from '@/lib/workoutText';

export const LIST_ICONS: Record<ListKind, IconName> = { groceries: 'cart-outline', pharmacy: 'medkit-outline', todo: 'checkbox-outline', custom: 'list-outline', workout: 'barbell-outline' };

/** Plan → Listes: one card per list. */
export function ListsPanel() {
  const ready = useListsReady();
  const lists = useLists((s) => s.lists);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ListKind>('groceries');
  // Workouts: a ready-made routine to start from, '' = blank.
  const [template, setTemplate] = useState('full');
  if (!ready) return null;
  const model = kind === 'workout' ? TEMPLATES.find((x) => x.id === template) : undefined;
  // A routine started from a model is named after it unless told otherwise.
  const title = name.trim() || (model ? (isFr ? model.fr : model.en) : '');

  const create = () => {
    if (!title) return;
    const id = kind === 'workout' ? useLists.getState().addRoutine(title, template || undefined) : useLists.getState().addList(title, kind);
    setAdding(false);
    setName('');
    router.push(`/lists/${id}`);
  };

  return (
    <View style={{ gap: space.sm }}>
      {lists.length === 0 && <Empty icon="list-outline" scene="circle" title={tl.noLists} />}
      {sortLists(lists).map((l) => (
        <ListCard key={l.id} list={l} />
      ))}
      {adding ? (
        <Card style={{ gap: space.md }}>
          <Row>
            <Field label={tl.listName} value={name} onChangeText={setName} onSubmitEditing={create} autoFocus placeholder={model ? title : undefined} />
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {(['groceries', 'pharmacy', 'todo', 'workout', 'custom'] as const).map((k) => (
              <Button key={k} compact variant={k === kind ? 'primary' : 'soft'} icon={LIST_ICONS[k]} label={k === 'pharmacy' ? tcs.pharmacy : k === 'workout' ? two.kind : tl.kinds[k]} aria-pressed={k === kind} onPress={() => setKind(k)} />
            ))}
          </Row>
          {kind === 'workout' && (
            <View style={{ gap: space.sm }}>
              <FieldLabel>{two.startFrom}</FieldLabel>
              <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
                {[...TEMPLATES, { id: '', fr: two.blank, en: two.blank }].map((m) => (
                  <Button key={m.id} compact variant={m.id === template ? 'primary' : 'soft'} label={isFr ? m.fr : m.en} aria-pressed={m.id === template} onPress={() => setTemplate(m.id)} />
                ))}
              </Row>
            </View>
          )}
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button compact variant="ghost" label={tm.cancel} onPress={() => setAdding(false)} />
            <Button compact icon="checkmark" label={tl.create} disabled={!title} onPress={create} />
          </Row>
        </Card>
      ) : (
        <Button variant="soft" icon="add" label={tl.newList} onPress={() => setAdding(true)} />
      )}
    </View>
  );
}

/** "6 exercices · environ 35 min · dernière : lundi". */
function routineFacts(list: List, entries: ListItem[]): string {
  const items = exercisesOf(entries, list.id);
  const last = sessionsOf(entries, list.id)[0];
  return [two.facts(items.length, Math.max(1, Math.round(estimateSec(buildPlan(blocksOf(list.chapters, items))) / 60))), last ? two.lastDone(dayText(last.session.startedAt)) : ''].filter(Boolean).join(' · ');
}

function ListCard({ list }: { list: List }) {
  const c = usePalette();
  const entries = useLists((s) => s.entries);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(list.name);
  const [confirm, setConfirm] = useState(false);
  const { open, home, done } = splitEntries(entries, list.id);
  const total = open.length + home.length + done.length;
  const rename = () => {
    if (!name.trim() || name.trim() === list.name.trim()) return;
    useLists.getState().renameList(list.id, name);
    setEditing(false);
  };

  return (
    <Card testID="list-card" style={{ paddingVertical: space.md, gap: space.sm }}>
      <Row>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/lists/${list.id}`)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minHeight: size.tap }}>
          <View style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: c.bgMuted, alignItems: 'center', justifyContent: 'center' }}>
            <ItemIcon name={list.icon ?? LIST_ICONS[list.kind]} size={20} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Body style={{ fontSize: 17 }} numberOfLines={1}>
              {list.name}
            </Body>
            <Mono style={{ color: c.muted, fontSize: 12 }}>{list.kind === 'workout' ? routineFacts(list, entries) : total ? `${tl.left(open.length)} · ${tl.progress(done.length, total)}` : tl.empty}</Mono>
            {total > 0 && list.kind !== 'workout' && (
              <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: c.bgMuted, overflow: 'hidden' }}>
                <View style={{ height: 4, width: `${(done.length / total) * 100}%`, backgroundColor: c.success }} />
              </View>
            )}
          </View>
        </Pressable>
        <Button
          compact
          variant="ghost"
          icon="ellipsis-horizontal"
          accessibilityLabel={tl.options(list.name)}
          onPress={() => {
            setName(list.name);
            setConfirm(false);
            setEditing(!editing);
          }}
        />
      </Row>
      {editing && (
        <View style={{ gap: space.sm }}>
          <Row>
            <Field label={tl.listName} value={name} onChangeText={setName} onSubmitEditing={rename} />
          </Row>
          <IconField value={list.icon} auto={LIST_ICONS[list.kind]} onChange={(icon) => useLists.getState().setListIcon(list.id, icon)} />
          <SaveBar inline icon="checkmark" label={tl.rename} onSave={rename} disabled={!name.trim() || name.trim() === list.name.trim()} />
          <Row>
            <Button
              compact
              variant="danger"
              icon="trash-outline"
              label={confirm ? t.confirmDelete : tl.deleteList}
              onPress={() => (confirm ? useLists.getState().removeList(list.id) : setConfirm(true))}
            />
          </Row>
        </View>
      )}
    </Card>
  );
}
