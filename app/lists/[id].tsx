import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { CatBar, CatSheet, useCatScope } from '@/components/ListCats';
import { ScanSheet } from '@/components/ScanSheet';
import { ListEntryRow } from '@/components/ListEntryRow';
import { Reorder } from '@/components/Reorder';
import { RoutineScreen } from '@/components/Routine';
import { Body, Button, Eyebrow, goBack, Muted, PageHeader, Row, Screen, Title, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { ItemIcon } from '@/components/ItemIcon';
import { productName, productOf, suggestProducts } from '@/lib/groceries';
import { defaultIcon } from '@/lib/icons';
import { isFr, t, tcs, tk, tl, tst } from '@/lib/i18n';
import { tscan } from '@/lib/scanText';
import { catGroups, normalize, parseEntry, sections, sortLists, suggest } from '@/lib/lists';
import { useWriting } from '@/lib/writingPrefs';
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
  const capitalize = useWriting((s) => s.capitalize);
  const [ordering, setOrdering] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [scan, setScan] = useState(false);
  const [scope, setScope] = useCatScope(list);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { toBuy, taken } = useMemo(() => sections(all, id), [all, id]);
  const onList = [...toBuy, ...taken.filter((e) => !e.done)];
  const chips = suggestions(history ?? [], onList.map((e) => e.text), typed, list?.kind === 'workout' || list?.kind === 'todo');

  const header = (
    <PageHeader
      back
      onClose={() => goBack('/plan?tab=lists')}
      right={
        list && list.kind !== 'workout' ? (
          <Row>
            <DiscussionButton kind="list" id={list.id} title={list.name} />
            <Button variant="ghost" icon="pricetags-outline" accessibilityLabel={tl.cats} onPress={() => setCatsOpen(true)} />
          </Row>
        ) : undefined
      }
    />
  );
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
    useLists.getState().add(list.id, text, scope ? { cat: scope } : undefined);
    setTyped('');
    input.current?.focus();
  };
  // Groceries are walked aisle by aisle; other lists keep one manual order.
  const numbered = list.kind === 'todo' || list.kind === 'custom';
  const cats = list.cats ?? [];
  const canOrder = list.kind !== 'groceries' && toBuy.length > 1 && !cats.length;
  const groups = catGroups(toBuy, cats, { aisles: list.kind === 'groceries', only: scope });
  const icons = list.kind !== 'todo';
  // "2 lait" then a suggestion: the suggestion, with the 2.
  const parsed = parseEntry(typed);
  const withQty = (text: string) => (parsed.qty && parsed.text !== typed.trim() ? `${parsed.qty}${parsed.unit ? ` ${parsed.unit}` : ''} ${text}` : text);

  return (
    <Screen>
      {header}
      <Title numberOfLines={2}>{list.name}</Title>
      <CatSheet list={list} open={catsOpen} onClose={() => setCatsOpen(false)} />
      <ScanSheet open={scan} onClose={() => setScan(false)} target={{ kind: 'list', listId: list.id }} />
      {cats.length > 0 && <CatBar cats={cats} scope={scope} onScope={setScope} />}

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
          autoCapitalize={capitalize ? 'sentences' : 'none'}
          accessibilityLabel={tl.addItem}
          placeholder={scope ? tl.addTo(scope) : list.kind === 'pharmacy' ? tcs.pharmacyPlaceholder : tl.addPlaceholder}
          placeholderTextColor={c.muted}
          style={{ flex: 1, minWidth: 0, minHeight: size.tap, borderWidth: 1, borderColor: c.lineDefault, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17, color: c.ink, backgroundColor: c.bg }}
        />
        {list.kind !== 'todo' && <Button variant="soft" icon="barcode-outline" accessibilityLabel={tscan.scanCode} onPress={() => setScan(true)} />}
        <Button icon="add" accessibilityLabel={t.add} disabled={!typed.trim()} onPress={() => submit(typed)} />
      </Row>

      {chips.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{typed.trim() ? tl.suggest : tk.usual}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {chips.map(({ text, icon }) => (
              <Pressable
                key={text}
                testID="suggestion"
                accessibilityRole="button"
                accessibilityLabel={text}
                onPress={() => submit(withQty(text))}
                style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
                {icons && icon ? <ItemIcon name={icon} size={16} /> : null}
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
            <View key={g.cat ?? '_none'} testID="cat-group" style={{ gap: space.sm }}>
              {cats.length > 0 && (!scope || !g.cat) && (
                <Row style={{ gap: space.sm, paddingTop: space.xs }}>
                  <Body style={{ fontFamily: font.textMedium, fontSize: 17, flexShrink: 1 }}>{g.cat ?? tl.noCat}</Body>
                  <Text style={{ fontFamily: font.mono, fontSize: 12, color: c.muted }}>{g.parts.reduce((n, p) => n + p.entries.length, 0)}</Text>
                </Row>
              )}
              {g.parts.map((p) => {
                const heading = p.sub ?? (p.aisle ? tl.aisles[p.aisle] : p.other ? tl.otherSub : undefined);
                return (
                  <View key={p.sub ?? p.aisle ?? (p.other ? '_other' : '_all')}>
                    {heading && <Eyebrow>{heading}</Eyebrow>}
                    {p.entries.map((e, i) => (
                      <ListEntryRow key={e.id} entry={e} siblings={p.entries} n={numbered ? String(i + 1) : undefined} icons={icons} />
                    ))}
                  </View>
                );
              })}
            </View>
          ))}
      </View>
    </Screen>
  );
}

type Chip = { text: string; icon?: string };

/**
 * Empty field: what this list usually has. Typing: its past entries that match,
 * then common products (none on to-do and workout lists), each once.
 */
function suggestions(history: string[], onList: string[], typed: string, plain: boolean, max = 8): Chip[] {
  const own = suggest(history, onList.map((text) => ({ text })), typed, max);
  const chips: Chip[] = own.map((text) => ({ text, icon: defaultIcon(text) }));
  if (!typed.trim() || plain) return chips;
  const seen = new Set(own.map((x) => productOf(x)).filter(Boolean));
  const names = new Set(own.map(normalize));
  for (const p of suggestProducts(typed, onList, isFr, max)) {
    const text = productName(p, isFr);
    if (chips.length >= max) break;
    if (seen.has(p) || names.has(normalize(text))) continue;
    chips.push({ text, icon: defaultIcon(text) });
  }
  return chips;
}
