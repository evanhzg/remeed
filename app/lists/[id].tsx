import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { DiscussionRow } from '@/components/CircleDiscussion';
import { ListEntryRow } from '@/components/ListEntryRow';
import { Reorder } from '@/components/Reorder';
import { RoutineScreen } from '@/components/Routine';
import { Body, Button, Eyebrow, goBack, Muted, PageHeader, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { t, tcs, tk, tl, tst } from '@/lib/i18n';
import { groupByAisle, sections, sortLists, suggest } from '@/lib/lists';
import { useLists, useListsReady } from '@/lib/listsStore';
import { useLiveSync } from '@/lib/liveSync';

export default function ListScreen() {
  const c = usePalette();
  const { id: param, add } = useLocalSearchParams<{ id: string; add?: string }>();
  // 'pharmacy' (used by push links) means the person's Pharmacie list, whatever its id.
  const alias = useLists((s) => (param === 'pharmacy' ? sortLists(s.lists).find((l) => l.kind === 'pharmacy')?.id : undefined));
  const id = alias ?? param;
  useLiveSync();
  const ready = useListsReady();
  const list = useLists((s) => s.lists.find((l) => l.id === id));
  const all = useLists((s) => s.entries);
  const history = useLists((s) => s.history[id]);
  const [typed, setTyped] = useState('');
  const [ordering, setOrdering] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { toBuy, taken } = useMemo(() => sections(all, id), [all, id]);
  const chips = suggest(history ?? [], [...toBuy, ...taken.filter((e) => !e.done)], typed);

  const header = <PageHeader back onClose={() => goBack('/plan?tab=lists')} />;
  if (!ready) return null;
  if (!list) {
    return (
      <Screen>
        {header}
        <Muted>{tl.missing}</Muted>
      </Screen>
    );
  }

  if (list.kind === 'workout') return <RoutineScreen list={list} />;

  const submit = (text: string) => {
    useLists.getState().add(list.id, text);
    setTyped('');
    input.current?.focus();
  };
  // Groceries are walked aisle by aisle; other lists keep one manual order.
  const numbered = list.kind === 'todo' || list.kind === 'custom';
  const canOrder = list.kind !== 'groceries' && toBuy.length > 1;
  const groups = list.kind === 'groceries' ? groupByAisle(toBuy) : [{ aisle: undefined, entries: toBuy }];

  return (
    <Screen>
      {header}
      <Title numberOfLines={2}>{list.name}</Title>

      <Row style={{ gap: space.sm }}>
        <TextInput
          ref={input}
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => submit(typed)}
          // Keeps the keyboard up for the next entry (native, then web).
          submitBehavior="submit"
          {...({ blurOnSubmit: false } as object)}
          autoFocus={add === '1'}
          enterKeyHint="done"
          accessibilityLabel={tl.addItem}
          placeholder={list.kind === 'pharmacy' ? tcs.pharmacyPlaceholder : tl.addPlaceholder}
          placeholderTextColor={c.muted}
          style={{ flex: 1, minWidth: 0, minHeight: size.tap, borderWidth: 1, borderColor: c.lineDefault, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17, color: c.ink, backgroundColor: c.bg }}
        />
        <Button icon="add" accessibilityLabel={t.add} disabled={!typed.trim()} onPress={() => submit(typed)} />
      </Row>

      {chips.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{tk.usual}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {chips.map((text) => (
              <Pressable
                key={text}
                accessibilityRole="button"
                onPress={() => submit(text)}
                style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
                <Body style={{ fontSize: 14 }}>{text}</Body>
              </Pressable>
            ))}
          </Row>
        </View>
      )}

      <View testID="taken">
        <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
          <Eyebrow>{tk.taken}</Eyebrow>
          {taken.some((e) => e.done) && <Button compact variant="ghost" icon="trash-outline" label={tl.clearDone} onPress={() => useLists.getState().clearDone(list.id)} />}
        </Row>
        {taken.length === 0 && <Muted style={{ fontSize: 13 }}>{tk.takenHint}</Muted>}
        {taken.map((e) => (
          <ListEntryRow key={e.id} entry={e} />
        ))}
      </View>

      <View testID="to-buy" style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>{tk.toGet}</Eyebrow>
          {canOrder && (
            <Button compact variant={ordering ? 'primary' : 'ghost'} icon={ordering ? 'checkmark' : 'swap-vertical'} label={ordering ? tst.reorderDone : tst.reorder} onPress={() => setOrdering(!ordering)} />
          )}
        </Row>
        {toBuy.length === 0 && <Muted>{taken.length ? tk.nothingLeft : tl.nothing}</Muted>}
        {canOrder && ordering && (
          <Reorder sections={[{ key: '', ids: toBuy.map((e) => e.id) }]} label={(x) => toBuy.find((e) => e.id === x)?.text ?? ''} noSection="" onChange={(next) => useLists.getState().arrange(list.id, next)} />
        )}
        {toBuy.length > 0 && !(canOrder && ordering) &&
          groups.map((g) => (
            <View key={g.aisle ?? 'all'}>
              {g.aisle && <Eyebrow>{tl.aisles[g.aisle]}</Eyebrow>}
              {g.entries.map((e, i) => (
                <ListEntryRow key={e.id} entry={e} siblings={g.entries} n={numbered ? String(i + 1) : undefined} />
              ))}
            </View>
          ))}
      </View>
      <DiscussionRow kind="list" id={list.id} title={list.name} />
    </Screen>
  );
}
