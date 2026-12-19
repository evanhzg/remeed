import { type Href, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { DateField } from '@/components/Reminders';
import { Body, Button, Field, FieldLabel, goBack, Muted, PageHeader, Row, SaveBar, Screen, Stepper, useDirty, useLeaveGuard } from '@/components/ui';
import { space } from '@/constants/theme';
import { tName } from '@/lib/i18n';
import { dayOf, typeOf } from '@/lib/itemTypes';
import { listKindFor } from '@/lib/lists';
import { cleanRx, DEFAULT_EVERY, MAX_FILLS, type Rx } from '@/lib/prescriptions';
import { useRx } from '@/lib/rxStore';
import { trx } from '@/lib/rxText';
import { useStore } from '@/lib/store';

const EVERY = [28, 30, 90];
const close = () => goBack('/prescriptions' as Href);

/** Add or edit a prescription: /prescription?id= edits one. */
export default function Prescription() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [ready, setReady] = useState(useRx.persist.hasHydrated());
  useEffect(() => useRx.persist.onFinishHydration(() => setReady(true)), []);
  const rx = useRx((s) => s.list?.find((r) => r.id === id));
  if (!ready) return null;
  return <Form key={rx?.id ?? 'new'} rx={rx} />;
}

function Form({ rx }: { rx?: Rx }) {
  const items = useStore((s) => s.items).filter((i) => listKindFor(typeOf(i)) === 'pharmacy');
  const [start] = useState(() => ({
    name: rx?.name ?? '',
    by: rx?.by ?? '',
    fills: rx?.fills ?? 6,
    done: rx?.done ?? 0,
    from: rx?.from ?? dayOf(Date.now()),
    last: rx?.last ?? dayOf(Date.now()),
    every: String(rx?.every ?? DEFAULT_EVERY),
    items: rx?.items ?? ([] as string[]),
  }));
  const [f, setF] = useState(start);
  const [confirm, setConfirm] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));
  const dirty = useDirty(start, f);
  const { leave, dialog } = useLeaveGuard(dirty);

  const every = Number(f.every);
  // The same checks as the synced record: what can't be read back is not saved.
  const next = cleanRx({ list: [{ id: rx?.id ?? 'new', name: f.name.trim(), by: f.by.trim(), from: f.from, fills: f.fills, done: f.done, last: f.done > 0 ? f.last : undefined, every, items: f.items }] })?.[0];
  const ok = !!next && !!next.name && Number.isInteger(every) && next.every === every && next.done === f.done;
  const save = () => {
    if (!ok) return;
    useRx.getState().save({ ...next, id: rx?.id });
    close();
  };
  const fills = (n: number) => {
    const total = Math.min(MAX_FILLS, Math.max(1, n));
    set({ fills: total, done: Math.min(f.done, total) });
  };
  return (
    <>
      <Screen>
        <PageHeader title={rx ? trx.editTitle : trx.add} onClose={() => leave(close)} />
        <Field label={trx.name} value={f.name} onChangeText={(name) => set({ name })} placeholder={trx.namePh} maxLength={120} />
        <Field label={trx.by} value={f.by} onChangeText={(by) => set({ by })} maxLength={120} />
        <Row testID="rx-fills" style={{ justifyContent: 'space-between' }}>
          <Body style={{ flex: 1 }}>{trx.fills}</Body>
          <Stepper value={f.fills} onMinus={() => fills(f.fills - 1)} onPlus={() => fills(f.fills + 1)} />
        </Row>
        <Row testID="rx-done" style={{ justifyContent: 'space-between' }}>
          <Body style={{ flex: 1 }}>{trx.done}</Body>
          <Stepper value={f.done} onMinus={() => set({ done: Math.max(0, f.done - 1) })} onPlus={() => set({ done: Math.min(f.fills, f.done + 1) })} />
        </Row>
        <Row>{f.done > 0 ? <DateField label={trx.last} value={f.last} onChange={(last) => set({ last })} /> : <DateField label={trx.first} value={f.from} onChange={(from) => set({ from })} />}</Row>
        <View style={{ gap: space.sm }}>
          <Field label={trx.every} value={f.every} onChangeText={(v) => set({ every: v })} keyboardType="number-pad" maxLength={3} />
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {EVERY.map((n) => (
              <Chip key={n} label={trx.days(n)} on={every === n} onPress={() => set({ every: String(n) })} />
            ))}
          </Row>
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
        {rx ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirm ? `${trx.remove} ?` : trx.remove}
            onPress={() => {
              if (!confirm) return setConfirm(true);
              useRx.getState().remove(rx.id);
              close();
            }}
          />
        ) : null}
        <SaveBar onSave={save} disabled={!ok || !dirty} />
      </Screen>
      {dialog}
    </>
  );
}
