import { type Href, useLocalSearchParams } from 'expo-router';
import { createElement, useState } from 'react';
import { Platform, View } from 'react-native';
import { BolusSuggestion } from '@/components/BolusSuggestion';
import { EscalationCard } from '@/components/Escalation';
import { Chip, clock } from '@/components/diabetes';
import { LocalOnly } from '@/components/LocalOnly';
import { MealsRow } from '@/components/Meals';
import { draftText, logMeal, saveEntries, toastMeal, UsualMeals } from '@/components/QuickLog';
import { ErrorUnder } from '@/components/AmountField';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import {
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
import { useGlucoseEntries } from '@/lib/cgmStore';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t, tpump, tval } from '@/lib/i18n';
import { useBasalWords, useHidden } from '@/lib/usePump';
import { addPortions, type Option, type Pick, round1 } from '@/lib/meals';
import { useMeals } from '@/lib/mealsStore';
import { tsafety } from '@/lib/safetyText';
import { doseLimit, doseToConfirm, type Escalation, escalation, isLow, recentLow } from '@/lib/medSafety';
import { type LogFocus, logPreset } from '@/lib/quickAdd';
import { type QuickLink, readQuickLink } from '@/lib/quickLink';
import type { Draft } from '@/lib/quickLog';
import type { UsualMeal } from '@/lib/usualMeals';
import { useConfirm } from '@/lib/useConfirm';

const close = () => goBack('/' as Href);
const OFFSETS = [
  { min: 0, label: t.nowChip },
  { min: 15, label: '−15 min' },
  { min: 30, label: '−30 min' },
  { min: 60, label: '−1 h' },
];

export default function Log() {
  const params = useLocalSearchParams<{ id?: string; insulin?: string; focus?: string; glucose?: string; carbs?: string; type?: string; note?: string; save?: string; for?: string }>();
  const { id } = params;
  const link = readQuickLink(params);
  const { insulin: preset, focus } = logPreset({ insulin: link.type, focus: params.focus });
  const ready = useDiabetesReady();
  const entry = useDiabetes((s) => s.entries.find((e) => e.id === id));
  if (!ready) return null;
  return <LogForm key={entry?.id ?? `new-${JSON.stringify(link)}-${focus}`} entry={entry} preset={preset} focus={focus} link={link} forDay={/^\d{4}-\d{2}-\d{2}$/.test(params.for ?? '') ? params.for : undefined} />;
}

