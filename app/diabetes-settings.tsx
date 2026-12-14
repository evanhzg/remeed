import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Chip } from '@/components/diabetes';
import { Button, Eyebrow, Field, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { formatGlucose, fromUnit, isPlausible, parseNumber, type Settings, type Unit } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';

const close = () => (router.canGoBack() ? router.back() : router.replace('/follow' as Href));
const KEYS = ['veryLow', 'low', 'high', 'veryHigh'] as const;
type Key = (typeof KEYS)[number];
const LABELS: Record<Key, string> = { veryLow: t.veryLowTarget, low: t.lowTarget, high: t.highTarget, veryHigh: t.veryHighTarget };

export default function DiabetesSettings() {
  return useDiabetesReady() ? <Form /> : null;
}

function Form() {
  const c = usePalette();
  const settings = useDiabetes((s) => s.settings);
  const setSettings = useDiabetes((s) => s.setSettings);
  const texts = (unit: Unit, values: Record<Key, number>) =>
    Object.fromEntries(KEYS.map((k) => [k, num(formatGlucose(values[k], unit))])) as Record<Key, string>;

  const [unit, setUnit] = useState<Unit>(settings.unit);
  const [targets, setTargets] = useState(() => texts(settings.unit, settings));
  const [rapidName, setRapidName] = useState(settings.rapidName);
  const [basalName, setBasalName] = useState(settings.basalName);

  const initial = texts(unit, settings);
  const values = Object.fromEntries(
    KEYS.map((k) => {
      const n = parseNumber(targets[k]);
      // An untouched target keeps its exact value across unit switches.
      return [k, targets[k] === initial[k] ? settings[k] : n === undefined ? NaN : fromUnit(n, unit)];
    }),
  ) as Record<Key, number>;
  const valid = KEYS.every((k, i) => isPlausible('glucose', values[k]) && (i === 0 || values[KEYS[i - 1]] < values[k]));

  const switchUnit = (next: Unit) => {
    if (next === unit) return;
    const current = valid ? values : settings;
    setTargets(texts(next, current));
    setUnit(next);
  };

  const save = () => {
    if (!valid) return;
    const patch: Partial<Settings> = { ...values, unit, rapidName: rapidName.trim(), basalName: basalName.trim() };
    setSettings(patch);
    close();
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
        <Title style={{ flex: 1, fontSize: 28, lineHeight: 34 }}>{t.diabetesSettings}</Title>
        <Button variant="ghost" icon="close" accessibilityLabel={t.close} onPress={close} />
      </Row>
      <Eyebrow>{t.glucoseUnit}</Eyebrow>
      <Row style={{ gap: space.sm }}>
        {(['mg/dL', 'mmol/L'] as const).map((u) => (
          <Chip key={u} label={u} on={u === unit} onPress={() => switchUnit(u)} />
        ))}
      </Row>
      <Eyebrow>{`${t.targets} (${unit})`}</Eyebrow>
      <Row style={{ flexWrap: 'wrap' }}>
        {KEYS.map((k) => (
          <Field key={k} label={LABELS[k]} value={targets[k]} inputMode="decimal" onChangeText={(v) => setTargets({ ...targets, [k]: v })} />
        ))}
      </Row>
      {!valid && <Muted style={{ color: c.danger }}>{t.targetsOrder}</Muted>}
      <Muted style={{ fontSize: 12 }}>{t.disclaimer}</Muted>
      <Eyebrow>{t.insulinNames}</Eyebrow>
      <Row style={{ flexWrap: 'wrap' }}>
        <Field label={t.rapidName} value={rapidName} onChangeText={setRapidName} />
        <Field label={t.basalName} value={basalName} onChangeText={setBasalName} />
      </Row>
      <Button icon="checkmark" label={t.save} onPress={save} disabled={!valid} style={{ opacity: valid ? 1 : 0.4 }} />
    </Screen>
  );
}
