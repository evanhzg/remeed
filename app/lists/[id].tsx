import { type Href, useLocalSearchParams } from 'expo-router';
import { ForRow, NamePill } from '@/components/People';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { CatBar, CatsPanel, useCatScope } from '@/components/ListCats';
import { ChipBar, PageSummary } from '@/components/Flow';
import { Sheet } from '@/components/GoalsBits';
import { LIST_ICONS } from '@/components/ListsPanel';
import { ScanSheet } from '@/components/ScanSheet';
import { ListEntryRow, ListEntryTile } from '@/components/ListEntryRow';
import { ListPeopleContext, useListPeople } from '@/components/ListPeople';
import { Checkbox } from '@/components/Tutors';
import { Reorder } from '@/components/Reorder';
import { RoutineScreen } from '@/components/Routine';
import { Block, Grid, GridToggle } from '@/components/Tinted';
import { Body, Button, Eyebrow, Field, goBack, Icon, Muted, PageHeader, Row, SaveBar, Screen, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { IconField, ItemIcon } from '@/components/ItemIcon';
import { euros } from '@/lib/costsText';
import { productName, productOf, suggestProducts } from '@/lib/groceries';
import { defaultIcon } from '@/lib/icons';
import { isFr, t, tcs, tk, tl, tst, num, unitFor } from '@/lib/i18n';
import { tscan } from '@/lib/scanText';
import { aisleOf, catGroups, isShopList, type List, type ListItem, listTotals, normalize, qtyLabel, readEntry, sections, sortLists, suggest, USUAL_CHIPS, usualItems } from '@/lib/lists';
import { nameList, tlx } from '@/lib/listsText';
import { usePlanView } from '@/lib/planView';
import { AISLE_ACCENT, AISLE_ICONS, catAccent, KIND_ACCENT, tintOf } from '@/lib/tint';
import { useWriting } from '@/lib/writingPrefs';
import { useLists, useListsReady } from '@/lib/listsStore';
import { useLiveSync } from '@/lib/liveSync';
import { useConfirm } from '@/lib/useConfirm';
import { addUsual, clearTicked, putAllBack, undoable } from '@/lib/undo';

const foldKey = (listId: string, name: string) => `${listId}|${name}`;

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
  const cleared = useLists((s) => s.cleared?.[id]);
  const [typed, setTyped] = useState('');
  const capitalize = useWriting((s) => s.capitalize);
  const [ordering, setOrdering] = useState(false);
  const [sheet, setSheet] = useState<'options' | 'cats' | 'usual'>();
  const [scan, setScan] = useState(false);
  const [scope, setScope] = useCatScope(list);
  const grid = usePlanView((s) => !!s.grid.entries);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { toBuy, taken } = useMemo(() => sections(all, id), [all, id]);
  const onList = [...toBuy, ...taken.filter((e) => !e.done)];
  const chips = suggestions(history ?? [], onList.map((e) => e.text), typed, list?.kind);
  // With the field empty, every past entry once the chips can't show them all.
  const usual = typed.trim() ? [] : usualItems(history ?? [], onList, cleared);
  const mine = useMemo(() => [...toBuy, ...taken], [toBuy, taken]);
  const people = useListPeople(mine);

  const back = () => goBack('/plan?tab=lists');
  if (!ready) return null;
  if (!list) {
    return (
      <Screen>
        <PageHeader back onClose={back} />
        <Muted>{tl.missing}</Muted>
      </Screen>
    );
  }

  if (list.kind === 'workout') return <RoutineScreen list={list} />;

  const todo = list.kind === 'todo';
  const submit = (text: string) => {
    const { added, merged, undo } = useLists.getState().addTyped(list.id, text, scope ? { cat: scope } : undefined);
    // Several rows from one line, or a row that grew: said, and taken back in one tap.
    const last = merged[merged.length - 1];
    if (added + merged.length > 1) undoable(tlx.addedMany(added + merged.length), undo);
    else if (last) undoable(tlx.mergedInto(last.text, qtyLabel(last, num, unitFor).replace('× ', '×\u00a0')), undo);
    setTyped('');
    input.current?.focus();
  };
  // Groceries are walked aisle by aisle; other lists keep one manual order.
  const numbered = list.kind === 'todo' || list.kind === 'custom';
  const cats = list.cats ?? [];
  const canOrder = list.kind !== 'groceries' && toBuy.length > 1 && !cats.length;
  const sorting = canOrder && ordering;
  const groups = catGroups(toBuy, cats, { aisles: list.kind === 'groceries', only: scope });
  const icons = list.kind !== 'todo';
  const show = (es: ListItem[]) =>
    grid ? (
      <View style={{ paddingVertical: space.sm }}>
        <Grid phone={icons ? 3 : 2}>{es.map((e) => <ListEntryTile key={e.id} entry={e} siblings={es} icons={icons} />)}</Grid>
      </View>
    ) : (
      es.map((e, i) => <ListEntryRow key={e.id} entry={e} siblings={es} n={numbered ? String(i + 1) : undefined} icons={icons} last={i === es.length - 1} />)
    );
  // "2 lait" then a suggestion: the suggestion, with the 2.
  const parsed = readEntry(list.kind, typed);
  const withQty = (text: string) =>
    [parsed.qty && parsed.text !== typed.trim() ? `${parsed.qty}${parsed.unit ? ` ${unitFor(parsed.qty, parsed.unit)}` : ''}` : '', text, parsed.price === undefined ? '' : `${parsed.price / 100} €`].filter(Boolean).join(' ');

  // Left to get, how many in all, and the money once something has a price.
  const total = toBuy.length + taken.length;
  const sums = listTotals([...toBuy, ...taken]);
  const shop = list.kind === 'groceries' || list.kind === 'pharmacy';
  const facts = !total
    ? []
    : [
        !toBuy.length ? (shop ? tlx.allTaken : todo ? tlx.tasksLeft(0) : tl.left(0)) : !taken.length ? (shop ? tlx.toGet(toBuy.length) : todo ? tlx.tasksLeft(toBuy.length) : tl.left(toBuy.length)) : shop ? tlx.toGetOf(toBuy.length, total) : tlx.leftOf(toBuy.length, total),
        !sums.priced ? '' : taken.some((e) => e.done) ? tlx.basket(euros(sums.taken), euros(sums.left)) : euros(sums.left),
        sums.priced && sums.unpriced ? tlx.unpriced(sums.unpriced) : '',
      ];

  return (
    <Screen>
      <ListPeopleContext.Provider value={people}>
      <PageHeader
        back
        mark={<ItemIcon name={list.icon ?? LIST_ICONS[list.kind]} size={20} />}
        title={list.name}
        onClose={back}
        right={
          <Row style={{ gap: 0 }}>
            <DiscussionButton kind="list" id={list.id} title={list.name} />
            <Button variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tl.options(list.name)} aria-expanded={!!sheet} onPress={() => setSheet('options')} />
          </Row>
        }
      />
      {list.for ? <NamePill tag={list.for} /> : null}
      {people.members.length > 0 && (
        <Muted testID="shared-with" style={{ fontSize: 13 }}>
          {tlx.sharedWith(nameList(people.members.map((p) => p.name)))}
        </Muted>
      )}
      {total > 0 && <PageSummary facts={facts.filter(Boolean).join(' · ')} />}
      {/* One sheet for both: a second one opening as the first closes would lose the focus to it. */}
      <Sheet
        open={!!sheet}
        title={sheet === 'cats' ? tl.cats : sheet === 'usual' ? (todo ? tlx.usualTasks : tlx.usual) : list.name}
        onClose={() => setSheet(undefined)}
        testID={sheet === 'cats' ? 'cats-sheet' : sheet === 'usual' ? 'usual-sheet' : 'list-sheet'}>
        {sheet === 'cats' ? (
          <CatsPanel list={list} />
        ) : sheet === 'usual' ? (
          <UsualPicker key={list.id} items={usual} close={() => setSheet(undefined)} onAdd={(texts) => addUsual(list.id, texts, scope)} />
        ) : sheet ? (
          <ListOptions
            list={list}
            close={() => setSheet(undefined)}
            onCats={() => setSheet('cats')}
            order={canOrder ? () => setOrdering(!ordering) : undefined}
            ordering={ordering}
            clear={taken.some((e) => e.done)}
            todo={todo}
          />
        ) : null}
      </Sheet>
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
          accessibilityLabel={todo ? tlx.addTask : tl.addItem}
          placeholder={scope ? tl.addTo(scope) : list.kind === 'pharmacy' ? tcs.pharmacyPlaceholder : todo ? tlx.taskPlaceholder : tl.addPlaceholder}
          placeholderTextColor={c.muted}
          style={{ flex: 1, minWidth: 0, minHeight: size.tap, borderWidth: 1, borderColor: c.lineDefault, borderRadius: radius.md, paddingHorizontal: space.md, fontFamily: font.text, fontSize: 17, color: c.ink, backgroundColor: c.bg }}
        />
        {list.kind !== 'todo' && <Button variant="soft" icon="barcode-outline" accessibilityLabel={tscan.scanCode} onPress={() => setScan(true)} />}
        <Button icon="add" accessibilityLabel={t.add} disabled={!typed.trim()} onPress={() => submit(typed)} />
      </Row>

      {chips.length > 0 && (
        <ChipBar label={typed.trim() ? tl.suggest : tk.usual}>
          {chips.map(({ text, icon }) => (
            <Pressable
              key={text}
              testID="suggestion"
              accessibilityRole="button"
              accessibilityLabel={text}
              onPress={() => submit(withQty(text))}
              style={({ pressed }) => {
                const tint = tintOf(c, icons ? AISLE_ACCENT[aisleOf(text)] : KIND_ACCENT[list.kind]);
                return { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: space.md, paddingRight: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: tint.line, backgroundColor: pressed ? tint.fill : tint.soft };
              }}>
              {icons && icon ? <ItemIcon name={icon} size={16} /> : null}
              <Body style={{ fontSize: 14 }}>{text}</Body>
              <Icon name="add" size={16} color={c.ink2} />
            </Pressable>
          ))}
          {usual.length > USUAL_CHIPS && (
            <Button compact variant="soft" icon="list-outline" testID="see-all" label={tlx.seeAll(usual.length)} accessibilityLabel={tlx.seeAllLabel(usual.length, todo)} aria-expanded={sheet === 'usual'} onPress={() => setSheet('usual')} />
          )}
        </ChipBar>
      )}

      <View testID="to-buy" style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
          <Eyebrow>{todo ? tlx.toDo : tk.toGet}</Eyebrow>
          {sorting ? <Button compact variant="soft" icon="checkmark" label={tst.reorderDone} onPress={() => setOrdering(false)} /> : toBuy.length > 0 ? <GridToggle what="entries" /> : null}
        </Row>
        {toBuy.length === 0 && <Muted>{taken.length ? (todo ? tlx.allDone : tk.nothingLeft) : tl.nothing}</Muted>}
        {sorting && (
          <Reorder sections={[{ key: '', ids: toBuy.map((e) => e.id) }]} label={(x) => toBuy.find((e) => e.id === x)?.text ?? ''} noSection="" onChange={(next) => useLists.getState().arrange(list.id, next)} />
        )}
        {toBuy.length > 0 && !sorting &&
          groups.map((g) => {
            const accent = catAccent(cats, g.cat);
            const count = g.parts.reduce((n, p) => n + p.entries.length, 0);
            return (
              <View key={g.cat ?? '_none'} testID="cat-group" style={{ gap: space.sm }}>
                {cats.length ? (
                  // One card per category; its aisles are headings in it.
                  <Block title={!scope || !g.cat ? (g.cat ?? tl.noCat) : undefined} icon="pricetag-outline" accent={accent} count={count} foldKey={foldKey(list.id, g.cat ?? '')}>
                    {g.parts.map((p) => {
                      const heading = p.sub ?? (p.aisle ? tl.aisles[p.aisle] : p.other ? tl.otherSub : undefined);
                      return (
                        <View key={p.sub ?? p.aisle ?? (p.other ? '_other' : '_all')} style={{ paddingTop: heading ? space.xs : 0 }}>
                          {heading && <Eyebrow>{heading}</Eyebrow>}
                          {show(p.entries)}
                        </View>
                      );
                    })}
                  </Block>
                ) : (
                  // One card per aisle; a list without any is one card.
                  g.parts.map((p) => (
                    <Block key={p.aisle ?? '_all'} title={p.aisle && tl.aisles[p.aisle]} icon={p.aisle ? AISLE_ICONS[p.aisle] : 'list-outline'} accent={p.aisle ? AISLE_ACCENT[p.aisle] : KIND_ACCENT[list.kind]} count={p.entries.length} foldKey={p.aisle && foldKey(list.id, p.aisle)}>
                      {show(p.entries)}
                    </Block>
                  ))
                )}
              </View>
            );
          })}
      </View>

      {taken.length > 0 && <Taken key={list.id} listId={list.id} entries={taken} todo={todo} />}
      </ListPeopleContext.Provider>
    </Screen>
  );
}

