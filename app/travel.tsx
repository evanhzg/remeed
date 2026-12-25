import type { Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { dropped } from '@/components/Drop';
import { Chip } from '@/components/diabetes';
import { DateField } from '@/components/DateField';
import { Body, Button, Card, Eyebrow, Field, goBack, Muted, PageHeader, Row, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { tName, showTime } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { useLists } from '@/lib/listsStore';
import { currentTrip, MARGINS, packing, shiftTime, type Trip, tripDays, validZone } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { tmo, ZONES } from '@/lib/modesText';
import { deviceZone } from '@/lib/push';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';
import { deleteTrip } from '@/lib/undo';

const close = () => goBack('/' as Href);

export default dropped(Travel);

/** The trip under way or next: its packing list from the stock, and the reminders in local time. */
function Travel() {
  const today = dayOf(Date.now());
  const trip = useModes((s) => currentTrip(s.modes?.trips ?? [], today));
  const [editing, setEditing] = useState(!trip);
  return (
    <Screen>
      <PageHeader title={tmo.trip} onClose={close} />
      {!trip || editing ? <TripForm key={trip?.id ?? 'new'} trip={trip} onDone={() => setEditing(false)} /> : <TripView trip={trip} onEdit={() => setEditing(true)} />}
    </Screen>
  );
}

function TripForm({ trip, onDone }: { trip?: Trip; onDone: () => void }) {
  const today = dayOf(Date.now());
  const [f, setF] = useState({ name: trip?.name ?? '', from: trip?.from ?? today, to: trip?.to ?? today, tz: trip?.tz ?? '', margin: trip?.margin ?? 2 });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const zoneOk = !f.tz || validZone(f.tz);
  const ok = f.to >= f.from && zoneOk;
  return (
    <>
      <Body>{tmo.tripIntro}</Body>
      <Field label={tmo.name} value={f.name} onChangeText={(name) => set({ name })} maxLength={80} />
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={tmo.from} value={f.from} onChange={(from) => set({ from, to: f.to < from ? from : f.to })} />
        <DateField label={tmo.to} value={f.to} onChange={(to) => set({ to })} />
      </Row>
      <View style={{ gap: space.sm }}>
        <Field label={tmo.zone} value={f.tz} onChangeText={(tz) => set({ tz: tz.trim() })} autoCapitalize="none" placeholder={tmo.sameZone} />
        {!zoneOk ? <Muted role="alert">{tmo.zoneBad}</Muted> : null}
        <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
          <Chip label={tmo.sameZone} on={!f.tz} onPress={() => set({ tz: '' })} />
          {ZONES.map((z) => (
            <Chip key={z} label={z.split('/').pop()!.replace(/_/g, ' ')} on={f.tz === z} onPress={() => set({ tz: z })} />
          ))}
        </Row>
        <Muted style={{ fontSize: 13 }}>{tmo.zoneHint}</Muted>
      </View>
      <View style={{ gap: space.sm }}>
        <Body>{tmo.margin}</Body>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {MARGINS.map((m) => (
            <Chip key={m} label={tmo.times2(m)} on={f.margin === m} onPress={() => set({ margin: m })} />
          ))}
        </Row>
        <Muted style={{ fontSize: 13 }}>{tmo.marginHint}</Muted>
      </View>
      <Button
        icon="checkmark"
        label={trip ? tmo.save : tmo.newTrip}
        disabled={!ok}
        onPress={() => {
          useModes.getState().saveTrip({ id: trip?.id, name: f.name.trim(), from: f.from, to: f.to, ...(f.tz ? { tz: f.tz } : {}), margin: f.margin });
          onDone();
        }}
      />
      {trip ? <Button variant="danger" icon="trash-outline" label={tmo.remove} onPress={() => {
        deleteTrip(trip.id);
        onDone();
      }} /> : null}
    </>
  );
}

function TripView({ trip, onEdit }: { trip: Trip; onEdit: () => void }) {
  const diabetes = useHasDiabetes();
  const items = useStore((s) => s.items);
  const moves = useStore((s) => s.moves);
  const entries = useDiabetes((s) => s.entries);
  const reminders = useReminders((s) => s.reminders);
  const days = tripDays(trip);
  const rows = useMemo(() => packing(items, entries, moves, days, trip.margin, Date.now()), [items, entries, moves, days, trip.margin]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const missing = rows.filter((r) => r.missing > 0);
  const home = deviceZone();
  const timed = trip.tz && trip.tz !== home ? reminders.filter((r) => r.enabled && r.time && !r.preset?.startsWith('sick:')).sort((a, b) => a.time!.localeCompare(b.time!)) : [];
  const toast = (text: string, undo: () => void) => useToast.getState().show({ text, action: tmo.undo, onUndo: undo });

  const makeList = () => {
    const l = useLists.getState();
    const id = l.addList(tmo.listName(trip.name), 'todo');
    for (const r of rows) l.add(id, tName(byId.get(r.itemId)!.name), { itemId: r.itemId, qty: r.need });
    for (const e of [...tmo.essentials, ...(diabetes ? tmo.essentialsDiabetes : [])]) l.add(id, e);
    toast(tmo.madeList, () => useLists.getState().removeList(id));
  };
  const addMissing = () => {
    const l = useLists.getState();
    const pharmacy = l.listIdOf('pharmacy');
    const added = missing.map((r) => l.add(pharmacy, tName(byId.get(r.itemId)!.name), { itemId: r.itemId, qty: r.missing })).filter((x): x is string => !!x);
    toast(tmo.addedMissing(added.length), () => added.forEach((x) => useLists.getState().removeEntry(x)));
  };

  return (
    <>
      <Card testID="trip" style={{ gap: space.xs }}>
        <Eyebrow>{trip.name || tmo.trip}</Eyebrow>
        <Body>{tmo.dates(trip.from, trip.to, days)}</Body>
        <Button compact variant="ghost" icon="create-outline" label={tmo.edit} onPress={onEdit} style={{ alignSelf: 'flex-start' }} />
      </Card>
      <Card testID="trip-pack" style={{ gap: space.sm }}>
        <Eyebrow>{tmo.pack}</Eyebrow>
        <Muted style={{ fontSize: 13 }}>{tmo.packHint}</Muted>
        {rows.map((r) => {
          const it = byId.get(r.itemId)!;
          return (
            <View key={r.itemId} testID="pack-row" style={{ gap: 2 }}>
              <Body>{tName(it.name)}</Body>
              <Muted style={{ fontSize: 13 }}>{tmo.need(r.need, it.unit, r.have)}</Muted>
              {r.missing ? <Body style={{ fontSize: 14 }}>{tmo.missing(r.missing, it.unit)}</Body> : null}
            </View>
          );
        })}
        <Muted style={{ fontSize: 13 }}>{tmo.noPace}</Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button compact icon="list-outline" label={tmo.makeList} onPress={makeList} />
          {missing.length ? <Button compact variant="soft" icon="medkit-outline" label={tmo.addMissing} onPress={addMissing} /> : null}
        </Row>
      </Card>
      {timed.length ? (
        <Card testID="trip-clock" style={{ gap: space.sm }}>
          <Eyebrow>{tmo.clock}</Eyebrow>
          <Muted style={{ fontSize: 13 }}>{tmo.clockHint}</Muted>
          {timed.map((r) => {
            // At the destination it rings at r.time; back home that moment reads:
            const back = shiftTime(r.time!, trip.from, trip.tz!, home);
            return <Body key={r.id}>{tmo.clockRow(r.title, showTime(r.time!), showTime(back.time) + (back.dayShift > 0 ? tmo.nextDay : back.dayShift < 0 ? tmo.prevDay : ''))}</Body>;
          })}
          <Body>{tmo.doctor}</Body>
        </Card>
      ) : null}
    </>
  );
}
