import { type Href, router, useLocalSearchParams } from 'expo-router';
import { createElement, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BolusSuggestion } from '@/components/BolusSuggestion';
import { Chip, clock } from '@/components/diabetes';
import { MealsRow } from '@/components/Meals';
import { Body, Button, Card, Eyebrow, Field, H2, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { useKeyboardInset } from '@/components/useKeyboardInset';
import { font, radius, size, space } from '@/constants/theme';
import {
  classify,
  dayKey,
  defaultTag,
  type Entry,
  formatGlucose,
  fromUnit,
  type InsulinType,
  isPlausible,
  type Kind,
  parseNumber,
  pumpMatch,
  type Tag,
  TAGS,
} from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t, tpump } from '@/lib/i18n';
import { addPortions, type Option, type Pick, round1 } from '@/lib/meals';
import { useMeals } from '@/lib/mealsStore';

const close = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));
const OFFSETS = [
  { min: 0, label: t.nowChip },
  { min: 15, label: '−15 min' },
  { min: 30, label: '−30 min' },
  { min: 60, label: '−1 h' },
];

export default function Log() {
  const { id, insulin } = useLocalSearchParams<{ id?: string; insulin?: string }>();
  const preset = insulin === 'basal' || insulin === 'rapid' ? insulin : undefined;
  const ready = useDiabetesReady();
  const entry = useDiabetes((s) => s.entries.find((e) => e.id === id));
  if (!ready) return null;
  return <LogForm key={entry?.id ?? `new-${preset ?? ''}`} entry={entry} preset={preset} />;
}