/**
 * Already taken, under what is left. A long one arrives folded, and then stays as the person leaves it:
 * ticking never closes it under the finger.
 */
function Taken({ listId, entries, todo }: { listId: string; entries: ListItem[]; todo: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(() => entries.length <= 3);
  const [since] = useState(() => Date.now());
  // Folded, a stock item just ticked still shows, so it can go back into the stock.
  const shown = open ? entries : entries.filter((e) => e.done && e.itemId && !e.restockedAt && (e.doneAt ?? 0) >= since);
  return (
    <View testID="taken" style={{ borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.successSoft, paddingHorizontal: space.md }}>
      <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={open}
          onPress={() => setOpen(!open)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
          <Eyebrow>{todo ? tlx.doneTasks(entries.length) : tlx.taken(entries.length)}</Eyebrow>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
        </Pressable>
        {entries.some((e) => e.done) && <Button compact variant="ghost" icon="trash-outline" label={tl.clearDone} onPress={() => clearTicked(listId)} />}
      </Row>
      {shown.map((e, i) => (
        <ListEntryRow key={e.id} entry={e} last={i === shown.length - 1} />
      ))}
    </View>
  );
}

/** Behind "…": rename and icon, categories, order, clear what is taken, delete (second tap). */
function ListOptions({ list, close, onCats, order, ordering, clear, todo }: { list: List; close: () => void; onCats: () => void; order?: () => void; ordering: boolean; clear: boolean; todo: boolean }) {
  const [name, setName] = useState(list.name);
  const [armed, press] = useConfirm();
  const ok = !!name.trim() && name.trim() !== list.name.trim();
  const rename = () => {
    if (!ok) return;
    useLists.getState().renameList(list.id, name);
    close();
  };
  const then = (go: () => void) => () => {
    close();
    go();
  };
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.md }}>
        <Row>
          <Field label={tl.listName} value={name} onChangeText={setName} onSubmitEditing={rename} />
        </Row>
        <IconField value={list.icon} auto={LIST_ICONS[list.kind]} onChange={(icon) => useLists.getState().setListIcon(list.id, icon)} />
        <ForRow value={list.for} onChange={(tag) => useLists.getState().setListFor(list.id, tag)} />
        <SaveBar inline icon="checkmark" label={tl.rename} onSave={rename} disabled={!ok} />
      </View>
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Button compact variant="soft" icon="pricetags-outline" label={tl.cats} onPress={onCats} />
        {order && <Button compact variant="soft" icon={ordering ? 'checkmark' : 'swap-vertical'} label={ordering ? tst.reorderDone : tst.reorder} onPress={then(order)} />}
        {clear && <Button compact variant="soft" icon="refresh" label={todo ? tlx.markAllToDo : tlx.putAllBack} onPress={then(() => putAllBack(list.id))} />}
        {clear && <Button compact variant="soft" icon="checkmark-done" label={tl.clearDone} onPress={then(() => clearTicked(list.id))} />}
        <Button
          compact
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : tl.deleteList}
          onPress={() =>
            press(() => {
              goBack('/plan?tab=lists' as Href);
              useLists.getState().removeList(list.id);
            })
          }
        />
      </View>
    </View>
  );
}

