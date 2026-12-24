import { type Href, Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { PhotoViewer } from '@/components/PhotoViewer';
import { NoRing } from '@/components/PushPrompt';
import { Body, Button, Card, Display, Empty, Eyebrow, goBack, H2, IconButton, Muted, PageHeader, Row, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { tName, tpk } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { boxWord } from '@/lib/packs';
import type { Photo } from '@/lib/photo';
import { bookDay, bookPreset, MAX_BOXES, nextFill, pickBoxes, planTrip, type Rx } from '@/lib/prescriptions';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { getRxPhoto, loadRxPhotos, useRxPhotos } from '@/lib/rxPhotos';
import { useRx } from '@/lib/rxStore';
import { trx } from '@/lib/rxText';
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
  const order = [...list].sort((a, b) => (nextFill(a) ?? '9').localeCompare(nextFill(b) ?? '9'));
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
  const due = nextFill(rx);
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
      {due ? <Body>{`${trx.fill(rx.done + 1, rx.fills)} · ${due <= today ? trx.today : trx.from(due)}`}</Body> : <Body>{trx.over}</Body>}
      {asking ? <AddBoxes rx={rx} onDone={() => setAsking(false)} /> : null}
      {due && rx.done + 1 === rx.fills ? <Muted>{trx.lastFill}</Muted> : null}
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

/** After a pick-up: the boxes to add to the stock, as many as last time, to check and confirm. Nothing for one that covers no boxed item. */
function AddBoxes({ rx, onDone }: { rx: Rx; onDone: () => void }) {
  const [{ lines, rest }] = useState(() => pickBoxes(rx, useStore.getState().items, useStore.getState().moves));
  const [boxes, setBoxes] = useState<Record<string, number>>(() => Object.fromEntries(lines.map((l) => [l.item.id, l.boxes])));
  if (!lines.length) return null;
  const set = (id: string, n: number) => setBoxes({ ...boxes, [id]: Math.max(0, Math.min(MAX_BOXES, n)) });
  const add = () => {
    const ids = useStore.getState().restock(lines.map(({ item }) => ({ itemId: item.id, boxes: boxes[item.id], delta: boxes[item.id] * item.box!.size })));
    useToast.getState().show({ text: trx.added, action: trx.undo, onUndo: () => useStore.getState().undoMoves(ids) });
    onDone();
  };
  return (
    <View testID="rx-boxes" style={{ gap: space.sm }}>
      <Body accessibilityRole="header">{trx.addTitle}</Body>
      <Muted>{trx.addHint}</Muted>
      {lines.map(({ item }) => {
        const n = boxes[item.id];
        const name = tName(item.name);
        return (
          <Row key={item.id} style={{ gap: space.xs }}>
            <View style={{ flex: 1 }}>
              <Body>{name}</Body>
              <Muted>{`${n} ${boxWord(item.box!.label, n, tpk.words)} (${n * item.box!.size})`}</Muted>
            </View>
            <IconButton icon="remove" label={`${name} : ${tpk.fewer}`} disabled={n === 0} onPress={() => set(item.id, n - 1)} />
            <IconButton icon="add" label={`${name} : ${tpk.more}`} onPress={() => set(item.id, n + 1)} />
          </Row>
        );
      })}
      {rest.length ? <Muted>{trx.byHand(rest.map((i) => tName(i.name)).join(', '))}</Muted> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact icon="add" label={trx.addBoxes} disabled={lines.every((l) => !boxes[l.item.id])} onPress={add} />
        <Button compact variant="ghost" label={trx.notNow} onPress={onDone} />
      </Row>
    </View>
  );
}
