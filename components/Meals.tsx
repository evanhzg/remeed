import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, Field, H2, Muted, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { isPlausible, parseNumber } from '@/lib/diabetes';
import { num, tm } from '@/lib/i18n';
import { byUse, type Option, options, type Pick, search } from '@/lib/meals';
import { type FoodInput, useMeals } from '@/lib/mealsStore';

export function useOptions() {
  const foods = useMeals((s) => s.foods);
  const meals = useMeals((s) => s.meals);
  return byUse(options(foods, meals));
}

export const optionDetail = (o: { carbs: number; portionLabel?: string }) =>
  `${num(o.carbs)} g${o.portionLabel ? ` / ${o.portionLabel}` : ''}`;

export function FoodForm({
  initial,
  name: startName = '',
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: FoodInput;
  name?: string;
  submitLabel: string;
  onSubmit: (f: FoodInput) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? startName);
  const [carbs, setCarbs] = useState(initial ? num(initial.carbs) : '');
  const [portion, setPortion] = useState(initial?.portionLabel ?? '');
  const [start] = useState({ name, carbs, portion });
  const dirty = useDirty(start, { name, carbs, portion });
  const { leave, dialog } = useLeaveGuard(dirty);
  const value = parseNumber(carbs);
  const ok = !!name.trim() && value !== undefined && isPlausible('carbs', value);
  const submit = () => {
    if (ok) onSubmit({ name: name.trim(), carbs: value, portionLabel: portion.trim() || undefined });
  };
  return (
    <View style={{ gap: space.md }}>
      <Row>
        <Field label={tm.name} value={name} onChangeText={setName} onSubmitEditing={submit} />
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Field label={tm.carbsPerPortion} value={carbs} onChangeText={setCarbs} inputMode="decimal" onSubmitEditing={submit} />
        <Field label={tm.portion} placeholder={tm.portionHint} value={portion} onChangeText={setPortion} onSubmitEditing={submit} />
      </Row>
      {/* Editing a saved food: grey until something changes. A new one: on once valid. */}
      <SaveBar inline icon="checkmark" label={submitLabel} onSave={submit} disabled={!ok || (!!initial && !dirty)} onCancel={onCancel && (() => leave(onCancel))} cancelLabel={tm.cancel} />
      {dialog}
    </View>
  );
}

/** The "Repas" row under the carbs field: favourites, what was added, and the full list. */
export function MealsRow({ picks, onAdd }: { picks: Pick[]; onAdd: (o: Option, portions: number) => void }) {
  const c = usePalette();
  const all = useOptions();
  const [open, setOpen] = useState(false);
  const picked = picks.flatMap((p) => {
    const o = all.find((x) => x.id === p.id);
    return o ? [{ o, portions: p.portions }] : [];
  });

  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{tm.row}</Eyebrow>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <Chip label={all.length ? '＋' : `＋ ${tm.addFood}`} onPress={() => setOpen(true)} />
        {all.slice(0, 6).map((o) => (
          <Chip key={o.id} label={`${o.name} · ${num(o.carbs)} g`} on={picks.some((p) => p.id === o.id)} onPress={() => onAdd(o, 1)} />
        ))}
      </ScrollView>
      {picked.map(({ o, portions }) => (
        <Row key={o.id} style={{ gap: space.sm, backgroundColor: c.bgMuted, borderRadius: radius.md, paddingLeft: space.md }}>
          <Body numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>
            {o.name} ×{num(portions)}
          </Body>
          <Button variant="ghost" label="−½" accessibilityLabel={tm.lessHalf(o.name)} onPress={() => onAdd(o, -0.5)} />
          <Button variant="ghost" icon="close" accessibilityLabel={tm.removeName(o.name)} onPress={() => onAdd(o, -portions)} />
        </Row>
      ))}
      <Picker visible={open} all={all} picks={picks} onAdd={onAdd} onClose={() => setOpen(false)} />
    </View>
  );
}

/** Full screen, so the fields stay above the phone keyboard. */
function Picker({
  visible,
  all,
  picks,
  onAdd,
  onClose,
}: {
  visible: boolean;
  all: Option[];
  picks: Pick[];
  onAdd: (o: Option, portions: number) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const close = () => {
    setQuery('');
    setCreating(false);
    onClose();
  };
  const create = (f: FoodInput) => {
    const id = useMeals.getState().addFood(f);
    onAdd({ ...f, id, uses: 0, foodIds: [id] }, 1);
    close();
  };
  const found = search(all, query);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <Screen>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{tm.row}</H2>
          <Button icon="checkmark" label={tm.done} onPress={close} />
        </Row>
        <Row>
          <Field label={tm.search} value={query} onChangeText={setQuery} />
        </Row>
        {creating || !all.length ? (
          <Card style={{ gap: space.md }}>
            <Eyebrow>{tm.newFood}</Eyebrow>
            <FoodForm name={query} submitLabel={tm.createAndAdd} onSubmit={create} />
          </Card>
        ) : (
          <Button variant="soft" icon="add" label={tm.newFood} onPress={() => setCreating(true)} />
        )}
        <View>
          {found.map((o) => {
            const n = picks.find((p) => p.id === o.id)?.portions;
            return (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                onPress={() => onAdd(o, 1)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  minHeight: 56,
                  borderTopWidth: 1,
                  borderTopColor: c.line,
                  backgroundColor: pressed ? c.bgMuted : 'transparent',
                })}>
                <View style={{ flex: 1 }}>
                  <Body numberOfLines={1}>{o.name}</Body>
                  <Muted>{optionDetail(o)}</Muted>
                </View>
                {n ? <Body color={c.accent}>×{num(n)}</Body> : null}
                <Ionicons name="add-circle-outline" size={26} color={c.accent} />
              </Pressable>
            );
          })}
          {!!all.length && !found.length && <Muted>{tm.noResult}</Muted>}
        </View>
      </Screen>
    </Modal>
  );
}