/** "See all": every past entry as a box to tick, what was cleared last time already ticked; one "Add n". */
function UsualPicker({ items, close, onAdd }: { items: { text: string; checked: boolean }[]; close: () => void; onAdd: (texts: string[]) => void }) {
  const [picked, setPicked] = useState(() => new Set(items.filter((i) => i.checked).map((i) => i.text)));
  const n = items.filter((i) => picked.has(i.text)).length;
  return (
    <View style={{ gap: space.md }}>
      {items.some((i) => i.checked) && <Muted style={{ fontSize: 13 }}>{tlx.usualHint}</Muted>}
      <View testID="usual-items">
        {items.map((i) => (
          <Checkbox
            key={i.text}
            on={picked.has(i.text)}
            label={i.text}
            onChange={(on) => {
              const next = new Set(picked);
              if (on) next.add(i.text);
              else next.delete(i.text);
              setPicked(next);
            }}
          />
        ))}
      </View>
      <SaveBar
        inline
        icon="add"
        label={tlx.addN(n)}
        disabled={!n}
        onSave={() => {
          onAdd(items.filter((i) => picked.has(i.text)).map((i) => i.text));
          close();
        }}
      />
    </View>
  );
}

type Chip = { text: string; icon?: string };

/**
 * Empty field: what this list usually has. Typing: its past entries that match,
 * then common products (none on to-do and workout lists), each once.
 */
function suggestions(history: string[], onList: string[], typed: string, kind: List['kind'] | undefined, max = 8): Chip[] {
  const plain = !isShopList(kind);
  const own = suggest(history, onList.map((text) => ({ text })), typed, max, kind);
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