function LogForm({ entry, preset, focus, link, forDay }: { entry?: Entry; preset?: InsulinType; focus: LogFocus; link: QuickLink; forDay?: string }) {
  const words = useBasalWords();
  const { hide } = useHidden();
  const c = usePalette();
  const settings = useDiabetes((s) => s.settings);
  const bolusOn = useDiabetes((s) => s.bolus.enabled);
  const entries = useDiabetes((s) => s.entries);
  const { add, update, remove } = useDiabetes.getState();
  const initial = (kind: Kind) => {
    if (!entry) return num({ glucose: link.glucose, carbs: link.carbs, insulin: link.units }[kind]);
    if (entry.kind !== kind) return '';
    return num(kind === 'glucose' ? formatGlucose(entry.value, settings.unit) : entry.value);
  };

  const [glucose, setGlucose] = useState(() => initial('glucose'));
  const [carbs, setCarbs] = useState(() => initial('carbs'));
  const [units, setUnits] = useState(() => initial('insulin'));
  const [insulin, setInsulin] = useState<InsulinType>(() => entry?.insulin ?? preset ?? useDiabetes.getState().lastInsulin);
  const [tag, setTag] = useState<Tag | undefined>(entry?.tag);
  const [note, setNote] = useState(entry?.note ?? (entry ? '' : link.note));
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState<Date | null>(() => (entry ? new Date(entry.at) : null));
  const [confirm, press] = useConfirm();
  // Said after saving a reading that is low, very low or very high.
  const [alert, setAlert] = useState<{ low: boolean; level?: Escalation } | null>(null);
  // A rapid dose above the maximum, waiting for a yes.
  const [ask, setAsk] = useState<{ units: number; afterLow?: boolean } | null>(null);
  // The units the suggestion put in the field, until they are edited.
  const [suggested, setSuggested] = useState<string | null>(null);
  // With the sensor's readings, as the suggestion sees them.
  const allGlucose = useGlucoseEntries();
  const bolus = useDiabetes((s) => s.bolus);
  // A link with save=1: one screen to confirm, or back to the form to change it.
  const [asking, setAsking] = useState(!entry && link.save);
  const [linkType, setLinkType] = useState(link.type);
  const [picks, setPicks] = useState<Pick[]>([]);
  const form = { glucose, carbs, units, insulin, tag, note, offset, custom, picks: picks.map((p) => p.id) };
  const [start] = useState(form);
  const dirty = useDirty(start, form);
  const { leave, dialog } = useLeaveGuard(dirty);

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
  /** Why one field can't be saved, under that field. */
  const refusal = (kind: Kind, text: string): string | null => {
    const p = parsed.find((x) => x.kind === kind);
    if (!text.trim() || !p || isPlausible(kind, p.value)) return null;
    if (Number.isNaN(p.value)) return tval.number;
    if (kind === 'carbs') return tval.upTo('500', 'g');
    if (kind === 'insulin') return tval.upTo('100', 'U');
    const range = tval.range(num(formatGlucose(10, settings.unit)), num(formatGlucose(1000, settings.unit)), settings.unit);
    return settings.unit === 'mg/dL' && p.value > 0 && p.value < 10 ? `${range} ${tval.mmolHint}` : range;
  };
  const future = !!custom && custom.getTime() > Date.now() + 5 * 60_000;
  const valid = parsed.length > 0 && !invalid && !future;
  // An edit also needs a change; a new entry only needs valid values.
  const canSave = valid && (!entry || dirty);
  // A link that can't be saved as it is opens the form, which then stays.
  if (asking && !valid) setAsking(false);

  // One tap saves a usual meal; with something else already typed, it only fills the form.
  const pickMeal = (m: UsualMeal) => {
    if (glucose.trim() || carbs.trim() || units.trim() || note.trim()) {
      setCarbs(num(m.carbs));
      if (!note.trim()) setNote(m.name);
      return;
    }
    toastMeal(logMeal(m, when(), activeTag));
    close();
  };

  const save = (confirmed = false) => {
    if (!canSave) return;
    // An edit that leaves the dose as it was asks nothing.
    const big = entry && units === initial('insulin') && insulin === entry.insulin ? undefined : doseToConfirm(parsed.map((p) => ({ ...p, insulin })), bolus);
    // A suggested dose still in the field once a low is known (typed here, or since from a sensor).
    const dose = parsed.find((p) => p.kind === 'insulin')?.value;
    const now = parsed.find((p) => p.kind === 'glucose')?.value;
    const afterLow =
      !entry && dose !== undefined && units === suggested && insulin === 'rapid' && ((now !== undefined && isLow(now, settings)) || !!recentLow(allGlucose, settings, new Date()));
    if (!confirmed && (afterLow || big !== undefined)) return setAsk({ units: afterLow ? dose : big!, afterLow });
    setAsk(null);
    const at = when().toISOString();
    const base = { at, tag: activeTag, note: note.trim() || undefined };
    if (picks.length && parsed.some((p) => p.kind === 'carbs')) {
      const { meals, markUsed } = useMeals.getState();
      const ids = picks.flatMap((p) => [p.id, ...(meals.find((m) => m.id === p.id)?.items.map((i) => i.foodId) ?? [])]);
      markUsed([...new Set(ids)], new Date().toISOString());
    }
    // Said after saving a glucose value that is new or changed.
    const warn = (value: number) => {
      const low = isLow(value, settings);
      const level = escalation(value, settings);
      if (!low && !level) return false;
      setAlert({ low, level });
      return true;
    };
    if (entry) {
      update(entry.id, { ...base, value: parsed[0].value, insulin: entry.kind === 'insulin' ? insulin : undefined });
      if (entry.kind === 'glucose' && parsed[0].value !== entry.value && warn(parsed[0].value)) return;
      return close();
    }
    // A dose caught up late counts for the day it was asked for (lib/reminders.ts).
    add(parsed.map((p) => ({ ...base, ...p, insulin: p.kind === 'insulin' ? insulin : undefined, ...(forDay && p.kind === 'insulin' && insulin === 'basal' ? { day: forDay } : {}) })));
    const g = parsed.find((p) => p.kind === 'glucose');
    if (g && warn(g.value)) return;
    close();
  };

  if (alert) {
    return (
      <Screen>
        {alert.level && <EscalationCard level={alert.level} />}
        {alert.low && (
          <Card style={{ borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.md }}>
            <H2 color={c.danger}>{t.hypoTitle}</H2>
            <Body style={{ fontSize: 20, lineHeight: 28 }}>{t.hypoText}</Body>
          </Card>
        )}
        <Muted>{t.disclaimer}</Muted>
        <Button icon="checkmark" label="OK" onPress={close} />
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

  if (asking) {
    const drafts: Draft[] = parsed.map((p) => ({ ...p, insulin: p.kind === 'insulin' ? linkType : undefined }));
    const untyped = drafts.some((d) => d.kind === 'insulin' && !d.insulin);
    const chooseType = (type: InsulinType) => {
      setLinkType(type);
      setInsulin(type);
    };
    const confirmLink = (confirmed = false) => {
      const big = doseToConfirm(drafts, bolus);
      if (big !== undefined && !confirmed) return setAsk({ units: big });
      setAsk(null);
      const { low, level } = saveEntries(drafts, note.trim() || undefined, when(), activeTag);
      if (low || level) return setAlert({ low, level });
      close();
    };
    if (ask !== null) return <ConfirmDose {...ask} onSave={() => confirmLink(true)} onChange={() => setAsk(null)} />;
    return (
      <Screen>
        <PageHeader title={t.quickLog.confirm} onClose={close} />
        <LocalOnly />
        <Card style={{ gap: space.sm }} testID="link-confirm">
          {drafts.map((d) => (
            <H2 key={d.kind}>{draftText(d)}</H2>
          ))}
          {note.trim() ? <Muted>{note.trim()}</Muted> : null}
          <Muted>{t.tags[activeTag!]}</Muted>
          {imported.map((e) => (
            <Muted key={e.id} style={{ color: c.warn }}>
              {tpump.already(`${num(e.value)} ${e.kind === 'carbs' ? 'g' : 'U'}`, clock(e.at))}
            </Muted>
          ))}
          {parsed.some((p) => p.kind === 'insulin') && !link.type ? (
            <>
              <Muted>{t.quickLog.ask.insulin_type}</Muted>
              <Row style={{ gap: space.sm }}>
                <Chip label={t.rapid} on={linkType === 'rapid'} onPress={() => chooseType('rapid')} />
                <Chip label={words.basal} on={linkType === 'basal'} onPress={() => chooseType('basal')} />
              </Row>
            </>
          ) : null}
        </Card>
        <Button icon="checkmark" label={t.quickLog.confirmSave} disabled={untyped} onPress={() => confirmLink()} />
        <Button
          variant="soft"
          icon="create-outline"
          label={t.quickLog.change}
          onPress={() => setAsking(false)}
        />
      </Screen>
    );
  }

  if (ask !== null) return <ConfirmDose {...ask} onSave={() => save(true)} onChange={() => setAsk(null)} />;

  const show = (kind: Kind) => !entry || entry.kind === kind;
  const big = { fontSize: 32, minHeight: 68, fontFamily: font.monoMedium };

  return (
    <>
      <Screen>
        <PageHeader title={entry ? t.editLog : t.newLog} guarded onClose={() => leave(close)} />
        <LocalOnly />

        {!entry && <UsualMeals onPick={pickMeal} />}
        {show('glucose') && (
          <Row>
            <ErrorUnder error={refusal('glucose', glucose)}>
              {(tied) => <Field {...tied} label={`${t.glucose} (${settings.unit})`} value={glucose} onChangeText={setGlucose} inputMode="decimal" autoFocus={!entry && focus === 'glucose'} onSubmitEditing={() => save()} style={big} />}
            </ErrorUnder>
          </Row>
        )}
        <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {show('carbs') && (
            <ErrorUnder error={refusal('carbs', carbs)}>
              {(tied) => <Field {...tied} label={`${t.carbs} (g)`} value={carbs} onChangeText={typeCarbs} inputMode="decimal" autoFocus={!entry && focus === 'carbs'} onSubmitEditing={() => save()} style={big} />}
            </ErrorUnder>
          )}
          {show('insulin') && (
            <ErrorUnder error={refusal('insulin', units)}>
              {(tied) => <Field {...tied} label={`${t.insulin} (U)`} value={units} onChangeText={(text) => { setUnits(text); setSuggested(null); }} inputMode="decimal" autoFocus={!entry && focus === 'insulin'} onSubmitEditing={() => save()} style={big} />}
            </ErrorUnder>
          )}
        </Row>
        {show('carbs') && <MealsRow picks={picks} onAdd={addMealPortions} />}
        {suggest && (
          <BolusSuggestion
            carbs={carbsValue}
            glucose={glucoseValue}
            onUse={(value) => {
              setUnits(num(value));
              setSuggested(num(value));
              setInsulin('rapid');
            }}
          />
        )}
        {show('insulin') && (
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {(['rapid', 'basal'] as const).filter((k) => k === 'rapid' || !hide('basalLog') || insulin === 'basal').map((k) => {
              const name = k === 'rapid' ? settings.rapidName : settings.basalName;
              return <Chip key={k} label={[k === 'rapid' ? t.rapid : words.basal, name].filter(Boolean).join(' · ')} on={insulin === k} onPress={() => setInsulin(k)} />;
            })}
          </Row>
        )}
        {imported.map((e) => (
          <Muted key={e.id} style={{ color: c.warn }}>
            {tpump.already(`${num(e.value)} ${e.kind === 'carbs' ? 'g' : 'U'}`, clock(e.at))}
          </Muted>
        ))}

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
          <Field label={t.note} value={note} onChangeText={setNote} onSubmitEditing={() => save()} enterKeyHint="done" />
        </Row>
        {entry && (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirm ? t.confirmDelete : t.delete}
            onPress={() =>
              press(() => {
                remove(entry.id);
                close();
              })
            }
          />
        )}
        <SaveBar icon="checkmark" onSave={() => save()} disabled={!canSave} why={invalid ? tval.fixRed : undefined} />
      </Screen>
      {dialog}
    </>
  );
}

/** A rapid dose above the maximum, or suggested before a low, is read back before it is saved. */
function ConfirmDose({ units, afterLow, onSave, onChange }: { units: number; afterLow?: boolean; onSave: () => void; onChange: () => void }) {
  const c = usePalette();
  const bolus = useDiabetes((s) => s.bolus);
  const limit = num(doseLimit(bolus));
  return (
    <Screen>
      <Card testID="confirm-dose" style={{ borderColor: c.warn, gap: space.md }}>
        <H2>{tsafety.bigDose(num(units))}</H2>
        <Body>{afterLow ? tsafety.doseBeforeLow : bolus.updatedAt ? tsafety.overMax(limit) : tsafety.overUsual(limit)}</Body>
      </Card>
      <Button icon="create-outline" label={tsafety.changeDose} onPress={onChange} />
      <Button variant="soft" icon="checkmark" label={tsafety.saveDose(num(units))} onPress={onSave} />
    </Screen>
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
        background: c.surface,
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
