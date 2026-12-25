import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LocalOnly } from '@/components/LocalOnly';
import { FoodForm, optionDetail } from '@/components/Meals';
import { Body, Button, Card, Empty, Eyebrow, Field, Muted, Row, SaveBar, Screen, Stepper, useDirty, useLeaveGuard, usePalette, PageHeader, goBack } from '@/components/ui';
import { space } from '@/constants/theme';
import { num, t, tm } from '@/lib/i18n';
import { byUse, type Food, type Meal, totalCarbs } from '@/lib/meals';
import { useMeals } from '@/lib/mealsStore';
import { useConfirm } from '@/lib/useConfirm';

/** Id of the item being edited, or a new food / meal. */
type Editing = string | 'new-food' | 'new-meal' | null;

export default function Meals() {
  const foods = useMeals((s) => s.foods);
  const meals = useMeals((s) => s.meals);
  const { addFood, updateFood, removeFood, addMeal, updateMeal, removeMeal } = useMeals.getState();
  const [editing, setEditing] = useState<Editing>(null);
  const done = () => setEditing(null);

  return (
    <Screen>
      <PageHeader back title={tm.title} onClose={() => goBack('/')} />
      <LocalOnly link />
      <Muted>{tm.checkValues}</Muted>

      {!foods.length && editing !== 'new-food' && <Empty icon="restaurant-outline" title={tm.emptyTitle} hint={tm.emptyHint} />}

      {!!foods.length && (
        <View>
          <Eyebrow>{tm.foods}</Eyebrow>
          {byUse(foods).map((f) =>
            editing === f.id ? (
              <Card key={f.id} style={{ gap: space.md }}>
                <FoodForm
                  initial={f}
                  submitLabel={t.save}
                  onCancel={done}
                  onSubmit={(v) => {
                    updateFood(f.id, v);
                    done();
                  }}
                />
                <Actions onDelete={() => removeFood(f.id)} />
              </Card>
            ) : (
              <Line key={f.id} name={f.name} detail={optionDetail(f)} onPress={() => setEditing(f.id)} />
            ),
          )}
        </View>
      )}
      {editing === 'new-food' ? (
        <Card style={{ gap: space.md }}>
          <Eyebrow>{tm.newFood}</Eyebrow>
          <FoodForm
            submitLabel={t.save}
            onCancel={done}
            onSubmit={(v) => {
              addFood(v);
              done();
            }}
          />
        </Card>
      ) : (
        <Button icon="add" label={tm.newFood} onPress={() => setEditing('new-food')} />
      )}

      {!!foods.length && (
        <>
          {!!meals.length && (
            <View>
              <Eyebrow>{tm.meals}</Eyebrow>
              {byUse(meals).map((m) =>
                editing === m.id ? (
                  <MealForm
                    key={m.id}
                    meal={m}
                    foods={foods}
                    onSubmit={(v) => {
                      updateMeal(m.id, v);
                      done();
                    }}
                    onCancel={done}
                    onDelete={() => removeMeal(m.id)}
                  />
                ) : (
                  <Line key={m.id} name={m.name} detail={`${num(totalCarbs(m.items, foods))} g`} onPress={() => setEditing(m.id)} />
                ),
              )}
            </View>
          )}
          {editing === 'new-meal' ? (
            <MealForm
              foods={foods}
              onSubmit={(v) => {
                addMeal(v);
                done();
              }}
              onCancel={done}
            />
          ) : (
            <Button variant="soft" icon="restaurant-outline" label={tm.buildMeal} onPress={() => setEditing('new-meal')} />
          )}
        </>
      )}
    </Screen>
  );
}

function Line({ name, detail, onPress }: { name: string; detail: string; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: 56,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
        backgroundColor: pressed ? c.bgMuted : 'transparent',
      })}>
      <Body style={{ flex: 1 }}>{name}</Body>
      <Muted>{detail}</Muted>
    </Pressable>
  );
}

function Actions({ onDelete }: { onDelete?: () => void }) {
  const [confirm, press] = useConfirm(tm.confirm);
  if (!onDelete) return null;
  return (
    <Button
      variant="danger"
      icon="trash-outline"
      label={confirm ? tm.confirm : t.delete}
      onPress={() => press(onDelete)}
    />
  );
}

function MealForm({
  meal,
  foods,
  onSubmit,
  onCancel,
  onDelete,
}: {
  meal?: Meal;
  foods: Food[];
  onSubmit: (m: { name: string; items: Meal['items'] }) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(meal?.name ?? '');
  const [portions, setPortions] = useState<Record<string, number>>(() =>
    Object.fromEntries(meal?.items.map((i) => [i.foodId, i.portions]) ?? []),
  );
  const items = foods.flatMap((f) => (portions[f.id] ? [{ foodId: f.id, portions: portions[f.id] }] : []));
  const ok = !!name.trim() && items.length > 0;
  const [start] = useState(() => ({ name, items: items.map((i) => [i.foodId, i.portions]) }));
  const dirty = useDirty(start, { name, items: items.map((i) => [i.foodId, i.portions]) });
  const { leave, dialog } = useLeaveGuard(dirty);
  const step = (id: string, by: number) => setPortions((p) => ({ ...p, [id]: Math.max(0, (p[id] ?? 0) + by) }));

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{tm.buildMeal}</Eyebrow>
      <Row>
        <Field label={tm.name} value={name} onChangeText={setName} />
      </Row>
      {byUse(foods).map((f) => (
        <Row key={f.id}>
          <View style={{ flex: 1 }}>
            <Body>{f.name}</Body>
            <Muted>{optionDetail(f)}</Muted>
          </View>
          <Stepper name={f.name} said={{ less: tm.halfLess(f.name, num(portions[f.id] ?? 0)), more: tm.halfMore(f.name, num(portions[f.id] ?? 0)), now: tm.portionsNow(f.name, num(portions[f.id] ?? 0)) }} value={num(portions[f.id] ?? 0)} onMinus={() => step(f.id, -0.5)} onPlus={() => step(f.id, 0.5)} />
        </Row>
      ))}
      <Body>{tm.total(num(totalCarbs(items, foods)))}</Body>
      <SaveBar inline icon="checkmark" onSave={() => ok && onSubmit({ name: name.trim(), items })} disabled={!ok || (!!meal && !dirty)} onCancel={() => leave(onCancel)} cancelLabel={tm.cancel} />
      <Actions onDelete={onDelete} />
      {dialog}
    </Card>
  );
}
