import { Pressable, Text, View } from 'react-native';
import { AmountField } from '@/components/AmountField';
import { DateField } from '@/components/DateField';
import { TimeField } from '@/components/Reminders';
import { Chip } from '@/components/diabetes';
import { Body, Button, Field, Mono, Muted, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import type { Entry } from '@/lib/diabetes';
import { dateLocale, isFr, num, t, tcs, tit, tval } from '@/lib/i18n';
import { amountOf, anyInvalid, type Rule, RULES } from '@/lib/input';
import { useBasalWords } from '@/lib/usePump';
import {
  DEFAULT_OPEN_DAYS,
  DEFAULT_RX_LEAD_DAYS,
  type Details,
  FORMAT_UNITS,
  INSULINS,
  type InsulinFormat,
  badDay,
  type ItemType,
  PUMP_SETS,
  SENSOR_MODELS,
  dayOf,
  insulinBasis,
  joinDateTime,
  nextSite,
  normTime,
  normUnit,
  openExpiry,
  parseDay,
  pushSite,
  rxState,
  sameUnit,
  sitesFor,
  splitDateTime,
  timeOf,
  unitsLeft,
  upcomingIntakes,
} from '@/lib/itemTypes';
import { DAY_MS, type Item, daysUntil, status } from '@/lib/predict';
import { orderText, tes } from '@/lib/estimateText';
import type { Reminder } from '@/lib/reminders';

/* ---------- Formatting ---------- */

export const fmtDateTime = (ts: number) => {
  const d = new Date(ts);
  const day = d.toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} ${isFr ? 'à' : 'at'} ${timeOf(ts)}`;
};

export const siteLabel = (id: string) => tit.sites[id] ?? id;

const shortUnit = (u: string | undefined) => {
  const n = normUnit(u);
  if (n === 'comprime') return isFr ? 'cp' : 'tab';
  if (n === 'gelule') return isFr ? 'gél.' : 'cap.';
  return u ?? '';
};

/** "2 × 1 cp/j" */
export function posologyText(d: Details): string | null {
  if (!d.dose || !d.times?.length) return null;
  return tit.perDay(d.times.length, num(d.dose), shortUnit(d.doseUnit), Math.max(1, Math.round(d.everyDays ?? 1)));
}

/* ---------- Form <-> details ---------- */

export type Form = Record<string, string>;

const txt = (s: string | undefined) => s?.trim() || undefined;

export function initDetailsForm(item: Item): Form {
  const d = item.details ?? {};
  const last = item.lastChangedAt ? splitDateTime(item.lastChangedAt) : { day: '', time: '' };
  return {
    model: d.model ?? '',
    warmupHours: d.warmupHours?.toString() ?? '',
    site: d.sites?.[d.sites.length - 1] ?? d.site ?? '',
    lastDay: last.day,
    lastTime: last.time,
    brand: d.brand ?? '',
    kind: d.kind ?? 'rapid',
    format: d.format ?? 'pen',
    unitsPerContainer: d.unitsPerContainer?.toString() ?? '',
    openedDay: d.openedAt ? dayOf(d.openedAt) : '',
    openDays: d.openDays?.toString() ?? '',
    dose: d.dose?.toString() ?? '',
    doseUnit: d.doseUnit ?? '',
    strength: d.strength?.toString() ?? '',
    everyDays: d.everyDays?.toString() ?? '',
    startDay: d.startDay ?? '',
    expiry: item.expiresAt ? dayOf(item.expiresAt) : '',
    endDate: d.endDate ?? '',
    prescriber: d.prescriber ?? '',
    rxEnd: d.rxEnd ?? '',
    rxLeadDays: d.rxLeadDays?.toString() ?? '',
    notes: d.notes ?? '',
    newTime: '',
  };
}

/** The times to save: those listed, and one typed but not yet added. */
export function formTimes(f: Form, times: string[]): string[] {
  const pending = normTime(f.newTime ?? '');
  return pending ? [...new Set([...times, pending])].sort() : times;
}

/** A medicine taken every few days: it has a day to count from. */
export const cyclic = (type: ItemType, f: Form) => type === 'medication' && (amountOf(f.everyDays, RULES.days) ?? 1) > 1;

/** Can this type's fields be saved as typed? Each shows its own reason. */
/** `covered`: a record gives the end date, and the typed one is not shown. */
export function detailsValid(type: ItemType, f: Form, covered = false): boolean {
  const bad = (time: string | undefined) => !!time?.trim() && !normTime(time);
  const timed = type === 'sensor' || type === 'pumpSite';
  const numbers: [string | undefined, Rule][] =
    type === 'sensor'
      ? [[f.warmupHours, RULES.hours]]
      : type === 'insulin'
        ? [[f.unitsPerContainer, RULES.container], [f.openDays, RULES.days]]
        : type === 'medication'
          ? [[f.dose, RULES.dose], [f.strength, RULES.dose], [f.everyDays, RULES.days], [f.rxLeadDays, RULES.lead]]
          : [];
  const dates = timed ? [f.lastDay] : type === 'insulin' ? [f.openedDay] : type === 'medication' ? [f.endDate, ...(covered ? [] : [f.rxEnd])] : [];
  return !anyInvalid(...numbers) && ![...dates, f.expiry, ...(cyclic(type, f) ? [f.startDay] : [])].some(badDay) && !(timed && bad(f.lastTime)) && !(type === 'medication' && bad(f.newTime));
}

/** Details from the form, keeping what the form doesn't edit (site history, …). */
export function buildDetails(type: ItemType, prev: Details | undefined, f: Form, times: string[]): Details {
  const d: Details = { ...prev };
  if (type === 'sensor' || type === 'pumpSite') {
    d.model = txt(f.model);
    d.warmupHours = type === 'sensor' ? amountOf(f.warmupHours) : undefined;
    const sites = d.sites ?? [];
    if (f.site && f.site !== sites[sites.length - 1]) d.sites = pushSite(sites.slice(0, sites.length ? -1 : 0), f.site);
  } else if (type === 'insulin') {
    d.brand = txt(f.brand);
    d.kind = f.kind === 'basal' ? 'basal' : 'rapid';
    d.format = (f.format as InsulinFormat) || undefined;
    d.unitsPerContainer = amountOf(f.unitsPerContainer);
    // The same day as stored: the time stays, undoing a change looks for it (lib/changes.ts).
    d.openedAt = prev?.openedAt && dayOf(prev.openedAt) === f.openedDay ? prev.openedAt : (parseDay(f.openedDay) ?? undefined);
    d.openDays = amountOf(f.openDays);
  } else if (type === 'medication') {
    d.dose = amountOf(f.dose);
    d.doseUnit = txt(f.doseUnit);
    d.strength = amountOf(f.strength);
    d.times = formTimes(f, times);
    d.everyDays = amountOf(f.everyDays);
    d.startDay = cyclic(type, f) ? txt(f.startDay) : undefined;
    d.endDate = txt(f.endDate);
    d.prescriber = txt(f.prescriber);
    d.rxEnd = txt(f.rxEnd);
    d.rxLeadDays = amountOf(f.rxLeadDays);
    d.notes = txt(f.notes);
  }
  return d;
}

/** Last change as typed in the form, or undefined when blank/invalid. `stored`, when the fields still show it, is kept to the millisecond. */
export function formChangedAt(f: Form, stored?: number): number | undefined {
  const shown = stored ? splitDateTime(stored) : null;
  if (shown && shown.day === f.lastDay && shown.time === f.lastTime) return stored;
  return joinDateTime(f.lastDay ?? '', f.lastTime ?? '') ?? undefined;
}

/* ---------- Summary (item screen, top) ---------- */

function Line({ children, strong }: { children: string; strong?: boolean }) {
  const c = usePalette();
  return strong ? (
    <Body style={{ fontSize: 17 }}>{children}</Body>
  ) : (
    <Mono style={{ color: c.muted, fontSize: 13 }}>{children}</Mono>
  );
}

export function TypeSummary({ item, type, resolved, entries, reminders, now }: { item: Item; type: ItemType; resolved: Item; entries: Entry[]; reminders: Reminder[]; now: number }) {
  const d = item.details ?? {};
  const lines: { text: string; strong?: boolean }[] = [];
  const timed = type === 'sensor' || type === 'pumpSite';
  // Whatever its kind, what is changed every N days says when it is next.
  if (!timed && item.lastChangedAt && item.changeEveryDays) {
    lines.push({ text: tit.changedAt(fmtDateTime(item.lastChangedAt), fmtDateTime(item.lastChangedAt + item.changeEveryDays * DAY_MS)), strong: true });
  }
  if (timed) {
    if (item.lastChangedAt && item.changeEveryDays) {
      lines.push({
        text: tit.placedAt(fmtDateTime(item.lastChangedAt), fmtDateTime(item.lastChangedAt + item.changeEveryDays * DAY_MS)),
        strong: true,
      });
    }
    const s = status(resolved, now);
    if (s.spareDays !== null && s.reorderAt !== null && item.qty > 0) lines.push({ text: `${tes.spares(Math.floor(s.spareDays))} · ${orderText(s.reorderAt, now)}` });
    const next = nextSite(d.sites, sitesFor(type));
    if (next) lines.push({ text: tit.nextSite(siteLabel(next)) });
    if (type === 'sensor' && d.warmupHours) lines.push({ text: tit.warmupInfo(num(d.warmupHours)) });
  } else if (type === 'insulin') {
    const left = unitsLeft(resolved.qty, d);
    if (left !== null) lines.push({ text: tit.unitsLeft(left), strong: true });
    const basis = insulinBasis(entries, d.kind ?? 'rapid', now);
    if (basis && resolved.usagePerDay) {
      lines.push({ text: tit.usageFromLog(num(Math.round(basis.daily * 10) / 10), num(Math.round(resolved.usagePerDay * 100) / 100), basis.days) });
    } else if (!item.usagePerDay) lines.push({ text: tval.usageManualInsulin });
    const open = openExpiry(d);
    if (open !== null && d.openedAt) {
      lines.push({ text: `${tit.openSince(Math.max(0, Math.floor((now - d.openedAt) / DAY_MS)))} · ${tit.discardIn(daysUntil(open, now))}` });
    }
    lines.push({ text: tit.disclaimer });
  } else if (type === 'medication') {
    const p = posologyText(d);
    if (p) lines.push({ text: p, strong: true });
    if (d.everyDays && !Number.isInteger(d.everyDays)) lines.push({ text: tval.fraction(num(d.everyDays), Math.max(1, Math.round(d.everyDays))) });
    const next = upcomingIntakes(item, reminders, now, 3);
    if (next.length) lines.push({ text: tit.nextIntakes(next.map(fmtDateTime).join(' · ')) });
    const rx = rxState(d, now);
    if (rx) lines.push({ text: tit.rxIn(rx.daysLeft) });
    // Covered by a record, its own author is the one said (ItemRx).
    if (d.prescriber && !d.recordEnd) lines.push({ text: d.prescriber });
    if (p && !sameUnit(d.doseUnit, item.unit) && !d.strength) lines.push({ text: tit.unitMismatch });
    lines.push({ text: tit.disclaimer });
  }
  if (!lines.length) return null;
  return (
    <View style={{ gap: 4 }}>
      {lines.map((l, i) => (
        <Line key={i} strong={l.strong}>
          {l.text}
        </Line>
      ))}
    </View>
  );
}

/* ---------- Editor ---------- */

function Chips({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>;
}

function Label({ children }: { children: string }) {
  const c = usePalette();
  return <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{children}</Mono>;
}

function SiteChips({ type, form, set }: { type: ItemType; form: Form; set: (k: string) => (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Label>{tit.lastSite}</Label>
      <Chips>
        {sitesFor(type).map((s) => (
          <Chip key={s} label={siteLabel(s)} on={form.site === s} onPress={() => set('site')(form.site === s ? '' : s)} />
        ))}
      </Chips>
    </View>
  );
}

function ChangeFields({ form, set }: { form: Form; set: (k: string) => (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
      <DateField label={tit.placedOn} value={form.lastDay ?? ''} onChange={set('lastDay')} />
      <TimeField label={tit.time} value={form.lastTime ?? ''} onChange={set('lastTime')} />
    </View>
  );
}

export function TypeEditor({
  type,
  form,
  set,
  times,
  setTimes,
  onReminders,
  remindersMsg,
  rx = 'none',
}: {
  type: ItemType;
  form: Form;
  set: (k: string) => (v: string) => void;
  times: string[];
  setTimes: (t: string[]) => void;
  onReminders: () => void;
  remindersMsg: string | null;
  /** The prescription: a record covers it, an end date was typed here before records, or neither. */
  rx?: 'record' | 'typed' | 'none';
}) {
  const words = useBasalWords();
  const c = usePalette();
  if (type === 'sensor' || type === 'pumpSite') {
    const sensor = type === 'sensor';
    return (
      <View style={{ gap: space.lg }}>
        <Field label={sensor ? tit.model : tit.setName} value={form.model} onChangeText={set('model')} />
        <Chips>
          {(sensor ? SENSOR_MODELS : PUMP_SETS).map((m) => (
            <Chip
              key={m.name}
              label={m.name}
              on={form.model === m.name}
              onPress={() => {
                set('model')(m.name);
                set('changeEveryDays')(String(m.days));
                if ('warmup' in m) set('warmupHours')(String(m.warmup));
              }}
            />
          ))}
        </Chips>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <AmountField label={sensor ? tit.wearDays : t.changeEvery} value={form.changeEveryDays} onChangeText={set('changeEveryDays')} rule={RULES.cycle} />
          {sensor ? <AmountField label={tit.warmup} value={form.warmupHours} onChangeText={set('warmupHours')} rule={RULES.hours} placeholder="2" /> : null}
        </View>
        <ChangeFields form={form} set={set} />
        <SiteChips type={type} form={form} set={set} />
      </View>
    );
  }

  if (type === 'insulin') {
    return (
      <View style={{ gap: space.lg }}>
        <Field label={tit.brand} value={form.brand} onChangeText={set('brand')} />
        <Chips>
          {INSULINS.map((i) => (
            <Chip
              key={i.name}
              label={i.name}
              on={form.brand === i.name}
              onPress={() => {
                set('brand')(i.name);
                set('kind')(i.kind);
              }}
            />
          ))}
        </Chips>
        <View style={{ gap: 6 }}>
          <Label>{tit.kind}</Label>
          <Chips>
            <Chip label={tit.rapid} on={form.kind !== 'basal'} onPress={() => set('kind')('rapid')} />
            <Chip label={words.basal} on={form.kind === 'basal'} onPress={() => set('kind')('basal')} />
          </Chips>
        </View>
        <View style={{ gap: 6 }}>
          <Label>{tit.format}</Label>
          <Chips>
            {(['pen', 'cartridge', 'vial'] as InsulinFormat[]).map((f) => (
              <Chip
                key={f}
                label={tit.formats[f]}
                on={form.format === f}
                onPress={() => {
                  set('format')(f);
                  const cur = amountOf(form.unitsPerContainer);
                  if (!cur || Object.values(FORMAT_UNITS).includes(cur)) set('unitsPerContainer')(String(FORMAT_UNITS[f]));
                }}
              />
            ))}
          </Chips>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <AmountField label={tit.perContainer} value={form.unitsPerContainer} onChangeText={set('unitsPerContainer')} rule={RULES.container} placeholder="300" />
          <AmountField label={tit.openDays} value={form.openDays} onChangeText={set('openDays')} rule={RULES.days} placeholder={String(DEFAULT_OPEN_DAYS)} />
        </View>
        <DateField label={tit.openedOn} value={form.openedDay ?? ''} onChange={set('openedDay')} />
        <Muted>{tit.disclaimer}</Muted>
      </View>
    );
  }

  if (type === 'medication') {
    const addTime = () => {
      if (!normTime(form.newTime ?? '')) return;
      setTimes(formTimes(form, times));
      set('newTime')('');
    };
    return (
      <View style={{ gap: space.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <AmountField label={tit.dose} value={form.dose} onChangeText={set('dose')} rule={RULES.dose} placeholder="1" style={{ maxWidth: 140 }} />
          <Field label={tit.doseUnit} value={form.doseUnit} onChangeText={set('doseUnit')} />
        </View>
        <Chips>
          {tit.doseUnits.map((u) => (
            <Chip key={u} label={u} on={form.doseUnit === u} onPress={() => set('doseUnit')(u)} />
          ))}
        </Chips>
        {form.doseUnit && !sameUnit(form.doseUnit, form.unit ?? '') ? (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row' }}>
              <AmountField label={tcs.strength(form.doseUnit)} value={form.strength} onChangeText={set('strength')} rule={RULES.dose} placeholder="1000" style={{ maxWidth: 220 }} />
            </View>
            <Muted style={{ fontSize: 13 }}>{tcs.strengthHint}</Muted>
          </View>
        ) : null}
        <View style={{ gap: 6 }}>
          <Label>{tit.times}</Label>
          <Chips>
            {times.map((hm) => (
              <Pressable
                key={hm}
                accessibilityRole="button"
                accessibilityLabel={`${hm} ✕`}
                onPress={() => setTimes(times.filter((x) => x !== hm))}
                style={{ minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.accent, backgroundColor: c.accent, justifyContent: 'center' }}>
                <Text style={{ fontFamily: font.textMedium, fontSize: 14, color: c.onAccent }}>{`${hm}  ✕`}</Text>
              </Pressable>
            ))}
          </Chips>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-end' }}>
            <TimeField label={tit.time} value={form.newTime ?? ''} onChange={set('newTime')} onSubmitEditing={addTime} />
            <Button compact variant="soft" icon="add" label={tit.addTime} onPress={addTime} disabled={!normTime(form.newTime ?? '')} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <AmountField label={tit.everyN} value={form.everyDays} onChangeText={set('everyDays')} rule={RULES.days} whyWhole={tval.wholeDays} placeholder="1" />
          <DateField label={tit.endDate} value={form.endDate ?? ''} onChange={set('endDate')} />
        </View>
        {cyclic(type, form) ? <DateField label={tit.startDay} value={form.startDay ?? ''} onChange={set('startDay')} /> : null}
        {rx !== 'record' ? <Field label={tit.prescriber} value={form.prescriber} onChangeText={set('prescriber')} /> : null}
        {rx === 'none' ? null : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
            {rx === 'typed' ? <DateField label={tit.rxEnd} value={form.rxEnd ?? ''} onChange={set('rxEnd')} /> : null}
            <AmountField label={tit.rxLead} value={form.rxLeadDays} onChangeText={set('rxLeadDays')} rule={RULES.lead} placeholder={String(DEFAULT_RX_LEAD_DAYS)} />
          </View>
        )}
        <Field label={tit.notes} value={form.notes} onChangeText={set('notes')} multiline />
        <Button variant="soft" icon="notifications-outline" label={tit.createReminders} onPress={onReminders} disabled={!formTimes(form, times).length || !detailsValid(type, form, rx === 'record')} />
        {remindersMsg ? <Muted>{remindersMsg}</Muted> : !formTimes(form, times).length ? <Muted>{tit.noTimes}</Muted> : null}
        <Muted>{tit.disclaimer}</Muted>
      </View>
    );
  }
  return null;
}
