import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Body, Button, Field, Mono, pressedState, Row, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { num, t, th, tl } from '@/lib/i18n';
import { type ListItem, qtyLabel, restockQty } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { useStore } from '@/lib/store';

type Props = { entry: ListItem; siblings?: ListItem[] };

/** Tap ticks; long press marks it "à la maison" (or back); ⋯ edits. */
export function ListEntryRow({ entry, siblings }: Props) {
  const c = usePalette();
  const [editing, setEditing] = useState(false);
  const stock = useStore((s) => (entry.itemId ? s.items.find((i) => i.id === entry.itemId) : undefined));
  const qty = qtyLabel(entry, num);
  const home = !!entry.home && !entry.done;

  return (
    <View
      testID="list-entry"
      style={[{ borderBottomWidth: 1, borderBottomColor: c.line }, home && { backgroundColor: c.homeSoft, borderRadius: radius.sm, paddingLeft: space.sm }]}>
      <Row style={{ gap: space.sm }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: entry.done }}
          aria-checked={entry.done}
          accessibilityLabel={home ? `${entry.text}, ${th.label}` : entry.text}
          onPress={() => useLists.getState().toggle(entry.id)}
          onLongPress={() => useLists.getState().toggleHome(entry.id)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingVertical: space.sm }}>
          <Ionicons name={entry.done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={entry.done ? c.success : c.muted} />
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={entry.done ? { color: c.muted, textDecorationLine: 'line-through' } : undefined}>{entry.text}</Body>
            {entry.note ? <Mono style={{ color: home ? c.ink2 : c.muted, fontSize: 12 }}>{entry.note}</Mono> : null}
          </View>
          {qty ? <Mono style={{ color: home ? c.ink2 : c.muted }}>{qty}</Mono> : null}
          {home ? <Ionicons name="home" size={18} color={c.home} /> : null}
        </Pressable>
        <Button compact variant="ghost" icon="ellipsis-horizontal" accessibilityLabel={tl.options(entry.text)} onPress={() => setEditing(!editing)} />
      </Row>
      {stock && (
        <Row style={{ gap: space.sm, flexWrap: 'wrap', paddingLeft: 38 }}>
          <Pressable accessibilityRole="link" onPress={() => router.push(`/item/${stock.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: size.tap }}>
            <Ionicons name="cube-outline" size={16} color={c.muted} />
            <Mono style={{ color: home ? c.ink2 : c.muted, fontSize: 12 }}>{tl.inStock(stock.qty, stock.unit)}</Mono>
          </Pressable>
          {entry.done && (entry.restockedAt ? <Mono style={{ color: c.success, fontSize: 12 }}>✓ {tl.restocked}</Mono> : <Restock entry={entry} stockId={stock.id} unit={stock.unit} />)}
        </Row>
      )}
      {editing && <Editor entry={entry} siblings={siblings} close={() => setEditing(false)} />}
    </View>
  );
}

/** "+N en stock" after ticking a stock item, N adjustable. */
function Restock({ entry, stockId, unit }: { entry: ListItem; stockId: string; unit: string }) {
  const c = usePalette();
  const [n, setN] = useState(() => restockQty(entry, unit));
  return (
    <Row style={{ gap: space.xs, marginLeft: 'auto', paddingBottom: space.sm, backgroundColor: c.bg, borderRadius: radius.md }}>
      <Button compact variant="ghost" icon="remove" accessibilityLabel={tl.less} disabled={n <= 1} onPress={() => setN(n - 1)} />
      <Button
        compact
        variant="soft"
        label={tl.restock(n)}
        onPress={() => {
          useStore.getState().bump(stockId, n, 'restock');
          useLists.getState().restocked(entry.id);
        }}
      />
      <Button compact variant="ghost" icon="add" accessibilityLabel={tl.more} onPress={() => setN(n + 1)} />
    </Row>
  );
}

function Editor({ entry, siblings, close }: Props & { close: () => void }) {
  const [text, setText] = useState(entry.text);
  const [qty, setQty] = useState(entry.qty === undefined ? '' : num(entry.qty));
  const [unit, setUnit] = useState(entry.unit ?? '');
  const [note, setNote] = useState(entry.note ?? '');
  const save = () => {
    const n = parseFloat(qty.replace(',', '.'));
    useLists.getState().edit(entry.id, {
      text: text.trim() || entry.text,
      qty: n > 0 ? n : undefined,
      unit: unit.trim() || undefined,
      note: note.trim() || undefined,
    });
    close();
  };
  const move = (dir: -1 | 1) => useLists.getState().move(entry.id, dir, siblings!);
  const at = siblings?.findIndex((e) => e.id === entry.id) ?? -1;

  return (
    <View style={{ gap: space.sm, paddingBottom: space.md }}>
      <Row>
        <Field label={tl.text} value={text} onChangeText={setText} onSubmitEditing={save} />
      </Row>
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Field label={tl.qty} value={qty} onChangeText={setQty} keyboardType="decimal-pad" inputMode="decimal" />
        <Field label={tl.unit} value={unit} onChangeText={setUnit} />
      </Row>
      <Row>
        <Field label={tl.note} value={note} onChangeText={setNote} onSubmitEditing={save} />
      </Row>
      <Row>
        <Button
          compact
          variant={entry.home ? 'primary' : 'soft'}
          icon={entry.home ? 'home' : 'home-outline'}
          label={th.toggle}
          {...pressedState(!!entry.home)}
          onPress={() => useLists.getState().toggleHome(entry.id)}
        />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact variant="danger" icon="trash-outline" label={t.delete} onPress={() => useLists.getState().removeEntry(entry.id)} />
        {siblings && siblings.length > 1 && (
          <>
            <Button compact variant="ghost" icon="arrow-up" accessibilityLabel={tl.up} disabled={at <= 0} onPress={() => move(-1)} />
            <Button compact variant="ghost" icon="arrow-down" accessibilityLabel={tl.down} disabled={at >= siblings.length - 1} onPress={() => move(1)} />
          </>
        )}
        <View style={{ flex: 1 }} />
        <Button compact icon="checkmark" label={t.save} onPress={save} />
      </Row>
    </View>
  );
}
