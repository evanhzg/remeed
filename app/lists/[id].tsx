import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { DiscussionRow } from '@/components/CircleDiscussion';
import { ListEntryRow } from '@/components/ListEntryRow';
import { Body, Button, Eyebrow, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { t, th, tl, ts } from '@/lib/i18n';
import { groupByAisle, splitEntries, suggest } from '@/lib/lists';
import { useLists, useListsReady } from '@/lib/listsStore';
import { useLiveSync } from '@/lib/liveSync';

export default function ListScreen() {
  const c = usePalette();
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  useLiveSync();
  const ready = useListsReady();
  const list = useLists((s) => s.lists.find((l) => l.id === id));
  const all = useLists((s) => s.entries);
  const history = useLists((s) => s.history[id]);
  const [typed, setTyped] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { open, home, done } = useMemo(() => splitEntries(all, id), [all, id]);
  const chips = suggest(history ?? [], [...open, ...home], typed);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan?tab=lists'));
  const header = <Button variant="ghost" icon="arrow-back" accessibilityLabel={ts.back} onPress={back} style={{ alignSelf: 'flex-start' }} />;
  if (!ready) return null;
  if (!list) {
    return (
      <Screen>
        {header}
        <Muted>{tl.missing}</Muted>
      </Screen>
    );
  }

  const submit = (text: string) => {
    useLists.getState().add(list.id, text);
    setTyped('');
    input.current?.focus();
  };
  // Groceries are walked aisle by aisle; other lists keep one manual order.
  const groups = list.kind === 'groceries' ? groupByAisle(open) : [{ aisle: undefined, entries: open }];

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
          placeholder={tl.addPlaceholder}
          placeholderTextColor={c.muted}
          style={{ flex: 1, minWidth: 0, minHeight: size.tap, borderWidth: 1, borderColor: c.lineDefault, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17, color: c.ink, backgroundColor: c.bg }}
        />
        <Button icon="add" accessibilityLabel={t.add} disabled={!typed.trim()} onPress={() => submit(typed)} />
      </Row>

      <View style={{ gap: space.sm }}>
        <Eyebrow>{tl.suggestions}</Eyebrow>
        {chips.length === 0 ? (
          <Muted style={{ fontSize: 13 }}>{th.historyHint}</Muted>
        ) : (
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
        )}
      </View>

      {open.length === 0 && home.length === 0 && <Muted>{tl.nothing}</Muted>}
      {open.length > 0 &&
        groups.map((g) => (
          <View key={g.aisle ?? 'all'}>
            {g.aisle && <Eyebrow>{tl.aisles[g.aisle]}</Eyebrow>}
            {g.entries.map((e) => (
              <ListEntryRow key={e.id} entry={e} siblings={g.entries} />
            ))}
          </View>
        ))}

      {home.length > 0 && (
        <View style={{ gap: space.xs }}>
          <Eyebrow>{th.title}</Eyebrow>
          {home.map((e) => (
            <ListEntryRow key={e.id} entry={e} siblings={home} />
          ))}
        </View>
      )}

      {done.length > 0 && (
        <View>
          <Row style={{ justifyContent: 'space-between' }}>
            <Eyebrow>{tl.done}</Eyebrow>
            <Button compact variant="ghost" icon="trash-outline" label={tl.clearDone} onPress={() => useLists.getState().clearDone(list.id)} />
          </Row>
          {done.map((e) => (
            <ListEntryRow key={e.id} entry={e} />
          ))}
        </View>
      )}
      <DiscussionRow kind="list" id={list.id} title={list.name} />
    </Screen>
  );
}
