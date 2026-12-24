import { type Href, useLocalSearchParams } from 'expo-router';
import { createElement, type ReactNode, useState } from 'react';
import { Platform, View } from 'react-native';
import { BolusSuggestion } from '@/components/BolusSuggestion';
import { Chip, clock, rangeColor } from '@/components/diabetes';
import { MealsRow } from '@/components/Meals';
import { draftText, logMeal, saveEntries, toastMeal, UsualMeals } from '@/components/QuickLog';
import { type PageTab, TabPages } from '@/components/PageTabs';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useIsDesktop, useLeaveGuard, usePalette } from '@/components/ui';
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
import { num, t, tpump, tnav } from '@/lib/i18n';
import type { Accent } from '@/lib/goals';
import { tlog } from '@/lib/logText';
import { useBasalWords, useHidden } from '@/lib/usePump';
import { addPortions, type Option, type Pick, round1 } from '@/lib/meals';
import { useMeals } from '@/lib/mealsStore';
import { type LogFocus, logPreset } from '@/lib/quickAdd';
import { type QuickLink, readQuickLink } from '@/lib/quickLink';
import type { Draft } from '@/lib/quickLog';
import type { UsualMeal } from '@/lib/usualMeals';
import { wheelFor } from '@/lib/wheel';
import { ValueWheel } from '@/components/ValueWheel';

const close = () => goBack('/' as Href);
const OFFSETS = [
  { min: 0, label: t.nowChip },
  { min: 15, label: '−15 min' },
  { min: 30, label: '−30 min' },
  { min: 60, label: '−1 h' },
];
/** The parts of an entry: each its own page, all saved together. */
const PARTS: { kind: Kind; name: string; icon: PageTab<Kind>['icon']; accent: Accent }[] = [
  { kind: 'glucose', name: t.glucose, icon: 'water-outline', accent: 'teal' },
  { kind: 'insulin', name: t.insulin, icon: 'eyedrop-outline', accent: 'blue' },
  { kind: 'carbs', name: tlog.meal, icon: 'restaurant-outline', accent: 'ochre' },
];

export default function Log() {
  const params = useLocalSearchParams<{ id?: string; insulin?: string; focus?: string; glucose?: string; carbs?: string; type?: string; note?: string; save?: string }>();
  const { id } = params;
  const link = readQuickLink(params);
  const { insulin: preset, focus: asked } = logPreset({ insulin: link.type, focus: params.focus });
  // A link opens on what it brings.
  const focus = params.focus || link.glucose ? asked : link.carbs ? 'carbs' : link.units || link.type ? 'insulin' : asked;
  const ready = useDiabetesReady();
  const entry = useDiabetes((s) => s.entries.find((e) => e.id === id));
  if (!ready) return null;
  return <LogForm key={entry?.id ?? `new-${JSON.stringify(link)}-${focus}`} entry={entry} preset={preset} focus={focus} link={link} />;
}

