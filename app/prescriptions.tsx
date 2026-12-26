import { type Href, Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AmountField } from '@/components/AmountField';
import { PhotoViewer } from '@/components/PhotoViewer';
import { NoRing } from '@/components/PushPrompt';
import { Body, Button, Card, Display, Empty, Eyebrow, goBack, H2, IconButton, Muted, PageHeader, Row, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { colon, tName, tpk } from '@/lib/i18n';
import { amountOf, anyInvalid, type Rule, RULES } from '@/lib/input';
import { dayOf } from '@/lib/itemTypes';
import { pendingFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import { boxWord } from '@/lib/packs';
import type { Photo } from '@/lib/photo';
import { bookDay, bookPreset, endsOn, endsSoon, isLastFill, lapsed, lastUnits, MAX_BOXES, nextFill, pickBoxes, planTrip, type Rx, type Trip, validUntil } from '@/lib/prescriptions';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { getRxPhoto, loadRxPhotos, useRxPhotos } from '@/lib/rxPhotos';
import { useRx } from '@/lib/rxStore';
import { trx, validity } from '@/lib/rxText';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';

const edit = (id?: string) => router.push((id ? `/prescription?id=${id}` : '/prescription') as Href);

/** Prescriptions picked up in several times, and the one trip that covers the next pick-ups. */
export default function Prescriptions() {
  const [viewing, setViewing] = useState<Photo | null>(null);
  useEffect(() => void loadRxPhotos(), []);
  const list = useRx((s) => s.list) ?? [];
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  const now = Date.now();
  const today = dayOf(now);
  const trip = planTrip(list, items, entries, moves, now);
  const order = [...list].sort((a, b) => (nextFill(a, today) ?? '9').localeCompare(nextFill(b, today) ?? '9'));
  return (
    <Screen>
      <PageHeader back title={trx.title} onClose={() => goBack('/follow' as Href)} />
      {trip ? (
        <Card testID="rx-trip" style={{ gap: space.sm }}>
          <Eyebrow>{trx.trip}</Eyebrow>
          <Display style={{ fontSize: 24, lineHeight: 30 }}>{trip.day === today ? trx.today : trx.day(trip.day)}</Display>
          <Body>{trip.fills.map((f) => f.rx.name).join(', ')}</Body>
          {trip.fills.length > 1 ? <Muted>{trx.together(trip.fills.length)}</Muted> : null}
          {trip.short.length ? <Muted>{trx.short(trip.short.map((i) => tName(i.name)).join(', '))}</Muted> : null}
          <Prepare trip={trip} />
        </Card>
      ) : null}
      {order.length ? order.map((rx) => <RxCard key={rx.id} rx={rx} today={today} onPhoto={setViewing} />) : <Empty icon="document-text-outline" title={trx.empty} hint={trx.emptyHint} />}
      <Button icon="add" variant={order.length ? 'soft' : 'primary'} label={trx.add} onPress={() => edit()} />
      {order.length ? <Muted style={{ fontSize: 13 }}>{trx.note}</Muted> : null}
      <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />
    </Screen>
  );
}

function RxCard({ rx, today, onPhoto }: { rx: Rx; today: string; onPhoto: (p: Photo) => void }) {
  const items = useStore((s) => s.items).filter((i) => rx.items.includes(i.id));
  const due = nextFill(rx, today);
  const hasPhoto = useRxPhotos((s) => s.ids.includes(rx.id));
  const book = bookDay(rx, Date.now());
  const preset = bookPreset(rx);
  const reminder = useReminders((s) => s.reminders.find((r) => r.preset === preset));
  const resolved = useResolvedReminders();
  const planned = reminder?.enabled && !reminder.lastDone ? reminder.nextDue : undefined;
  const remind = () => {
    if (!book) return;
    const { add, update } = useReminders.getState();
    // The circle may see reminders: the title never names the prescription.
    if (reminder) update(reminder.id, { nextDue: book, lastDone: undefined, enabled: true });
    else add({ kind: 'custom', title: trx.bookTitle, enabled: true, preset, nextDue: book, link: '/prescriptions' });
  };
  // Just picked up: what may go into the stock, until answered.
  const [asking, setAsking] = useState(false);
  const pick = () => {
    const before = useRx.getState().pick(rx.id, today);
    if (!before) return;
    setAsking(true);
    const undo = () => {
      setAsking(false);
      useRx.getState().save(before);
    };
    useToast.getState().show({ text: trx.pickedToast(rx.name), action: trx.undo, onUndo: undo });
  };
  return (
    <Card testID="rx-card" style={{ gap: space.sm }}>
      <View>
        <H2>{rx.name}</H2>
        {rx.by ? <Muted>{rx.by}</Muted> : null}
      </View>
      {due ? (
        <Body>{`${trx.fill(rx.done + 1, rx.fills)} · ${due <= today ? trx.today : trx.from(due)}`}</Body>
      ) : (
        <Body>{lapsed(rx, today) ? trx.lapsed(validUntil(rx)) : trx.over}</Body>
      )}
      {lapsed(rx, today) ? null : <Muted>{validity(endsOn(rx, today), validUntil(rx), endsSoon(rx, today))}</Muted>}
      {asking ? <AddBoxes rx={rx} onDone={() => setAsking(false)} /> : null}
      {isLastFill(rx, today) ? <Muted>{trx.lastFill}</Muted> : null}
      {book && planned ? <Muted>{trx.booked(planned)}</Muted> : null}
      {book && planned ? <NoRing list={resolved.filter((r) => r.preset === preset)} /> : null}
      {items.length ? (
        <Row style={{ flexWrap: 'wrap', columnGap: space.md, rowGap: 0 }}>
          {items.map((i) => (
            <Link key={i.id} href={`/item/${i.id}` as Href} style={{ paddingVertical: 10 }}>
              <Muted style={{ textDecorationLine: 'underline' }}>{tName(i.name)}</Muted>
            </Link>
          ))}
        </Row>
      ) : null}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {due ? <Button compact variant={due <= today ? 'primary' : 'soft'} icon="checkmark" label={trx.picked} onPress={pick} /> : null}
        {hasPhoto ? <Button compact variant="soft" icon="document-text-outline" label={trx.photoSee} onPress={() => void getRxPhoto(rx.id).then((p) => p && onPhoto(p))} /> : null}
        {book && !planned ? <Button compact variant="soft" icon="notifications-outline" label={trx.book} onPress={remind} /> : null}
        <Button compact variant="ghost" icon="create-outline" label={trx.edit} accessibilityLabel={trx.editOne(rx.name)} onPress={() => edit(rx.id)} />
      </Row>
    </Card>
  );
}

/** Before going: what to ask for, what to bring, and the covered medicines put on the pharmacy list in one tap. */
function Prepare({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  const items = useStore((s) => s.items);
  const moves = useStore((s) => s.moves);
  const lists = useLists((s) => s.lists);
  const rows = useLists((s) => s.entries);
  if (!open) return <Button compact variant="soft" icon="bag-handle-outline" label={trx.prepare} onPress={() => setOpen(true)} />;
  const { lines, rest } = pickBoxes({ items: trip.fills.flatMap((f) => f.rx.items) }, items, moves);
  const all = [...lines, ...rest.map((item) => ({ item, boxes: 0 }))];
  const ids = lists.filter((l) => l.kind === 'pharmacy' || l.kind === 'groceries').map((l) => l.id);
  const missing = all.filter((l) => !pendingFor(rows, ids, l.item.id));
  const add = () => {
    for (const { item, boxes } of missing) {
      const { addStockItem, edit } = useLists.getState();
      const listId = addStockItem(item.id, tName(item.name), useLists.getState().listIdOf('pharmacy'));
      // The one just added, never a ticked one from an earlier trip.
      const entry = useLists.getState().entries.find((e) => !e.done && e.itemId === item.id && e.listId === listId && e.unit);
      if (entry && boxes) edit(entry.id, { qty: boxes, unit: boxWord(item.box!.label, boxes, tpk.words) });
    }
  };
  return (
    <View testID="rx-prepare" style={{ gap: space.sm }}>
      {all.length ? (
        <>
          <Eyebrow>{trx.ask}</Eyebrow>
          {all.map(({ item, boxes }) => (
            <Body key={item.id}>{boxes ? trx.boxes(tName(item.name), boxes, boxWord(item.box!.label, boxes, tpk.words)) : tName(item.name)}</Body>
          ))}
        </>
      ) : null}
      <Eyebrow>{trx.bring}</Eyebrow>
      <Body>{trx.bringRx(trip.fills.map((f) => f.rx.name).join(', '))}</Body>
      <Body>{trx.bringCards}</Body>
      {!all.length ? null : missing.length ? (
        <Button compact icon="add" label={trx.toList} onPress={add} />
      ) : (
        <Button compact variant="soft" icon="list-outline" label={trx.openList} onPress={() => router.push(`/lists/${useLists.getState().listIdOf('pharmacy')}` as Href)} />
      )}
    </View>
  );
}

/**
 * After a pick-up: what to add to the stock, to check and confirm. Boxes as many as last time; for a
 * medicine with no box size, the quantity is asked for. Nothing when it covers nothing of the stock.
 */
function AddBoxes({ rx, onDone }: { rx: Rx; onDone: () => void }) {
  const [{ lines, rest }] = useState(() => pickBoxes(rx, useStore.getState().items, useStore.getState().moves));
  const [boxes, setBoxes] = useState<Record<string, number>>(() => Object.fromEntries(lines.map((l) => [l.item.id, l.boxes])));
  // As many units as last time, else to be typed: nothing is guessed.
  const [units, setUnits] = useState<Record<string, string>>(() => Object.fromEntries(rest.map((i) => [i.id, lastUnits(i.id, useStore.getState().moves)])));
  if (!lines.length && !rest.length) return null;
  const set = (id: string, n: number) => setBoxes({ ...boxes, [id]: Math.max(0, Math.min(MAX_BOXES, n)) });
  const rows = [
    ...lines.map(({ item }) => ({ itemId: item.id, boxes: boxes[item.id], delta: boxes[item.id] * item.box!.size })),
    ...rest.map((item) => ({ itemId: item.id, delta: amountOf(units[item.id], RULES.stock) ?? 0 })),
  ];
  const bad = anyInvalid(...rest.map((i): [string, Rule] => [units[i.id], RULES.stock]));
  const add = () => {
    const ids = useStore.getState().restock(rows);
    useToast.getState().show({ text: trx.added, action: trx.undo, onUndo: () => useStore.getState().undoMoves(ids) });
    onDone();
  };
  return (
    <View testID="rx-boxes" style={{ gap: space.sm }}>
      <Body accessibilityRole="header">{trx.addTitle}</Body>
      <Muted>{lines.length ? trx.addHint : trx.addQtyHint}</Muted>
      {lines.map(({ item }) => {
        const n = boxes[item.id];
        const name = tName(item.name);
        return (
          <Row key={item.id} style={{ gap: space.xs }}>
            <View style={{ flex: 1 }}>
              <Body>{name}</Body>
              <Muted>{`${n} ${boxWord(item.box!.label, n, tpk.words)} (${n * item.box!.size})`}</Muted>
            </View>
            <IconButton icon="remove" label={`${name}${colon} ${tpk.fewer}`} disabled={n === 0} onPress={() => set(item.id, n - 1)} />
            <IconButton icon="add" label={`${name}${colon} ${tpk.more}`} onPress={() => set(item.id, n + 1)} />
          </Row>
        );
      })}
      {rest.map((item) => (
        <Row key={item.id}>
          <AmountField label={trx.qty(tName(item.name), item.unit)} value={units[item.id]} onChangeText={(v) => setUnits({ ...units, [item.id]: v })} rule={RULES.stock} />
        </Row>
      ))}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact icon="add" label={trx.addBoxes} disabled={bad || rows.every((r) => !r.delta)} onPress={add} />
        <Button compact variant="ghost" label={trx.notNow} onPress={onDone} />
      </Row>
    </View>
  );
}
