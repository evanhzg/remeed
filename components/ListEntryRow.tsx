import * as Haptics from 'expo-haptics';
import { NamePill } from '@/components/People';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { SwapSheet, SwapText, useSwapTint } from '@/components/ListSwap';
import { Sheet } from '@/components/GoalsBits';
import { StepperField } from '@/components/StepperField';
import { Body, Button, Eyebrow, Field, Icon, Mono, Muted, pressedState, Row, SaveBar, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { parseEuros, typedEuros } from '@/lib/costs';
import { euros } from '@/lib/costsText';
import { PersonLine, useListPeopleContext } from '@/components/ListPeople';
import { doneWhen } from '@/lib/dates';
import { tlx } from '@/lib/listsText';
import type { Item } from '@/lib/predict';
import { IconField, ItemIcon } from '@/components/ItemIcon';
import { defaultIcon } from '@/lib/icons';
import { tic } from '@/lib/iconsText';
import type { ListPerson } from '@/lib/listPeople';
import { linePrice, type ListItem, qtyLabel, restockBoxes, restockQty, subFor, type Swap, swapOf } from '@/lib/lists';
import { useListSource } from '@/components/ListSource';
import { choresOn, pickedPerson, useListOwner, usePersonOf, WhoPicker } from '@/components/ListChores';
import { resolveWho } from '@/lib/attribution';
import { typedName } from '@/lib/chores';
import { storedFor, whoNow } from '@/lib/chores';
import { useLists } from '@/lib/listsStore';
import { qtyInc } from '@/lib/steps';
import { useStore } from '@/lib/store';
import { tun } from '@/lib/undoText';
import { deleteEntry, undoable } from '@/lib/undo';
import { colon, isFr, num, t, th, tk, tl, tst, tName, unitFor } from '@/lib/i18n';

type Props = { entry: ListItem; siblings?: ListItem[]; /** Its number, in a list with an order of its own. */ n?: string; /** The product's icon before its name. */ icons?: boolean; /** The last of its card: no line under it. */ last?: boolean };

const haptic = () => {
  if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

/** No text selection or iOS callout while holding a target. */
const holdable = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

/**
 * To buy: the left side edits, the house marks it "à la maison", the right side
 * takes it (hold for "taken, but…"). Taken: a tap puts it back.
 */
export function ListEntryRow({ entry, siblings, n, icons, last }: Props) {
  const c = usePalette();
  const tint = useSwapTint();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const stock = useStore((s) => (entry.itemId ? s.items.find((i) => i.id === entry.itemId) : undefined));
  const src = useListSource();
  const todo = src.list.kind === 'todo';
  const ro = !src.canWrite;
  const qty = qtyLabel(entry, num, unitFor);
  const home = !!entry.home && !entry.done;
  const taken = entry.done || home;
  const swap = swapOf(entry);
  const sub = home ? c.ink2 : c.muted;
  const who = useWho(entry, todo);
  const doer = useDoer(entry);
  const name = [home ? `${entry.text}, ${th.label}` : swap ? `${entry.text}, ${tk.kinds[swap.kind]}${colon} ${swap.text}` : entry.text, doer.text, who.text].filter(Boolean).join(', ');

  const take = (picked?: Swap) => {
    setAsking(false);
    haptic();
    src.tick(entry.id, picked);
  };

  const label = (
    <View style={{ flex: 1, gap: 2 }}>
      {swap ? (
        <SwapText swap={swap} original={qty ? `${entry.text} · ${qty}` : entry.text} />
      ) : (
        <Body style={entry.done ? { color: c.muted } : undefined}>{entry.text}</Body>
      )}
      {stock?.for ? <NamePill tag={stock.for} /> : null}
      {entry.brand || entry.variant ? (
        <Body testID="entry-kind" style={{ color: sub, fontSize: 13 }}>
          {[entry.brand, entry.variant].filter(Boolean).join(' · ')}
        </Body>
      ) : null}
      {entry.price !== undefined && entry.qty !== undefined && !entry.unit ? <Mono style={{ color: sub, fontSize: 13 }}>{tlx.each(euros(entry.price))}</Mono> : null}
      {entry.note ? <Mono style={{ color: sub, fontSize: 13 }}>{entry.note}</Mono> : null}
      {doer.text ? <PersonLine person={doer.person} text={doer.text} testID="does-it" /> : null}
      {who.text ? <PersonLine person={who.person} text={who.text} testID={entry.done ? 'taken-by' : 'added-by'} /> : null}
    </View>
  );
  const icon = entry.icon ?? (icons ? defaultIcon(entry.text) : undefined);
  const price = linePrice(entry);
  const count = swap ? '' : qty;
  const amount =
    count || price !== undefined ? (
      <View style={{ alignItems: 'flex-end' }}>
        {count ? <Mono style={{ color: sub }}>{count}</Mono> : null}
        {price !== undefined ? <Mono testID="entry-price" style={{ color: sub, fontSize: 13 }}>{euros(price)}</Mono> : null}
      </View>
    ) : null;

  return (
    <View
      testID="list-entry"
      style={[
        { borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line },
        home && { backgroundColor: c.homeSoft, borderRadius: radius.sm, paddingLeft: space.sm },
        swap && { backgroundColor: tint(swap.kind).bg, borderRadius: radius.sm, paddingLeft: space.sm },
      ]}>
      {taken ? (
        <Row style={{ gap: space.sm }}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: true }}
            aria-checked
            accessibilityLabel={name}
            disabled={ro}
            onPress={() => src.putBack(entry.id)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingVertical: space.xs }}>
            <Icon name={home ? 'home' : 'checkmark-circle'} size={22} color={home ? c.home : c.success} />
            {label}
            {amount}
          </Pressable>
          {ro ? null : <Button compact variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tl.options(entry.text)} onPress={() => setEditing(!editing)} />}
        </Row>
      ) : (
        <Row style={{ gap: space.xs }}>
          <Pressable
            accessibilityRole={ro ? 'text' : 'button'}
            accessibilityLabel={ro ? [entry.text, qty, entry.note, who.text].filter(Boolean).join(', ') : tk.edit([entry.text, qty, entry.note, who.text].filter(Boolean).join(', '))}
            aria-expanded={ro ? undefined : editing}
            disabled={ro}
            onPress={() => setEditing(!editing)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm }}>
            {n ? <Mono style={{ color: c.muted, fontSize: 13 }}>{n}</Mono> : null}
            {(icons || icon) && (
              <View testID="entry-icon" style={{ width: 26, alignItems: 'center' }}>
                <ItemIcon name={icon} />
              </View>
            )}
            {label}
            {amount}
          </Pressable>
          {todo || ro ? null : <Button compact variant="ghost" icon="home-outline" accessibilityLabel={tk.home(entry.text)} onPress={() => src.toggleHome(entry.id)} />}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: false }}
            aria-checked={false}
            accessibilityLabel={name}
            disabled={ro}
            onPress={() => take()}
            onLongPress={todo ? undefined : () => setAsking(true)}
            style={[{ width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' }, holdable]}>
            {({ pressed }) => (
              <View style={{ width: 44, height: 44, borderRadius: radius.pill, borderWidth: 2, borderColor: c.lineStrong, backgroundColor: pressed ? c.successSoft : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="checkmark" size={22} color={c.muted} />
              </View>
            )}
          </Pressable>
        </Row>
      )}
      {stock && src.canManage && (
        <Row style={{ gap: space.sm, flexWrap: 'wrap', paddingLeft: 38 }}>
          <Pressable accessibilityRole="link" onPress={() => router.push(`/item/${stock.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: size.tap }}>
            <Icon name="cube-outline" size={16} color={c.muted} />
            <Mono style={{ color: sub, fontSize: 13 }}>{tl.inStock(stock.qty, stock.unit)}</Mono>
          </Pressable>
          {entry.done && (entry.restockedAt ? <Mono style={{ color: c.success, fontSize: 13 }}>✓ {tl.restocked}</Mono> : <Restock entry={entry} stock={stock} />)}
        </Row>
      )}
      {editing && <Editor entry={entry} siblings={siblings} close={() => setEditing(false)} askSwap={() => setAsking(true)} />}
      {asking && <SwapSheet entry={entry} onClose={() => setAsking(false)} onTake={take} />}
    </View>
  );
}

/** To buy, in a grid: a tap takes it (hold for "taken, but…"), "…" edits it. */
export function ListEntryTile({ entry, siblings, icons }: Props) {
  const c = usePalette();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const src = useListSource();
  const todo = src.list.kind === 'todo';
  const ro = !src.canWrite;
  const qty = qtyLabel(entry, num, unitFor);
  const price = linePrice(entry);
  const icon = entry.icon ?? (icons ? defaultIcon(entry.text) : undefined);
  const more = [qty, entry.brand, entry.variant, entry.note].filter(Boolean).join(' · ');
  const who = useWho(entry, todo);
  const doer = useDoer(entry);
  const take = (picked?: Swap) => {
    setAsking(false);
    haptic();
    src.tick(entry.id, picked);
  };
  return (
    <View testID="list-entry" style={{ flexGrow: 1 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: false }}
        aria-checked={false}
        accessibilityLabel={[entry.text, who.text].filter(Boolean).join(', ')}
        disabled={ro}
        onPress={() => take()}
        onLongPress={todo ? undefined : () => setAsking(true)}
        style={({ pressed }) => [
          { flexGrow: 1, minHeight: 104, gap: 4, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.successSoft : c.surface, transform: [{ scale: pressed ? 0.96 : 1 }] },
          holdable,
        ]}>
        <View testID="entry-icon" style={{ height: 30, justifyContent: 'center' }}>
          {icon ? <ItemIcon name={icon} size={24} /> : <Icon name="ellipse-outline" size={22} color={c.muted} />}
        </View>
        <Body numberOfLines={3} style={{ fontSize: 14, lineHeight: 18 }}>{entry.text}</Body>
        {more ? <Mono numberOfLines={2} style={{ color: c.muted, fontSize: 13 }}>{more}</Mono> : null}
        {doer.text ? <PersonLine person={doer.person} text={doer.text} testID="does-it" /> : null}
        {who.text ? <PersonLine person={who.person} text={who.text} testID="added-by" /> : null}
        {price !== undefined ? <Mono testID="entry-price" style={{ color: c.muted, fontSize: 13 }}>{euros(price)}</Mono> : null}
      </Pressable>
      {ro ? null : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tk.edit([entry.text, qty, entry.note].filter(Boolean).join(', '))}
        aria-expanded={editing}
        onPress={() => setEditing(!editing)}
        style={{ position: 'absolute', right: 0, top: 0, width: size.tap, height: size.tap, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="ellipsis-horizontal" size={16} color={c.muted} />
      </Pressable>
      )}
      {editing && <Editor entry={entry} siblings={siblings} close={() => setEditing(false)} askSwap={() => setAsking(true)} />}
      {asking && <SwapSheet entry={entry} onClose={() => setAsking(false)} onTake={take} />}
    </View>
  );
}

/**
 * On a list someone else sees: who added it, while it is to get ("added by Manon", never oneself),
 * and who took it and when, once ticked ("taken by Lucas · 18:02"; one's own: "taken · 18:02").
 */
/** Who does a chore still to do, this period: "Zoé does it". */
function useDoer(entry: ListItem): { person?: ListPerson; text: string } {
  const src = useListSource();
  const nameOf = usePersonOf();
  const owner = useListOwner();
  if (entry.done || !choresOn(src.list)) return { text: '' };
  const key = whoNow(src.list, entry, Date.now(), owner);
  if (!key) return { text: '' };
  const p = nameOf(key);
  return { person: p.person, text: tlx.doesIt(p.name, p.self) };
}

function useWho(entry: ListItem, todo: boolean): { person?: ListPerson; text: string } {
  const people = useListPeopleContext();
  if (!people.active) return { text: '' };
  if (entry.done) {
    if (!entry.doneBy || !entry.doneAt) return { text: '' };
    const person = people.other(entry.doneBy);
    return { person, text: tlx.takenBy(person?.name, doneWhen(entry.doneAt), todo) };
  }
  // Only while it is to get: at home, nobody has to fetch it.
  const person = entry.home ? undefined : people.other(entry.addedBy);
  return person ? { person, text: tlx.addedBy(person.name, todo) } : { text: '' };
}

/** "+N en stock" after ticking a stock item, N adjustable. */
function Restock({ entry, stock }: { entry: ListItem; stock: Item }) {
  const c = usePalette();
  // "2 boîtes" of an item with a box size is 2 × size units.
  const [n, setN] = useState(() => restockQty(entry, stock.unit, stock.box));
  const boxes = restockBoxes(entry, stock.box);
  const step = boxes ? stock.box!.size : 1;
  return (
    <Row style={{ gap: space.xs, marginLeft: 'auto', paddingBottom: space.sm, backgroundColor: c.bg, borderRadius: radius.md }}>
      <Button compact variant="ghost" icon="remove" accessibilityLabel={tl.less} disabled={n <= step} onPress={() => setN(n - step)} />
      <Button
        compact
        variant="soft"
        label={tl.restock(n)}
        onPress={() => {
          const ids = useStore.getState().restock([{ itemId: stock.id, delta: n, listId: entry.listId, ...(boxes ? { boxes: Math.max(1, Math.round(n / step)) } : {}) }]);
          useLists.getState().restocked(entry.id);
          undoable(tun.stock(tName(stock.name), n, stock.unit), () => {
            useStore.getState().undoMoves(ids);
            useLists.setState({ entries: useLists.getState().entries.map((e) => (e.id === entry.id ? { ...e, restockedAt: undefined, updatedAt: Date.now() } : e)) });
          });
        }}
      />
      <Button compact variant="ghost" icon="add" accessibilityLabel={tl.more} onPress={() => setN(n + step)} />
    </Row>
  );
}

function Editor({ entry, siblings, close, askSwap }: Props & { close: () => void; askSwap: () => void }) {
  const c = usePalette();
  const [text, setText] = useState(entry.text);
  const [qty, setQty] = useState(entry.qty === undefined ? '' : num(entry.qty));
  const [unit, setUnit] = useState(entry.unit ?? '');
  const [note, setNote] = useState(entry.note ?? '');
  const [brand, setBrand] = useState(entry.brand ?? '');
  const [variant, setVariant] = useState(entry.variant ?? '');
  const [icon, setIcon] = useState(entry.icon);
  const [price, setPrice] = useState(typedEuros(entry.price, isFr));
  const cents = price.trim() ? parseEuros(price) : undefined;
  const bad = cents === null;
  const src = useListSource();
  // On someone else's list: its text and amount only.
  const own = src.canManage;
  const cats = (own && src.list.cats) || [];
  const todo = src.list.kind === 'todo';
  const [cat, setCat] = useState(entry.cat && cats.some((x) => x.name === entry.cat) ? entry.cat : '');
  const subs = cats.find((x) => x.name === cat)?.subs ?? [];
  const [sub, setSub] = useState(entry.sub && subs.includes(entry.sub) ? entry.sub : '');
  // Who does it (chores): who does it now, or a first name being typed.
  const chores = own && choresOn(src.list);
  const owner = useListOwner();
  const [doer, setDoer] = useState(() => {
    const k = whoNow(src.list, entry, Date.now(), owner);
    return k && !k.startsWith('~') ? resolveWho(k, owner) : k;
  });
  const [typing, setTyping] = useState<string | null>(null);
  // An open "Someone else…" field with nothing typed changes nothing.
  const name = (typing !== null && typedName(typing)) || null;
  const [start] = useState({ text, qty, unit, note, cat, sub, brand, variant, icon, price, doer, name });
  const dirty = useDirty(start, { text, qty, unit, note, cat, sub, brand, variant, icon, price, doer, name });
  const pickCat = (name: string) => {
    setCat(name);
    setSub(subFor(text, cats.find((x) => x.name === name)) ?? '');
  };
  const { leave, dialog } = useLeaveGuard(dirty);
  const save = () => {
    if (!dirty || !text.trim() || cents === null) return;
    const n = parseFloat(qty.replace(',', '.'));
    src.edit(entry.id, {
      text: text.trim() || entry.text,
      qty: n > 0 ? n : undefined,
      unit: unit.trim() || undefined,
      note: note.trim() || undefined,
      brand: brand.trim() || undefined,
      variant: variant.trim() || undefined,
      icon,
      // Untouched, the field leaves the price as it is.
      ...(price !== start.price ? { price: cents } : {}),
      cat: cat || undefined,
      sub: (cat && sub) || undefined,
    });
    const picked = pickedPerson(doer, typing);
    if (chores && picked !== start.doer) useLists.getState().assign(entry.id, storedFor(src.list, picked, Date.now(), owner));
    close();
  };
  const move = (dir: -1 | 1) => useLists.getState().move(entry.id, dir, siblings!);
  const at = siblings?.findIndex((e) => e.id === entry.id) ?? -1;

  return (
    <Sheet open title={entry.text} guarded onClose={() => leave(close)} testID="entry-sheet">
    <View style={{ gap: space.md }}>
      <Row>
        <Field label={todo ? tlx.task : tl.text} value={text} onChangeText={setText} onSubmitEditing={save} />
      </Row>
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <StepperField label={tl.qty} name={tl.qty} value={parseFloat(qty.replace(',', '.')) || undefined} onChange={(v) => setQty(v ? num(v) : '')} inc={(v) => qtyInc(v, unit)} empty={unit ? 0 : 1} />
        {todo && !entry.unit ? null : <Field label={tl.unit} value={unit} onChangeText={setUnit} />}
      </Row>
      {/* A task has no unit, price or brand; one the old reading gave is shown, to be taken off. */}
      {(todo && entry.price === undefined) || !own ? null : (
        <>
          <Row>
            <Field label={tlx.price} value={price} onChangeText={setPrice} inputMode="decimal" maxLength={12} onSubmitEditing={save} />
          </Row>
          {bad && <Muted style={{ fontSize: 13, color: c.danger }}>{tlx.priceBad}</Muted>}
        </>
      )}
      {todo || !own ? null : (
        <Row style={{ flexWrap: 'wrap' }}>
          <Field label={tic.brand} value={brand} onChangeText={setBrand} maxLength={60} />
          <Field label={tic.variant} value={variant} onChangeText={setVariant} placeholder={tic.variantHint} maxLength={60} />
        </Row>
      )}
      {own && (
        <Row>
          <Field label={tl.note} value={note} onChangeText={setNote} onSubmitEditing={save} />
        </Row>
      )}
      {chores && <WhoPicker value={doer} onChange={setDoer} typing={typing} setTyping={setTyping} entries={src.entries.filter((e) => e.listId === src.list.id)} />}
      {own && <IconField value={icon} auto={defaultIcon(text)} onChange={setIcon} />}
      {cats.length > 0 && (
        <View style={{ gap: space.xs }} testID="entry-cat">
          <Eyebrow>{tl.cat}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
            <Chip label={tl.none} on={!cat} onPress={() => pickCat('')} />
            {cats.map((x) => (
              <Chip key={x.name} label={x.name} on={cat === x.name} onPress={() => pickCat(x.name)} />
            ))}
          </Row>
          {subs.length > 0 && (
            <>
              <Eyebrow>{tl.sub}</Eyebrow>
              <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                <Chip label={tl.none} on={!sub} onPress={() => setSub('')} />
                {subs.map((x) => (
                  <Chip key={x} label={x} on={sub === x} onPress={() => setSub(x)} />
                ))}
              </Row>
            </>
          )}
        </View>
      )}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {!entry.done && !todo && <Button compact variant="soft" icon="swap-horizontal" label={tk.title} onPress={askSwap} />}
        {swapOf(entry) && <Button compact variant="soft" icon="close" label={tk.clearSwap} onPress={() => src.clearSwap(entry.id)} />}
        {todo ? null : (
        <Button
          compact
          variant={entry.home ? 'primary' : 'soft'}
          icon={entry.home ? 'home' : 'home-outline'}
          label={th.toggle}
          {...pressedState(!!entry.home)}
          onPress={() => src.toggleHome(entry.id)}
        />
        )}
      </Row>
      {own && (
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact variant="danger" icon="trash-outline" label={t.delete} onPress={() => deleteEntry(entry.id)} />
        <Button
          compact
          variant="soft"
          icon="copy-outline"
          label={tst.duplicate}
          onPress={() => {
            useLists.getState().duplicateEntry(entry.id);
            leave(close);
          }}
        />
        {siblings && siblings.length > 1 && (
          <>
            <Button compact variant="ghost" icon="arrow-up" accessibilityLabel={tl.up} disabled={at <= 0} onPress={() => move(-1)} />
            <Button compact variant="ghost" icon="arrow-down" accessibilityLabel={tl.down} disabled={at >= siblings.length - 1} onPress={() => move(1)} />
          </>
        )}
      </Row>
      )}
      <SaveBar inline icon="checkmark" onSave={save} disabled={!dirty || !text.trim() || bad} />
    </View>
    {dialog}
    </Sheet>
  );
}