function LogForm({ entry, preset }: { entry?: Entry; preset?: InsulinType }) {
  const c = usePalette();
  const settings = useDiabetes((s) => s.settings);
  const bolusOn = useDiabetes((s) => s.bolus.enabled);
  const entries = useDiabetes((s) => s.entries);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const { add, update, remove } = useDiabetes.getState();
  const initial = (kind: Kind) => {
    if (entry?.kind !== kind) return '';
    return num(kind === 'glucose' ? formatGlucose(entry.value, settings.unit) : entry.value);
  };

  const [glucose, setGlucose] = useState(() => initial('glucose'));
  const [carbs, setCarbs] = useState(() => initial('carbs'));
  const [units, setUnits] = useState(() => initial('insulin'));
  const [insulin, setInsulin] = useState<InsulinType>(() => entry?.insulin ?? preset ?? useDiabetes.getState().lastInsulin);
  const [tag, setTag] = useState<Tag | undefined>(entry?.tag);
  const [note, setNote] = useState(entry?.note ?? '');
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState<Date | null>(() => (entry ? new Date(entry.at) : null));
  const [confirm, setConfirm] = useState(false);
  const [hypo, setHypo] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);

  // Emptying the field by hand also forgets what was picked.
  const typeCarbs = (text: string) => {
    setCarbs(text);
    if (!text.trim()) setPicks([]);
  };
  const addMealPortions = (o: Option, portions: number) => {
    const next = addPortions(picks, o.id, portions);
    const total = round1((parseNumber(carbs) ?? 0) + o.carbs * portions);
    setPicks(next);
    setCarbs(total > 0 ? num(total) : '');
  };

  const when = () => custom ?? new Date(Date.now() - offset * 60_000);
  const activeTag = tag ?? (entry ? undefined : defaultTag(when()));

  const fields: { kind: Kind; text: string }[] = [
    { kind: 'glucose', text: glucose },
    { kind: 'carbs', text: carbs },
    { kind: 'insulin', text: units },
  ];
  const filled = fields.filter((f) => f.text.trim() && (!entry || f.kind === entry.kind));
  const parsed = filled.map((f) => {
    const n = parseNumber(f.text);
    // Keep the exact stored value when an edit leaves the number untouched.
    const value =
      n === undefined ? NaN : entry && f.text === initial(f.kind) ? entry.value : f.kind === 'glucose' ? fromUnit(n, settings.unit) : n;
    return { kind: f.kind, value };
  });
  const invalid = parsed.some((p) => !isPlausible(p.kind, p.value));
  const future = !!custom && custom.getTime() > Date.now() + 5 * 60_000;
  const canSave = parsed.length > 0 && !invalid && !future;

  const save = () => {
    if (!canSave) return;
    const at = when().toISOString();
    const base = { at, tag: activeTag, note: note.trim() || undefined };
    if (picks.length && parsed.some((p) => p.kind === 'carbs')) {
      const { meals, markUsed } = useMeals.getState();
      const ids = picks.flatMap((p) => [p.id, ...(meals.find((m) => m.id === p.id)?.items.map((i) => i.foodId) ?? [])]);
      markUsed([...new Set(ids)], new Date().toISOString());
    }
    if (entry) {
      update(entry.id, { ...base, value: parsed[0].value, insulin: entry.kind === 'insulin' ? insulin : undefined });
      return close();
    }
    add(parsed.map((p) => ({ ...base, ...p, insulin: p.kind === 'insulin' ? insulin : undefined })));
    const g = parsed.find((p) => p.kind === 'glucose');
    const range = g && classify(g.value, settings);
    if (range === 'low' || range === 'veryLow') return setHypo(true);
    close();
  };

  if (hypo) {
    return (
      <Screen>
        <Card style={{ borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.md }}>
          <H2 color={c.danger}>{t.hypoTitle}</H2>
          <Body style={{ fontSize: 20, lineHeight: 28 }}>{t.hypoText}</Body>
          <Muted>{t.disclaimer}</Muted>
          <Button icon="checkmark" label="OK" onPress={close} />
        </Card>
      </Screen>
    );
  }

  // The suggestion is for a dose taken now: not for edits or readings logged well after the fact.
  const recent = custom ? Date.now() - custom.getTime() <= 30 * 60_000 : offset <= 30;
  const typed = (text: string) => (text.trim() ? (parseNumber(text) ?? NaN) : undefined);
  const carbsValue = typed(carbs);
  const glucoseTyped = typed(glucose);
  const glucoseValue = glucoseTyped === undefined ? undefined : fromUnit(glucoseTyped, settings.unit);
  const suggest = bolusOn && !entry && recent && (carbsValue !== undefined || glucoseValue !== undefined);

  // What the pump already logged around that time, so it isn't typed twice.
  const imported = entry
    ? []
    : [
        carbs.trim() ? pumpMatch(entries, 'carbs', when().getTime()) : undefined,
        units.trim() ? pumpMatch(entries, 'insulin', when().getTime(), insulin) : undefined,
      ].filter((e): e is Entry => !!e);

  const show = (kind: Kind) => !entry || entry.kind === kind;
  const big = { fontSize: 32, minHeight: 68, fontFamily: font.monoMedium };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen>
        <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
          <Button variant="ghost" icon="close" accessibilityLabel={t.close} onPress={close} />
          <Title style={{ flex: 1, fontSize: 28, lineHeight: 34 }}>{entry ? t.editLog : t.newLog}</Title>
        </Row>

        {show('glucose') && (
          <Row>
            <Field label={`${t.glucose} (${settings.unit})`} value={glucose} onChangeText={setGlucose} inputMode="decimal" autoFocus={!entry && preset !== 'basal'} onSubmitEditing={save} style={big} />
          </Row>
        )}
        <Row style={{ alignItems: 'flex-end' }}>
          {show('carbs') && <Field label={`${t.carbs} (g)`} value={carbs} onChangeText={typeCarbs} inputMode="decimal" onSubmitEditing={save} style={big} />}
          {show('insulin') && <Field label={`${t.insulin} (U)`} value={units} onChangeText={setUnits} inputMode="decimal" autoFocus={!entry && preset === 'basal'} onSubmitEditing={save} style={big} />}
        </Row>
        {show('carbs') && <MealsRow picks={picks} onAdd={addMealPortions} />}
        {suggest && (
          <BolusSuggestion
            carbs={carbsValue}
            glucose={glucoseValue}
            onUse={(value) => {
              setUnits(num(value));
              setInsulin('rapid');
            }}
          />
        )}
        {show('insulin') && (
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {(['rapid', 'basal'] as const).map((k) => {
              const name = k === 'rapid' ? settings.rapidName : settings.basalName;
              return <Chip key={k} label={name ? `${t[k]} · ${name}` : t[k]} on={insulin === k} onPress={() => setInsulin(k)} />;
            })}
          </Row>
        )}
        {imported.map((e) => (
          <Muted key={e.id} style={{ color: c.warn }}>
            {tpump.already(`${num(e.value)} ${e.kind === 'carbs' ? 'g' : 'U'}`, clock(e.at))}
          </Muted>
        ))}
        {invalid && <Muted style={{ color: c.danger }}>{t.outOfBounds}</Muted>}

        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {TAGS.map((x) => (
            <Chip key={x} label={t.tags[x]} on={activeTag === x} onPress={() => setTag(x)} />
          ))}
        </Row>

        <View style={{ gap: space.sm }}>
          <Eyebrow>{t.when}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {!entry &&
              OFFSETS.map((o) => (
                <Chip
                  key={o.min}
                  label={o.label}
                  on={!custom && offset === o.min}
                  onPress={() => {
                    setOffset(o.min);
                    setCustom(null);
                  }}
                />
              ))}
            {!entry && <Chip label={t.custom_time} on={!!custom} onPress={() => setCustom(when())} />}
          </Row>
          {custom && <TimePicker value={custom} onChange={setCustom} />}
          {future && <Muted style={{ color: c.danger }}>{t.futureTime}</Muted>}
        </View>

        <Row>
          <Field label={t.note} value={note} onChangeText={setNote} onSubmitEditing={save} enterKeyHint="done" />
        </Row>
        {entry && (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirm ? t.confirmDelete : t.delete}
            onPress={() => {
              if (!confirm) return setConfirm(true);
              remove(entry.id);
              close();
            }}
          />
        )}
      </Screen>
      {/* Pinned outside the scroll view so it stays above the keyboard. */}
      <View
        style={{
          paddingHorizontal: space.lg,
          paddingTop: space.sm,
          paddingBottom: keyboard ? space.sm : Math.max(insets.bottom, space.md),
          marginBottom: keyboard,
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}>
        <View style={{ width: '100%', maxWidth: size.maxContent, alignSelf: 'center' }}>
          <Button icon="checkmark" label={t.save} onPress={save} disabled={!canSave} style={{ opacity: canSave ? 1 : 0.4 }} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Browser date-time input on web; on native, day chips and an HH:MM field. */
function TimePicker({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const c = usePalette();
  const [text, setText] = useState(() => clock(value.toISOString()));

  if (Platform.OS === 'web') {
    const local = `${dayKey(value)}T${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
    return createElement('input', {
      type: 'datetime-local',
      'aria-label': t.when,
      value: local,
      onChange: (e: { target: { value: string } }) => {
        const d = new Date(e.target.value);
        if (!Number.isNaN(d.getTime())) onChange(d);
      },
      style: {
        minHeight: size.tap,
        padding: `0 ${space.md}px`,
        borderRadius: radius.md,
        border: `1px solid ${c.lineDefault}`,
        background: c.bg,
        color: c.ink,
        fontSize: 16,
        fontFamily: font.text,
        colorScheme: 'light dark',
      },
    });
  }

  const setDay = (back: number) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    d.setHours(value.getHours(), value.getMinutes(), 0, 0);
    onChange(d);
  };
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      <Chip label={t.today_} on={dayKey(value) === dayKey(new Date())} onPress={() => setDay(0)} />
      <Chip label={t.yesterday} on={dayKey(value) === dayKey(yesterday)} onPress={() => setDay(1)} />
      <Field
        label={t.timeLabel}
        value={text}
        keyboardType="numbers-and-punctuation"
        onChangeText={(v) => {
          setText(v);
          const m = /^(\d{1,2})[:h](\d{2})$/.exec(v.trim());
          if (!m || +m[1] > 23 || +m[2] > 59) return;
          const d = new Date(value);
          d.setHours(+m[1], +m[2], 0, 0);
          onChange(d);
        }}
      />
    </Row>
  );
}
