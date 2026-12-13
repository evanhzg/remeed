import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { statusLabel } from '@/components/ItemCard';
import { Button, Card, Eyebrow, Field, Mono, Pill, Ring, Row, Screen, Stepper, Title, usePalette, type IconName } from '@/components/ui';
import { space } from '@/constants/theme';
import { isFr, t, tName } from '@/lib/i18n';
import { fill, type Item, status } from '@/lib/predict';
import { useStore } from '@/lib/store';

const num = (s: string) => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export default function ItemScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useStore((s) => s.items.find((i) => i.id === id));
  const allMoves = useStore((s) => s.moves);
  const moves = useMemo(() => allMoves.filter((m) => m.itemId === id).slice(0, 12), [allMoves, id]);
  const { update, remove, bump, markChanged } = useStore.getState();

  const [form, setForm] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!item) return;
    setForm({
      name: tName(item.name),
      unit: item.unit,
      usagePerDay: item.usagePerDay?.toString() ?? '',
      changeEveryDays: item.changeEveryDays?.toString() ?? '',
      minQty: item.minQty.toString(),
      leadDays: item.leadDays.toString(),
    });
  }, [item?.id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/stock'));
  if (!item) {
    return (
      <Screen>
        <Button variant="ghost" icon="arrow-back" onPress={close} />
      </Screen>
    );
  }

  const s = status(item);
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = () => {
    const patch: Partial<Item> = {
      name: form.name?.trim() || item.name,
      unit: form.unit?.trim() || item.unit,
      usagePerDay: num(form.usagePerDay ?? ''),
      changeEveryDays: num(form.changeEveryDays ?? ''),
      minQty: Math.max(0, parseInt(form.minQty ?? '', 10) || 0),
      leadDays: Math.max(0, parseInt(form.leadDays ?? '', 10) || 0),
    };
    if (patch.changeEveryDays && !item.lastChangedAt) patch.lastChangedAt = Date.now();
    update(item.id, patch);
    close();
  };
  const fmt = (ts: number) =>
    new Date(ts).toLocaleString(isFr ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button variant="ghost" icon="arrow-back" accessibilityLabel="back" onPress={close} />
        <Button variant="danger" compact icon="trash-outline" label={t.delete} onPress={() => { remove(item.id); close(); }} />
      </Row>

      <Row style={{ flexWrap: 'wrap', gap: space.lg }}>
        <Ring value={fill(item)} level={s.level} icon={item.icon as IconName} sizePx={72} />
        <View style={{ flex: 1, minWidth: 200, gap: space.sm }}>
          <Title numberOfLines={2}>{tName(item.name)}</Title>
          <Pill text={statusLabel(item)} level={s.level} />
        </View>
      </Row>

      <Row style={{ flexWrap: 'wrap' }}>
        <Stepper value={item.qty} unit={item.unit} onMinus={() => bump(item.id, -1)} onPlus={() => bump(item.id, 1)} />
        <Button compact variant="soft" label="+10" onPress={() => bump(item.id, 10)} />
        {item.changeEveryDays ? <Button compact variant="soft" icon="refresh" label={t.changed} onPress={() => markChanged(item.id)} /> : null}
      </Row>

      <Card style={{ gap: space.lg }}>
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label={t.name} value={form.name} onChangeText={set('name')} />
          <Field label={t.unit} value={form.unit} onChangeText={set('unit')} />
        </Row>
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label={t.perDay} value={form.usagePerDay} onChangeText={set('usagePerDay')} keyboardType="decimal-pad" placeholder="—" />
          <Field label={t.changeEvery} value={form.changeEveryDays} onChangeText={set('changeEveryDays')} keyboardType="number-pad" placeholder="—" />
        </Row>
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label={t.minQty} value={form.minQty} onChangeText={set('minQty')} keyboardType="number-pad" />
          <Field label={t.lead} value={form.leadDays} onChangeText={set('leadDays')} keyboardType="number-pad" />
        </Row>
        <Button icon="checkmark" label={t.save} onPress={save} />
      </Card>

      {moves.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{t.history}</Eyebrow>
          <Card style={{ gap: space.sm }}>
            {moves.map((m) => (
              <Row key={m.id} style={{ justifyContent: 'space-between' }}>
                <Mono style={{ color: c.muted, fontSize: 13 }}>{fmt(m.at)}</Mono>
                <Mono style={{ color: m.delta < 0 ? c.ink : c.success }}>
                  {m.reason === 'change' ? '↻ ' : ''}
                  {m.delta > 0 ? `+${m.delta}` : m.delta}
                </Mono>
              </Row>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}
