import { Pressable, Text, View } from 'react-native';
import { DateField } from '@/components/Reminders';
import { Chip } from '@/components/diabetes';
import { Body, Button, Field, Mono, Muted, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import type { Entry } from '@/lib/diabetes';
import { dateLocale, isFr, num, t, tcs, tit } from '@/lib/i18n';
import { useBasalWords } from '@/lib/usePump';
import {
  DEFAULT_OPEN_DAYS,
  DEFAULT_RX_LEAD_DAYS,
  type Details,
  FORMAT_UNITS,
  INSULINS,
  type InsulinFormat,
  INSULIN_WINDOW_DAYS,
  type ItemType,
  PUMP_SETS,
  SENSOR_MODELS,
  dayOf,
  insulinDailyUnits,
  joinDateTime,
  nextIntakes,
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
} from '@/lib/itemTypes';
import { DAY_MS, type Item, daysUntil } from '@/lib/predict';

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

const toNum = (s: string | undefined) => {
  const n = parseFloat((s ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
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
    endDate: d.endDate ?? '',
    prescriber: d.prescriber ?? '',
    rxEnd: d.rxEnd ?? '',
    rxLeadDays: d.rxLeadDays?.toString() ?? '',
    notes: d.notes ?? '',
    newTime: '',
  };
}

/** Details from the form, keeping what the form doesn't edit (site history, …). */
export function buildDetails(type: ItemType, prev: Details | undefined, f: Form, times: string[]): Details {
  const d: Details = { ...prev };
  if (type === 'sensor' || type === 'pumpSite') {
    d.model = txt(f.model);
    d.warmupHours = type === 'sensor' ? toNum(f.warmupHours) : undefined;
    const sites = d.sites ?? [];
    if (f.site && f.site !== sites[sites.length - 1]) d.sites = pushSite(sites.slice(0, sites.length ? -1 : 0), f.site);
  } else if (type === 'insulin') {
    d.brand = txt(f.brand);
    d.kind = f.kind === 'basal' ? 'basal' : 'rapid';
    d.format = (f.format as InsulinFormat) || undefined;
    d.unitsPerContainer = toNum(f.unitsPerContainer);
    // The same day as stored: the time stays, undoing a change looks for it (lib/changes.ts).
    d.openedAt = prev?.openedAt && dayOf(prev.openedAt) === f.openedDay ? prev.openedAt : (parseDay(f.openedDay) ?? undefined);
    d.openDays = toNum(f.openDays);
  } else if (type === 'medication') {
    d.dose = toNum(f.dose);
    d.doseUnit = txt(f.doseUnit);
    d.strength = toNum(f.strength);
    d.times = times;
    d.everyDays = toNum(f.everyDays);
    d.endDate = txt(f.endDate);
    d.prescriber = txt(f.prescriber);
    d.rxEnd = txt(f.rxEnd);
    d.rxLeadDays = toNum(f.rxLeadDays);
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

export function TypeSummary({ item, type, resolved, entries, now }: { item: Item; type: ItemType; resolved: Item; entries: Entry[]; now: number }) {
  const d = item.details ?? {};
  const lines: { text: string; strong?: boolean }[] = [];
  if (type === 'sensor' || type === 'pumpSite') {
    if (item.lastChangedAt && item.changeEveryDays) {
      lines.push({
        text: tit.placedAt(fmtDateTime(item.lastChangedAt), fmtDateTime(item.lastChangedAt + item.changeEveryDays * DAY_MS)),
        strong: true,
      });
    }
    const next = nextSite(d.sites, sitesFor(type));
    if (next) lines.push({ text: tit.nextSite(siteLabel(next)) });
    if (type === 'sensor' && d.warmupHours) lines.push({ text: tit.warmupInfo(num(d.warmupHours)) });
  } else if (type === 'insulin') {
    const left = unitsLeft(item.qty, d);
    if (left !== null) lines.push({ text: tit.unitsLeft(left), strong: true });
    const daily = insulinDailyUnits(entries, d.kind ?? 'rapid', now);
    if (daily !== null && resolved.usagePerDay) {
      lines.push({ text: tit.usageFromLog(num(Math.round(daily * 10) / 10), num(Math.round(resolved.usagePerDay * 100) / 100), INSULIN_WINDOW_DAYS) });
    } else lines.push({ text: tit.usageManual });
    const open = openExpiry(d);
    if (open !== null && d.openedAt) {
      lines.push({ text: `${tit.openSince(Math.max(0, Math.floor((now - d.openedAt) / DAY_MS)))} · ${tit.discardIn(daysUntil(open, now))}` });
    }
    lines.push({ text: tit.disclaimer });
  } else if (type === 'medication') {
    const p = posologyText(d);
    if (p) lines.push({ text: p, strong: true });
    const next = nextIntakes(d, now, item.createdAt, 3);
    if (next.length) lines.push({ text: tit.nextIntakes(next.map(fmtDateTime).join(' · ')) });
    const rx = rxState(d, now);
    if (rx) lines.push({ text: tit.rxIn(rx.daysLeft) });
    if (d.prescriber) lines.push({ text: d.prescriber });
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
      <Field label={tit.time} value={form.lastTime} onChangeText={set('lastTime')} placeholder="08:30" keyboardType="numbers-and-punctuation" style={{ maxWidth: 140 }} />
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
}: {
  type: ItemType;
  form: Form;
  set: (k: string) => (v: string) => void;
  times: string[];
  setTimes: (t: string[]) => void;
  onReminders: () => void;
  remindersMsg: string | null;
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
          <Field label={sensor ? tit.wearDays : t.changeEvery} value={form.changeEveryDays} onChangeText={set('changeEveryDays')} keyboardType="number-pad" />
          {sensor ? <Field label={tit.warmup} value={form.warmupHours} onChangeText={set('warmupHours')} keyboardType="decimal-pad" placeholder="2" /> : null}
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
                  const cur = toNum(form.unitsPerContainer);
                  if (!cur || Object.values(FORMAT_UNITS).includes(cur)) set('unitsPerContainer')(String(FORMAT_UNITS[f]));
                }}
              />
            ))}
          </Chips>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <Field label={tit.perContainer} value={form.unitsPerContainer} onChangeText={set('unitsPerContainer')} keyboardType="number-pad" placeholder="300" />
          <Field label={tit.openDays} value={form.openDays} onChangeText={set('openDays')} keyboardType="number-pad" placeholder={String(DEFAULT_OPEN_DAYS)} />
        </View>
        <DateField label={tit.openedOn} value={form.openedDay ?? ''} onChange={set('openedDay')} />
        <Muted>{tit.disclaimer}</Muted>
      </View>
    );
  }

  if (type === 'medication') {
    const addTime = () => {
      const hm = normTime(form.newTime ?? '');
      if (!hm) return;
      setTimes([...new Set([...times, hm])].sort());
      set('newTime')('');
    };
    return (
      <View style={{ gap: space.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <Field label={tit.dose} value={form.dose} onChangeText={set('dose')} keyboardType="decimal-pad" placeholder="1" style={{ maxWidth: 140 }} />
          <Field label={tit.doseUnit} value={form.doseUnit} onChangeText={set('doseUnit')} />
        </View>
        <Chips>
          {tit.doseUnits.map((u) => (
            <Chip key={u} label={u} on={form.doseUnit === u} onPress={() => set('doseUnit')(u)} />
          ))}
        </Chips>
        {form.doseUnit && !sameUnit(form.doseUnit, form.unit ?? '') ? (
          <View style={{ gap: 4 }}>
            <Field label={tcs.strength(form.doseUnit)} value={form.strength} onChangeText={set('strength')} keyboardType="decimal-pad" placeholder="1000" style={{ maxWidth: 220 }} />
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
            <Field label={tit.time} value={form.newTime} onChangeText={set('newTime')} placeholder="08:00" keyboardType="numbers-and-punctuation" onSubmitEditing={addTime} style={{ maxWidth: 140 }} />
            <Button compact variant="soft" icon="add" label={tit.addTime} onPress={addTime} disabled={!normTime(form.newTime ?? '')} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <Field label={tit.everyN} value={form.everyDays} onChangeText={set('everyDays')} keyboardType="number-pad" placeholder="1" />
          <DateField label={tit.endDate} value={form.endDate ?? ''} onChange={set('endDate')} />
        </View>
        <Field label={tit.prescriber} value={form.prescriber} onChangeText={set('prescriber')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-end' }}>
          <DateField label={tit.rxEnd} value={form.rxEnd ?? ''} onChange={set('rxEnd')} />
          <Field label={tit.rxLead} value={form.rxLeadDays} onChangeText={set('rxLeadDays')} keyboardType="number-pad" placeholder={String(DEFAULT_RX_LEAD_DAYS)} />
        </View>
        <Field label={tit.notes} value={form.notes} onChangeText={set('notes')} multiline />
        <Button variant="soft" icon="notifications-outline" label={tit.createReminders} onPress={onReminders} disabled={!times.length} />
        {remindersMsg ? <Muted>{remindersMsg}</Muted> : !times.length ? <Muted>{tit.noTimes}</Muted> : null}
        <Muted>{tit.disclaimer}</Muted>
      </View>
    );
  }
  return null;
}
