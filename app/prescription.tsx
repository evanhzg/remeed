import { type Href, useLocalSearchParams } from 'expo-router';
import { RULES } from '@/lib/input';
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { PhotoViewer } from '@/components/PhotoViewer';
import { DateField } from '@/components/DateField';
import { AmountField } from '@/components/AmountField';
import { Body, Button, Field, FieldLabel, goBack, Muted, PageHeader, Row, SaveBar, Screen, Stepper, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { ask, tName, tval } from '@/lib/i18n';
import { badDay, dayOf, typeOf } from '@/lib/itemTypes';
import { listKindFor } from '@/lib/lists';
import { type Photo, photoUri, pickImage, shrinkPhoto } from '@/lib/photo';
import { cleanRx, DEFAULT_EVERY, editedAutoUntil, MAX_FILLS, type Rx, validUntil } from '@/lib/prescriptions';
import { deleteRxPhoto, getRxPhoto, putRxPhoto } from '@/lib/rxPhotos';
import { useRx } from '@/lib/rxStore';
import { trx } from '@/lib/rxText';
import { useStore } from '@/lib/store';
import { useConfirm } from '@/lib/useConfirm';

const EVERY = [28, 30, 90];
const LEADS = [0, 3, 7, 14];
const close = () => goBack('/prescriptions' as Href);

/** Add or edit a prescription: /prescription?id= edits one. */
export default function Prescription() {
  const { id, item } = useLocalSearchParams<{ id?: string; item?: string }>();
  const [ready, setReady] = useState(useRx.persist.hasHydrated());
  useEffect(() => useRx.persist.onFinishHydration(() => setReady(true)), []);
  const rx = useRx((s) => s.list?.find((r) => r.id === id));
  if (!ready) return null;
  return <Form key={rx?.id ?? 'new'} rx={rx} forItem={item} />;
}

/** `forItem`: a new one opened from a medicine, filled in with what its page already says. */
function Form({ rx, forItem }: { rx?: Rx; forItem?: string }) {
  const items = useStore((s) => s.items).filter((i) => listKindFor(typeOf(i), i.name) === 'pharmacy');
  const [from] = useState(() => (rx ? undefined : useStore.getState().items.find((i) => i.id === forItem)));
  const [start] = useState(() => ({
    name: rx?.name ?? (from ? tName(from.name) : ''),
    by: rx?.by ?? from?.details?.prescriber ?? '',
    // A date already past is the last prescription's, not the one being added.
    until: rx?.until ?? ((from?.details?.rxEnd ?? '') >= dayOf(Date.now()) ? from!.details!.rxEnd! : ''),
    lead: rx?.lead,
    fills: rx?.fills ?? 6,
    done: rx?.done ?? 0,
    from: rx?.from ?? dayOf(Date.now()),
    last: rx?.last ?? dayOf(Date.now()),
    every: String(rx?.every ?? DEFAULT_EVERY),
    items: rx?.items ?? (from ? [from.id] : ([] as string[])),
  }));
  const [f, setF] = useState(start);
  const c = usePalette();
  const [confirm, press] = useConfirm(ask(trx.remove));
  // The photo as saved here (undefined while it is read), and as it will be: null removes it.
  const [savedPhoto, setSavedPhoto] = useState<Photo | null | undefined>(rx ? undefined : null);
  const [photo, setPhoto] = useState<Photo | null | undefined>(rx ? undefined : null);
  const [photoError, setPhotoError] = useState('');
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    if (!rx) return;
    void getRxPhoto(rx.id).then((p) => {
      setSavedPhoto(p);
      setPhoto((cur) => (cur === undefined ? p : cur));
    });
  }, [rx]);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));
  const photoChanged = photo !== undefined && photo !== savedPhoto;
  const dirty = useDirty(start, f) || photoChanged;
  const { leave, dialog } = useLeaveGuard(dirty);

  const every = Number(f.every);
  // What the validity field shows: the day given, else the one the record would get.
  const counted = f.done > 0 ? f.last : f.from;
  // The date a pick-up wrote down, as the edits of the dates or the count leave it (a renewal, a correction).
  const autoUntil = editedAutoUntil(rx, { from: f.from, done: f.done, last: f.done > 0 ? f.last : undefined, every: every || DEFAULT_EVERY });
  const until = f.until || (!counted || badDay(counted) || !f.from || badDay(f.from) ? '' : validUntil({ from: f.from, autoUntil, done: f.done, last: f.done > 0 ? f.last : undefined, every: every || DEFAULT_EVERY }));
  const tooEarly = !!until && !badDay(until) && !!counted && !badDay(counted) && until < counted;
  // The same checks as the synced record: what can't be read back is not saved.
  const next = cleanRx({ list: [{ id: rx?.id ?? 'new', name: f.name.trim(), by: f.by.trim(), from: f.from, fills: f.fills, done: f.done, last: f.done > 0 ? f.last : undefined, every, items: f.items, until: f.until || undefined, autoUntil, lead: f.lead }] })?.[0];
  const ok = !!next && !!next.name && Number.isInteger(every) && next.every === every && next.done === f.done && !badDay(f.until) && !tooEarly;
  const save = async () => {
    if (!ok) return;
    const id = useRx.getState().save({ ...next, id: rx?.id });
    if (photoChanged) await (photo ? putRxPhoto(id, photo) : deleteRxPhoto(id)).catch(() => setPhotoError(trx.photoFailed));
    close();
  };
  const choose = () =>
    void pickImage().then(async (file) => {
      if (!file) return;
      try {
        setPhoto(await shrinkPhoto(file));
        setPhotoError('');
      } catch {
        setPhotoError(trx.photoFailed);
      }
    });
  const fills = (n: number) => {
    const total = Math.min(MAX_FILLS, Math.max(1, n));
    set({ fills: total, done: Math.min(f.done, total) });
  };
  return (
    <>
      <Screen>
        <PageHeader title={rx ? trx.editTitle : trx.add} guarded onClose={() => leave(close)} />
        <Field label={trx.name} value={f.name} onChangeText={(name) => set({ name })} placeholder={trx.namePh} maxLength={120} />
        <Field label={trx.by} value={f.by} onChangeText={(by) => set({ by })} maxLength={120} />
        <Row testID="rx-fills" style={{ justifyContent: 'space-between' }}>
          <Body style={{ flex: 1 }}>{trx.fills}</Body>
          <Stepper name={trx.fills} said={{ less: trx.stepLess(trx.fills, f.fills), more: trx.stepMore(trx.fills, f.fills), now: trx.stepNow(trx.fills, f.fills) }} value={f.fills} onMinus={() => fills(f.fills - 1)} onPlus={() => fills(f.fills + 1)} />
        </Row>
        <Row testID="rx-done" style={{ justifyContent: 'space-between' }}>
          <Body style={{ flex: 1 }}>{trx.done}</Body>
          <Stepper name={trx.done} said={{ less: trx.stepLess(trx.done, f.done), more: trx.stepMore(trx.done, f.done), now: trx.stepNow(trx.done, f.done) }} value={f.done} onMinus={() => set({ done: Math.max(0, f.done - 1) })} onPlus={() => set({ done: Math.min(f.fills, f.done + 1) })} />
        </Row>
        <Row>{f.done > 0 ? <DateField label={trx.last} value={f.last} onChange={(last) => set({ last })} /> : <DateField label={trx.first} value={f.from} onChange={(from) => set({ from })} />}</Row>
        {/* A year from the first pick-up until another day is given. */}
        <View style={{ gap: 4 }}>
          <Row>
            <DateField label={trx.until} value={until} onChange={(v) => set({ until: v })} />
          </Row>
          {tooEarly ? (
            <Muted role="alert" style={{ color: c.danger, fontSize: 13 }}>
              {f.done > 0 ? trx.untilBeforeLast : trx.untilBeforeFirst}
            </Muted>
          ) : null}
        </View>
        <View style={{ gap: space.sm }}>
          <Row>
            <AmountField label={trx.every} value={f.every} onChangeText={(v) => set({ every: v })} rule={{ ...RULES.days, required: true }} maxLength={3} />
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {EVERY.map((n) => (
              <Chip key={n} label={trx.days(n)} on={every === n} onPress={() => set({ every: String(n) })} />
            ))}
          </Row>
        </View>
        <View testID="rx-lead" style={{ gap: space.sm }}>
          <FieldLabel>{trx.lead}</FieldLabel>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {[undefined, ...LEADS].map((n) => (
              <Chip key={n ?? 'week'} label={n === undefined ? trx.leadDefault : trx.leadDays(n)} on={f.lead === n} onPress={() => set({ lead: n })} />
            ))}
          </Row>
          <Muted style={{ fontSize: 13 }}>{trx.leadHint}</Muted>
        </View>
        {items.length ? (
          <View testID="rx-items" style={{ gap: space.sm }}>
            <FieldLabel>{trx.covers}</FieldLabel>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {items.map((i) => {
                const on = f.items.includes(i.id);
                return <Chip key={i.id} label={tName(i.name)} on={on} onPress={() => set({ items: on ? f.items.filter((x) => x !== i.id) : [...f.items, i.id] })} />;
              })}
            </Row>
            <Muted style={{ fontSize: 13 }}>{trx.coversHint}</Muted>
          </View>
        ) : null}
        <View testID="rx-photo" style={{ gap: space.sm }}>
          <FieldLabel>{trx.photo}</FieldLabel>
          {photo ? (
            <Pressable accessibilityRole="button" accessibilityLabel={trx.photoOpen} onPress={() => setViewing(true)} style={{ alignSelf: 'flex-start' }}>
              <Image testID="rx-photo-thumb" source={{ uri: photoUri(photo) }} style={{ width: 120, height: Math.round((120 * photo.height) / photo.width), maxHeight: 200, borderRadius: radius.md }} resizeMode="cover" />
            </Pressable>
          ) : null}
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {photo !== undefined && <Button compact variant="soft" icon="camera-outline" label={photo ? trx.photoChange : trx.photoAdd} onPress={choose} />}
            {photo ? <Button compact variant="ghost" icon="close" label={trx.photoRemove} onPress={() => setPhoto(null)} /> : null}
          </Row>
          {photoError ? <Muted style={{ fontSize: 13 }}>{photoError}</Muted> : null}
          <Muted style={{ fontSize: 13 }}>{trx.photoHint}</Muted>
        </View>
        {rx ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirm ? ask(trx.remove) : trx.remove}
            onPress={() =>
              press(() => {
                useRx.getState().remove(rx.id);
                void deleteRxPhoto(rx.id);
                close();
              })
            }
          />
        ) : null}
        {/* One filled in from a medicine can be saved as it is. */}
        <SaveBar onSave={() => void save()} disabled={!ok || (!dirty && !from)} why={ok ? undefined : !f.name.trim() ? tval.missing([trx.name]) : tval.fixRed} />
      </Screen>
      <PhotoViewer photo={viewing && photo ? photo : null} onClose={() => setViewing(false)} />
      {dialog}
    </>
  );
}
