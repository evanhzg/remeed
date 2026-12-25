import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Chip } from '@/components/diabetes';
import { Body, Eyebrow, Field, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { BLOCKS, type Block, type BolusSettings, isComplete } from '@/lib/bolus';
import { formatGlucose, fromUnit, GLUCOSE_PARTS, type GlucosePart, hiddenParts, isPlausible, parseNumber, type Settings, type Unit } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { basalWords, num, t, tparts } from '@/lib/i18n';
import { usePump } from '@/lib/usePump';

const close = () => (router.canGoBack() ? router.back() : router.replace('/follow' as Href));
const KEYS = ['veryLow', 'low', 'high', 'veryHigh'] as const;
type Key = (typeof KEYS)[number];
const LABELS: Record<Key, string> = { veryLow: t.veryLowTarget, low: t.lowTarget, high: t.highTarget, veryHigh: t.veryHighTarget };

function bolusTexts(b: BolusSettings, unit: Unit) {
  const text = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '' : num(v));
  const glucose = (v: number | undefined) => (v === undefined ? '' : num(formatGlucose(v, unit)));
  return {
    enabled: b.enabled,
    acknowledged: b.acknowledged,
    icr: text(b.icr),
    blockIcr: Object.fromEntries(BLOCKS.map((k) => [k, text(b.blockIcr[k])])) as Record<Block, string>,
    blockStarts: Object.fromEntries(BLOCKS.map((k) => [k, text(b.blockStarts[k])])) as Record<Block, string>,
    isf: glucose(b.isf),
    target: glucose(b.target),
    actionHours: text(b.actionHours),
    step: b.step,
    maxBolus: text(b.maxBolus),
  };
}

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
  const onPump = usePump();
  const [therapy, setTherapy] = useState(settings.therapy ?? (onPump ? 'pump' : 'pens'));
  const words = basalWords(therapy === 'pump');
  // Untouched, it follows the therapy chosen here; a tap makes it the person's own choice.
  const [chosen, setChosen] = useState<GlucosePart[] | undefined>(settings.hidden);
  const hidden = hiddenParts({ hidden: chosen }, therapy === 'pump');
  const toggle = (part: GlucosePart) => setChosen(hidden.includes(part) ? hidden.filter((x) => x !== part) : [...hidden, part]);
  const partLabel = (p: GlucosePart) => (p === 'basal' || p === 'basalLog' ? tparts[p](words.basal) : tparts[p]);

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
    const isf = glucoseValue('isf');
    const target = glucoseValue('target');
    const converted = bolusTexts({ ...bolus, isf, target }, next);
    set({ isf: converted.isf, target: converted.target });
    setUnit(next);
  };

  const bolus = useDiabetes((s) => s.bolus);
  const [draft, setDraft] = useState(() => bolusTexts(bolus, settings.unit));
  // What the screen opened with, to grey Save until something changes.
  const [start] = useState(() => ({ unit, targets, rapidName, basalName, therapy, draft, chosen }));
  const dirty = useDirty(start, { unit, targets, rapidName, basalName, therapy, draft, chosen });
  const { leave, dialog } = useLeaveGuard(dirty);
  const set = (patch: Partial<typeof draft>) => setDraft({ ...draft, ...patch });
  // Like the targets: an untouched glucose-unit value keeps its exact stored number.
  const glucoseValue = (k: 'isf' | 'target') => {
    if (draft[k] === bolusTexts(bolus, unit)[k]) return bolus[k];
    const n = parseNumber(draft[k]);
    return n === undefined ? undefined : fromUnit(n, unit);
  };
  const nextBolus: BolusSettings = {
    enabled: draft.enabled,
    acknowledged: draft.acknowledged,
    icr: parseNumber(draft.icr),
    blockIcr: Object.fromEntries(
      // Text that is not a number becomes 0, which fails validation instead of being dropped.
      BLOCKS.filter((b) => draft.blockIcr[b].trim()).map((b) => [b, parseNumber(draft.blockIcr[b]) ?? 0]),
    ),
    blockStarts: Object.fromEntries(BLOCKS.map((b) => [b, parseNumber(draft.blockStarts[b]) ?? -1])) as Record<Block, number>,
    isf: glucoseValue('isf'),
    target: glucoseValue('target'),
    actionHours: parseNumber(draft.actionHours) ?? 0,
    step: draft.step,
    maxBolus: parseNumber(draft.maxBolus) ?? 0,
    updatedAt: new Date().toISOString(),
  };
  const bolusOk = !draft.enabled || (draft.acknowledged && isComplete(nextBolus));
  const canSave = valid && bolusOk;

  const save = () => {
    if (!canSave) return;
    // Switching it off keeps the saved parameters.
    useDiabetes.getState().setBolus(draft.enabled ? nextBolus : { enabled: false });
    const patch: Partial<Settings> = { ...values, unit, rapidName: rapidName.trim(), basalName: basalName.trim(), ...(chosen ? { hidden: chosen } : {}), ...(therapy === start.therapy ? {} : { therapy }) };
    setSettings(patch);
    close();
  };

  return (
    <Screen>
      <PageHeader back title={t.diabetesSettings} guarded onClose={() => leave(close)} />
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
      <Muted style={{ fontSize: 13 }}>{t.disclaimer}</Muted>
      <Eyebrow>{words.therapy}</Eyebrow>
      <Row style={{ gap: space.sm }}>
        {(['pens', 'pump'] as const).map((k) => (
          <Chip key={k} label={words[k]} on={k === therapy} onPress={() => setTherapy(k)} />
        ))}
      </Row>
      <Eyebrow>{tparts.title}</Eyebrow>
      <Muted style={{ fontSize: 13 }}>{tparts.hint}</Muted>
      <Row testID="glucose-parts" style={{ gap: space.sm, flexWrap: 'wrap' }}>
        {GLUCOSE_PARTS.map((p) => (
          <Chip key={p} label={partLabel(p)} on={!hidden.includes(p)} onPress={() => toggle(p)} />
        ))}
      </Row>
      <Eyebrow>{t.insulinNames}</Eyebrow>
      <Row style={{ flexWrap: 'wrap' }}>
        <Field label={t.rapidName} value={rapidName} onChangeText={setRapidName} />
        <Field label={words.name} value={basalName} onChangeText={setBasalName} />
      </Row>

      <Eyebrow>{t.bolus.title}</Eyebrow>
      <Muted>{t.bolus.intro}</Muted>
      <Row style={{ gap: space.sm }}>
        <Chip label={t.bolus.off} on={!draft.enabled} onPress={() => set({ enabled: false })} />
        <Chip label={t.bolus.on} on={draft.enabled} onPress={() => set({ enabled: true })} />
      </Row>
      {draft.enabled && (
        <>
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label={t.bolus.icr} value={draft.icr} inputMode="decimal" onChangeText={(icr) => set({ icr })} />
            <Field label={t.bolus.isf(unit)} value={draft.isf} inputMode="decimal" onChangeText={(isf) => set({ isf })} />
            <Field label={t.bolus.target(unit)} value={draft.target} inputMode="decimal" onChangeText={(target) => set({ target })} />
            <Field label={t.bolus.duration} value={draft.actionHours} inputMode="decimal" onChangeText={(actionHours) => set({ actionHours })} />
            <Field label={t.bolus.max} value={draft.maxBolus} inputMode="decimal" onChangeText={(maxBolus) => set({ maxBolus })} />
          </Row>
          <Eyebrow>{t.bolus.step}</Eyebrow>
          <Row style={{ gap: space.sm }}>
            {([0.5, 1] as const).map((s) => (
              <Chip key={s} label={`${num(s)} U`} on={draft.step === s} onPress={() => set({ step: s })} />
            ))}
          </Row>
          <Eyebrow>{t.bolus.perBlock}</Eyebrow>
          {BLOCKS.map((b) => (
            <Row key={b} style={{ alignItems: 'flex-end' }}>
              <Field
                label={t.bolus.blockIcr(t.bolus.blocks[b])}
                value={draft.blockIcr[b]}
                inputMode="decimal"
                onChangeText={(v) => set({ blockIcr: { ...draft.blockIcr, [b]: v } })}
              />
              <Field
                label={t.bolus.blockStart(t.bolus.blocks[b])}
                value={draft.blockStarts[b]}
                inputMode="numeric"
                onChangeText={(v) => set({ blockStarts: { ...draft.blockStarts, [b]: v } })}
              />
            </Row>
          ))}
          <Body>{t.bolus.ack}</Body>
          <Row style={{ gap: space.sm }}>
            <Chip label={`${draft.acknowledged ? '✓ ' : ''}${t.bolus.accept}`} on={draft.acknowledged} onPress={() => set({ acknowledged: !draft.acknowledged })} />
          </Row>
          {!bolusOk && <Muted style={{ color: c.danger }}>{t.bolus.incomplete}</Muted>}
        </>
      )}
      <SaveBar onSave={save} disabled={!canSave || !dirty} />
      {dialog}
    </Screen>
  );
}