function LogForm({ entry, preset, focus, link }: { entry?: Entry; preset?: InsulinType; focus: LogFocus; link: QuickLink }) {
  const words = useBasalWords();
  const { hide, pump } = useHidden();
  const desk = useIsDesktop();
  const penStep = useDiabetes((s) => s.bolus.step);
  const [part, setPart] = useState<Kind>(entry?.kind ?? focus);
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
  const [confirm, setConfirm] = useState(false);
  const [hypo, setHypo] = useState(false);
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
  const wrong = parsed.filter((p) => !isPlausible(p.kind, p.value)).map((p) => p.kind);
  const invalid = wrong.length > 0;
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

  if (asking) {
    const drafts: Draft[] = parsed.map((p) => ({ ...p, insulin: p.kind === 'insulin' ? linkType : undefined }));
    const untyped = drafts.some((d) => d.kind === 'insulin' && !d.insulin);
    const chooseType = (type: InsulinType) => {
      setLinkType(type);
      setInsulin(type);
    };
    const confirmLink = () => {
      const { low } = saveEntries(drafts, note.trim() || undefined, when(), activeTag);
      if (low) return setHypo(true);
      close();
    };
    return (
      <Screen>
        <PageHeader title={t.quickLog.confirm} onClose={close} />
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
        <Button icon="checkmark" label={t.quickLog.confirmSave} disabled={untyped} onPress={confirmLink} />
        <Button
          variant="soft"
          icon="create-outline"
          label={t.quickLog.change}
          onPress={() => setAsking(false)}
        />
      </Screen>
    );
  }

  const texts: Record<Kind, [string, (text: string) => void]> = { glucose: [glucose, setGlucose], carbs: [carbs, typeCarbs], insulin: [units, setUnits] };
  const unitOf: Record<Kind, string> = { glucose: settings.unit, carbs: 'g', insulin: 'U' };
  const range = glucoseValue !== undefined && isPlausible('glucose', glucoseValue) ? classify(glucoseValue, settings) : undefined;
  const number = (kind: Kind) => (
    <ValueWheel
      key={kind}
      name={t[kind]}
      label={`${t[kind]} (${unitOf[kind]})`}
      unit={unitOf[kind]}
      value={texts[kind][0]}
      onChange={texts[kind][1]}
      wheel={wheelFor(kind, { unit: settings.unit, step: penStep, pump })}
      accent={PARTS.find((p) => p.kind === kind)!.accent}
      color={kind === 'glucose' && range ? rangeColor(c, range) : undefined}
      note={kind === 'glucose' && range ? tnav.range[range] : undefined}
      // On a phone the ruler comes first, not the keyboard over it.
      autoFocus={!entry && desk}
      onSubmit={save}
    />
  );
  const suggestion = suggest ? (
    <BolusSuggestion
      carbs={carbsValue}
      glucose={glucoseValue}
      onUse={(value) => {
        setUnits(num(value));
        setInsulin('rapid');
        setPart('insulin');
      }}
    />
  ) : null;
  const pages: Record<Kind, ReactNode[]> = {
    glucose: [number('glucose')],
    insulin: [
      <Row key="type" style={{ flexWrap: 'wrap', gap: space.sm }}>
        {(['rapid', 'basal'] as const).filter((k) => k === 'rapid' || !hide('basalLog') || insulin === 'basal').map((k) => {
          const name = k === 'rapid' ? settings.rapidName : settings.basalName;
          return <Chip key={k} label={[k === 'rapid' ? t.rapid : words.basal, name].filter(Boolean).join(' · ')} on={insulin === k} onPress={() => setInsulin(k)} />;
        })}
      </Row>,
      number('insulin'),
      suggestion ? <View key="bolus">{suggestion}</View> : null,
    ],
    carbs: [
      number('carbs'),
      entry ? null : <View key="usual" style={{ gap: space.md }}><UsualMeals onPick={pickMeal} /></View>,
      <MealsRow key="foods" picks={picks} onAdd={addMealPortions} />,
      suggestion ? <View key="bolus">{suggestion}</View> : null,
    ],
  };
  const tabs = PARTS.map(({ kind, name, icon }) => {
    const text = texts[kind][0].trim();
    return { key: kind, label: name, icon, note: text ? `${text} ${unitOf[kind]}` : '—' };
  });

  return (
    <>
      <Screen>
        <PageHeader title={entry ? t.editLog : t.newLog} onClose={() => leave(close)} />

        {entry ? pages[entry.kind] : <TabPages tabs={tabs} value={part} onChange={setPart}>{pages[part]}</TabPages>}
        <Muted style={{ fontSize: 13 }}>{entry ? tlog.how : `${tlog.how} ${tlog.together}`}</Muted>
        {imported.map((e) => (
          <Muted key={e.id} style={{ color: c.warn }}>
            {tpump.already(`${num(e.value)} ${e.kind === 'carbs' ? 'g' : 'U'}`, clock(e.at))}
          </Muted>
        ))}
        {wrong.map((kind) => (
          <Muted key={kind} style={{ color: c.danger }}>{entry ? t.outOfBounds : tlog.check(t[kind])}</Muted>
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
        <SaveBar icon="checkmark" onSave={save} disabled={!canSave} />
      </Screen>
      {dialog}
    </>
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
