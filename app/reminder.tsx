import { AmountField } from '@/components/AmountField';
import { usePeople } from '@/lib/peopleStore';
import { newTag } from '@/lib/showForStore';
import { amountOf, anyInvalid, RULES } from '@/lib/input';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { Chip } from '@/components/diabetes';
import { DateField } from '@/components/DateField';
import { openUrl, reminderIcon, ReminderMore, TimeField } from '@/components/Reminders';
import { View } from 'react-native';
import { InsistFields } from '@/components/InsistFields';
import { NoRing, PushPrompt } from '@/components/PushPrompt';
import { IconField } from '@/components/ItemIcon';
import { Button, Eyebrow, Field, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard } from '@/components/ui';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { dayKey } from '@/lib/diabetes';
import { tdose } from '@/lib/doseText';
import { intakeUses } from '@/lib/consume';
import { isFr, num as fmtNum, t, tappt, tcs, tName, tpush, tval, showTime } from '@/lib/i18n';
import { ALERT_AFTER, alertAfter, canAlert } from '@/lib/insist';
import { addDays, addMonthsTo, CHECK_IN, cycleDays, DEFAULT_DURATION_MIN, DOCTOLIB_BOOK_URL, DOCTOLIB_URL, gridDay, hasAt, isOnce, isRoutine, MONTH_DAYS, parseTime, type Reminder, startOfDay, weekdaysOf } from '@/lib/reminders';
import { tin } from '@/lib/insistText';
import { tvi } from '@/lib/visitText';
import { Segments } from '@/components/GoalsBits';
import { useReminders } from '@/lib/remindersStore';
import { useCare } from '@/lib/careStore';
import { apptKinds, petKinds } from '@/lib/specialists';
import { ForRow, NamePill } from '@/components/People';
import { livePeople, type Tag } from '@/lib/people';
import { useStore } from '@/lib/store';
import { badDay, normTime, typeOf } from '@/lib/itemTypes';
import { listDate } from '@/lib/dates';
import { tplan } from '@/lib/planText';
import type { Item } from '@/lib/predict';
import { weekdayName } from '@/components/Reminders';
import { useConfirm } from '@/lib/useConfirm';

const close = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function ReminderScreen() {
  // `day`: a new one on that day (from the calendar).
  const { id, kind, day } = useLocalSearchParams<{ id?: string; kind?: string; day?: string }>();
  const on = !id && day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
  const existing = useReminders((s) => s.reminders.find((r) => r.id === id));
  if ((existing ?? { kind }).kind === 'appointment') return <AppointmentForm key={existing?.id ?? 'new'} r={existing} day={on} />;
  return <Form key={existing?.id ?? 'new'} r={existing} day={on} />;
}

const clockOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

type Unit = 'days' | 'weeks' | 'months' | 'years' | 'weekdays';
const pad = (n: number) => String(n).padStart(2, '0');
/** The moment of a day and a time, local. */
const momentOf = (day: string, [h, m]: [number, number]) => new Date(`${day}T${pad(h)}:${pad(m)}:00`).toISOString();
/** About as many days as these months: what an older version of the app repeats by. */
const daysFor = (months: number) => (months % 12 === 0 ? (months / 12) * 365 : Math.round(months * MONTH_DAYS));
/** A year nobody means: a slip of the date picker. */
const farDay = (day: string) => isDay(day) && (Number(day.slice(0, 4)) < 2000 || Number(day.slice(0, 4)) > new Date().getFullYear() + 50);

/**
 * A date gone by is saved only once it is meant: said under the fields, with a way to the next day
 * when it is just today's time that has passed. `moment`: what is about to be saved, null when
 * nothing changed. `ok` holds Save back until then.
 */
function usePastDate(moment: { day: string; time: [number, number] | null } | null) {
  const [kept, setKept] = useState('');
  const now = Date.now();
  const today = dayKey(new Date(now));
  const at = moment?.time ? Date.parse(momentOf(moment.day, moment.time)) : null;
  const past = !!moment && isDay(moment.day) && !badDay(moment.day) && !farDay(moment.day) && (moment.day < today || (at !== null && at <= now));
  const key = past ? `${moment!.day} ${moment!.time?.join(':') ?? ''}` : '';
  const laterToday = past && moment!.day === today && moment!.time ? `${pad(moment!.time[0])}:${pad(moment!.time[1])}` : null;
  return {
    ok: !past || kept === key,
    notice: (setDay: (day: string) => void) =>
      past && kept !== key ? (
        <View testID="past-date" role="alert" style={{ gap: space.sm }}>
          <Muted>{laterToday ? tplan.pastToday(laterToday) : tplan.pastDate(listDate(startOfDay(moment!.day), now, true))}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {laterToday ? <Button compact icon="arrow-forward" label={tplan.tomorrowAt(laterToday)} onPress={() => setDay(addDays(today, 1))} /> : null}
            <Button compact variant="soft" label={tplan.keepDate} onPress={() => setKept(key)} />
          </Row>
        </View>
      ) : null,
  };
}

/** An appointment: kind of visit, who, when (date + time), how long, where, and a way to Doctolib. */
function AppointmentForm({ r, day: onDay }: { r?: Reminder; day?: string }) {
  const guest = !useSignedIn();
  const { add, update, remove } = useReminders.getState();
  const timedAt = r && hasAt(r) ? r.at! : undefined;
  const [start] = useState(() => ({
    title: r?.title ?? '',
    who: r?.practitioner ?? '',
    day: timedAt ? dayKey(new Date(timedAt)) : (r?.nextDue ?? onDay ?? ''),
    time: timedAt ? clockOf(timedAt) : '',
    duration: r?.durationMin ? String(r.durationMin) : '',
    place: r?.place ?? '',
    notes: r?.notes ?? '',
    link: r?.link ?? '',
    ...apptCycle(r),
    personal: !!r?.personal,
    icon: r?.icon,
    for: (r ? r.for : newTag())?.id ?? '',
  }));
  const [icon, setIcon] = useState(start.icon);
  const [title, setTitle] = useState(start.title);
  const [who, setWho] = useState(start.who);
  const [day, setDay] = useState(start.day);
  const [time, setTime] = useState(start.time);
  const [duration, setDuration] = useState(start.duration);
  const [place, setPlace] = useState(start.place);
  const [notes, setNotes] = useState(start.notes);
  const [link, setLink] = useState(start.link);
  const [every, setEvery] = useState(start.every);
  const [unit, setUnit] = useState(start.unit);
  const [personal, setPersonal] = useState(start.personal);
  // A new one is for the person shown on the switch, if any.
  const [forTag, setFor] = useState<Tag | undefined>(() => (r ? r.for : newTag()));
  const [armed, press] = useConfirm();
  const [visit, setVisit] = useState('');
  const conditions = useCare((s) => s.care?.conditions);
  // For a pet: the vet's visits, and no Doctolib. For someone looked after: their own conditions' specialists.
  const people = usePeople((s) => s.people);
  const person = livePeople(people).find((p) => p.id === forTag?.id);
  const pet = person?.kind === 'pet';
  const kinds = useMemo(() => (pet ? petKinds(isFr) : apptKinds(tappt.kinds, person ? person.conditions : conditions, isFr)), [pet, person, conditions]);
  const dirty = useDirty(start, { title, who, day, time, duration, place, notes, link, every, unit, personal, icon, for: forTag?.id ?? '' }) || !!visit;
  const { leave, dialog } = useLeaveGuard(dirty);

  const timed = isDay(day) && parseTime(time) !== null;
  const timeOk = time.trim() === '' || parseTime(time) !== null;
  // Not booked yet: the last visit, if given, says when the next one is.
  const unbooked = !!r && !timedAt && !r.nextDue;
  const changedCycle = every !== start.every || unit !== start.unit;
  const n = amountOf(every, RULES.lead) || 0;
  const months = unit === 'months' ? n : unit === 'years' ? n * 12 : 0;
  const cycle = changedCycle ? (months ? daysFor(months) : n * 7) : r ? cycleDays(r) : 0;
  const today = dayKey(new Date());
  const visitAhead = isDay(visit) && visit > today;
  const past = usePastDate(day !== start.day || time !== start.time ? { day, time: parseTime(time) } : null);
  const canSave = timeOk && past.ok && !badDay(day) && !farDay(day) && !badDay(visit) && !farDay(visit) && !visitAhead && !!title.trim() && !anyInvalid([duration, RULES.lead], [every, RULES.lead]);

  const save = () => {
    if (!canSave) return;
    const [h, m] = parseTime(time) ?? [0, 0];
    const at = timed ? new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString() : undefined;
    const patch: Partial<Reminder> = {
      title: title.trim(),
      practitioner: who.trim() || undefined,
      place: place.trim() || undefined,
      notes: notes.trim() || undefined,
      link: link.trim() || undefined,
      durationMin: amountOf(duration, RULES.lead) || undefined,
      personal: personal || undefined,
      for: forTag,
      // What isn't changed stays as it was saved.
      ...(changedCycle ? { everyWeeks: months ? undefined : n || undefined, everyMonths: months || undefined, everyDays: months ? daysFor(months) : undefined } : {}),
      // A monthly one keeps the day of the month chosen here.
      ...((changedCycle ? months : r?.everyMonths) && (changedCycle || day !== start.day) ? { monthDay: isDay(day) ? Number(day.slice(8)) : undefined } : {}),
      icon,
      at,
      nextDue: isDay(day) ? day : undefined,
    };
    if (unbooked && isDay(visit)) {
      patch.lastDone = new Date(`${visit}T12:00:00`).toISOString();
      const by = changedCycle ? months : (r?.everyMonths ?? 0);
      if (!patch.nextDue && cycle) patch.nextDue = by ? addMonthsTo(visit, by) : addDays(visit, cycle);
    }
    if (r) update(r.id, patch);
    else add({ kind: 'appointment', enabled: true, ...patch } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <PageHeader title={r ? tappt.edit : tappt.add} guarded onClose={() => leave(close)} right={r && <DiscussionButton kind="reminder" id={r.id} title={r.title} />} />

      {r && !personal ? <Button variant="soft" icon="help-circle-outline" label={tvi.title} onPress={() => router.push(`/visit?id=${r.id}` as Href)} /> : null}
      <Field label={tappt.kindLabel} value={title} onChangeText={setTitle} autoFocus={!r} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {kinds.map((k) => (
          <Chip key={k} label={k} on={title.trim() === k} onPress={() => setTitle(k)} />
        ))}
      </Row>
      <Eyebrow>{tplan.apptFor}</Eyebrow>
      <Segments options={[{ key: 'health', label: tplan.forHealth }, { key: 'other', label: tplan.forOther }]} value={personal ? 'other' : 'health'} onChange={(k) => setPersonal(k === 'other')} />
      <ForRow value={forTag} onChange={setFor} />
      <IconField value={icon} auto={reminderIcon({ kind: 'appointment' })} onChange={setIcon} />
      <Field label={tappt.practitioner} value={who} onChangeText={setWho} placeholder={tappt.practitionerPh} />

      {unbooked ? <DateField label={tdose.lastVisit} value={visit} onChange={setVisit} max={today} /> : null}
      {visitAhead ? <Muted style={{ fontSize: 13 }}>{tdose.future}</Muted> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={unbooked ? tdose.nextVisit : tappt.date} value={day} onChange={setDay} />
        <TimeField label={tappt.time} value={time} onChange={setTime} />
      </Row>
      {farDay(day) || farDay(visit) ? <Muted role="alert">{tplan.farDate}</Muted> : null}
      {past.notice(setDay)}
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <AmountField label={tappt.duration} value={duration} onChangeText={setDuration} rule={RULES.lead} placeholder={String(DEFAULT_DURATION_MIN)} />
        <AmountField label={tplan.apptEvery[unit]} value={every} onChangeText={setEvery} rule={RULES.lead} placeholder="—" />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {(['weeks', 'months', 'years'] as const).map((u) => (
          <Chip key={u} label={tplan.units[u]} on={unit === u} onPress={() => setUnit(u)} />
        ))}
      </Row>
      <Muted style={{ fontSize: 13 }}>{tappt.everyWeeksHint}</Muted>
      {guest ? <NoRing /> : null}
      <Field label={tappt.place} value={place} onChangeText={setPlace} />
      <Field label={tappt.notes} value={notes} onChangeText={setNotes} multiline />
      <Field label={tappt.link} value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />

      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {!isDay(day) && !pet && <Button icon="calendar-outline" label={tappt.bookDoctolib} onPress={() => openUrl(DOCTOLIB_BOOK_URL)} />}
        {pet ? null : <Button variant={isDay(day) ? 'soft' : 'outline'} icon="open-outline" label={tappt.openDoctolib} onPress={() => openUrl(DOCTOLIB_URL)} />}
        {link.trim().startsWith('http') && <Button variant="ghost" icon="link-outline" label={tappt.link} onPress={() => openUrl(link.trim())} />}
      </Row>
      <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>

      {r ? <ReminderMore id={r.id} /> : null}
      {r && (
        <Button
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : t.delete}
          onPress={() =>
            press(() => {
              remove(r.id);
              close();
            })
          }
        />
      )}
      <SaveBar onSave={save} disabled={!canSave || (!!r && !dirty)} why={canSave ? undefined : !title.trim() ? tval.missing([tappt.kindLabel]) : tval.fixRed} />
      {dialog}
    </Screen>
  );
}

function Form({ r, day }: { r?: Reminder; day?: string }) {
  const guest = !useSignedIn();
  const { add, update, remove } = useReminders.getState();
  const kind = r?.kind ?? 'custom';
  const needsTime = kind === 'basal' || kind === 'check';
  // Only a reminder of one's own can be once; it starts that way, a dose or a check repeats.
  const canOnce = kind === 'custom' && r?.preset !== CHECK_IN;
  const onceAt = r && isOnce(r) ? new Date(r.at!) : null;
  const [start] = useState(() => ({
    title: r?.title ?? '',
    repeat: !canOnce || (!!r && !onceAt && (isRoutine(r) || cycleDays(r) > 0)),
    time: onceAt ? onceAt.toTimeString().slice(0, 5) : (r?.time ?? ''),
    ...repeatCycle(r),
    weekdays: r ? weekdaysOf(r) : [],
    next: onceAt ? dayKey(onceAt) : (r?.nextDue ?? (r ? '' : (day ?? dayKey(new Date())))),
    done: r?.lastDone && !r.time ? dayKey(r.lastDone) : '',
    stock: r?.kind === 'change' ? '' : (r?.itemId ?? ''),
    uses: r?.uses ? String(r.uses) : '',
    insist: !!r?.insist,
    alert: r?.alert ?? [],
    after: alertAfter(r ?? {}),
    icon: r?.icon,
    for: (r ? r.for : newTag())?.id ?? '',
  }));
  const [icon, setIcon] = useState(start.icon);
  const items = useStore((s) => s.items);
  const [title, setTitle] = useState(start.title);
  const [repeat, setRepeat] = useState(start.repeat);
  const [time, setTime] = useState(start.time);
  const [every, setEvery] = useState(start.every);
  const [unit, setUnit] = useState<Unit>(start.unit);
  const [weekdays, setWeekdays] = useState<number[]>(start.weekdays);
  // Several times a day, for a new one: each becomes a reminder of its own.
  const [times, setTimes] = useState<string[]>([]);
  const [next, setNext] = useState(start.next);
  const [done, setDone] = useState(start.done);
  const [armed, press] = useConfirm();
  const [stock, setStock] = useState(start.stock);
  const [uses, setUses] = useState(start.uses);
  const [insist, setInsist] = useState(start.insist);
  const [alert, setAlert] = useState(start.alert);
  const [after, setAfter] = useState(start.after);
  // A new one is for the person shown on the switch, if any.
  const [forTag, setFor] = useState<Tag | undefined>(() => (r ? r.for : newTag()));
  const dirty = useDirty({ ...start, times: [] as string[] }, { title, repeat, time, times, every, unit, weekdays, next, done, stock, uses, insist, alert, after, icon, for: forTag?.id ?? '' });
  const { leave, dialog } = useLeaveGuard(dirty);
  const linked = items.find((i) => i.id === stock);
  const forOfItem = kind === 'change' ? items.find((i) => i.id === r?.itemId)?.for : linked?.for;
  const usesN = amountOf(uses, RULES.dose);
  const pick = (id: string) => {
    setStock(id);
    const item = items.find((i) => i.id === id);
    // A medication brings its dose, in stock units; else 1.
    if (item) setUses(String(intakeUses(item.details ?? {}, item.unit).uses));
    else setUses('');
  };
  const approx = !!linked && typeOf(linked) === 'medication' && !intakeUses(linked.details ?? {}, linked.unit).exact;

  // Only what is on screen can hold Save back.
  const byDay = unit === 'weekdays';
  // As typed, in its unit; then what that makes in days or months.
  // Weeks, months or years left empty mean one of them, never every day.
  const n = byDay ? undefined : unit !== 'days' && !every.trim() ? 1 : amountOf(every, RULES.days);
  const months = n && unit === 'months' ? n : n && unit === 'years' ? n * 12 : 0;
  const everyDays = byDay ? 1 : months ? daysFor(months) : n && unit === 'weeks' ? n * 7 : n;
  const picked = byDay ? weekdaysOf({ weekdays }) : [];
  const cycles = !!everyDays && (!byDay || weekdays.length > 0);
  // The first day after `from` of this repeat.
  const nextAfter = (from: string) =>
    months ? addMonthsTo(from, months) : picked.length ? dayKey(new Date(gridDay({ weekdays: picked }, startOfDay(from), startOfDay(addDays(from, 1))))) : addDays(from, everyDays!);
  const timed = parseTime(time) !== null || (repeat && times.length > 0);
  const allTimes = repeat ? [...new Set([...times, ...(parseTime(time) ? [normTime(time)!] : [])])].sort() : [];
  const timeOk = (time.trim() === '' ? !needsTime || times.length > 0 : parseTime(time) !== null) && (repeat || isDay(next));
  // A date on screen that is refused holds Save back: the next one, and "done on" where it shows.
  const datesOk = !badDay(next) && !farDay(next) && !(repeat && !timed && cycles && (badDay(done) || farDay(done)));
  const numbersOk = !anyInvalid([repeat && !byDay ? every : '', RULES.days], [kind === 'custom' && linked ? uses : '', RULES.dose]) && !(repeat && byDay && !weekdays.length);
  // A time of a routine that passed today only means it starts tomorrow: no question.
  const past = usePastDate((!repeat || !timed) && (next !== start.next || time !== start.time) ? { day: next, time: repeat ? null : parseTime(time) } : null);
  const [h, m] = parseTime(time) ?? [0, 0];
  const at = !repeat && timed && isDay(next) ? new Date(`${next}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString() : undefined;

  // "Done on" sets the next date from the cycle; the next date stays editable.
  const today = dayKey(new Date());
  // Only while the field is on screen: a hidden date holds nothing back, and is not stored.
  const doneAhead = repeat && !timed && cycles && isDay(done) && !badDay(done) && done > today;
  const onDone = (day: string) => {
    setDone(day);
    // A date that doesn't exist, or one to come, gives no next one.
    if (isDay(day) && !badDay(day) && !farDay(day) && day <= today && cycles) setNext(nextAfter(day));
  };

  // What the greyed button waits for: the empty fields by name, else the one in red.
  const lacking = [
    !title.trim() && kind !== 'change' && t.reminderTitle,
    !time.trim() && needsTime && !times.length && t.timeLabel,
    !repeat && !isDay(next) && tin.onDay,
  ].filter((x): x is string => !!x);
  const why = lacking.length ? tval.missing(lacking) : !timeOk || doneAhead || !datesOk || !numbersOk ? tval.fixRed : undefined;

  const save = () => {
    if (!timeOk || !past.ok || doneAhead || !datesOk || !numbersOk || (!title.trim() && kind !== 'change')) return;
    // By the month, it needs a first day to keep.
    const first = isDay(next) ? next : months ? today : undefined;
    // Nobody chose this date: a new one left as it was offered, or days of the week chosen anew. A date
    // picked in the field or on the calendar stays, chosen day or not.
    const offered = next === start.next && (r ? String(picked) !== String(start.weekdays) : !day);
    const patch: Partial<Reminder> = repeat
      ? {
          title: title.trim(),
          at: undefined,
          time: allTimes[0],
          everyDays: timed ? (everyDays ?? 1) : everyDays,
          weekdays: picked.length ? picked : undefined,
          everyMonths: months || undefined,
          monthDay: months && first ? (months === r?.everyMonths && first === r?.nextDue && r.monthDay ? r.monthDay : Number(first.slice(8))) : undefined,
          // On chosen days and without a time, the date itself is what is due: an offered one moves to the first chosen.
          nextDue: picked.length && !timed && (offered || !first) ? dayKey(new Date(gridDay({ weekdays: picked }, startOfDay(first ?? today), startOfDay(first ?? today)))) : (first ?? (timed ? undefined : r?.nextDue)),
        }
      : // Once: on a day, at a time or for the whole day. Moved to another moment, it is due again.
        { title: title.trim(), at, time: undefined, everyDays: undefined, weekdays: undefined, everyMonths: undefined, monthDay: undefined, nextDue: next, ...(at !== r?.at || next !== r?.nextDue ? { enabled: true, later: undefined } : {}) };
    const insists = timed && insist && kind !== 'change';
    patch.icon = icon;
    patch.insist = insists || undefined;
    patch.alert = insists && alert.length ? alert : undefined;
    patch.alertAfter = patch.alert && after !== ALERT_AFTER ? after : undefined;
    if (isDay(done) && !badDay(done) && done <= today) patch.lastDone = new Date(`${done}T12:00:00`).toISOString();
    if (kind !== 'change') {
      patch.itemId = linked ? linked.id : undefined;
      patch.uses = linked ? (usesN ?? 1) : undefined;
    }
    // Taken from a stock item, it is for whomever the item is for.
    patch.for = linked || kind === 'change' ? undefined : forTag;
    if (r) update(r.id, patch);
    else for (const each of repeat && allTimes.length ? allTimes : [patch.time]) add({ kind, enabled: true, ...patch, time: each } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <PageHeader title={r ? t.editReminder : t.addReminder} guarded onClose={() => leave(close)} right={r && <DiscussionButton kind="reminder" id={r.id} title={r.title} />} />

      <Field label={t.reminderTitle} value={title} onChangeText={setTitle} autoFocus={!r} onSubmitEditing={save} />
      {linked || kind === 'change' ? (forOfItem ? <NamePill tag={forOfItem} /> : null) : <ForRow value={forTag} onChange={setFor} />}
      <IconField value={icon} auto={reminderIcon({ kind, itemId: r?.itemId })} onChange={setIcon} />
      {canOnce && (
        <Segments options={[{ key: 'once', label: tin.once }, { key: 'repeat', label: tin.repeat }]} value={repeat ? 'repeat' : 'once'} onChange={(k) => setRepeat(k === 'repeat')} />
      )}
      {!repeat ? (
        <>
          <Row style={{ flexWrap: 'wrap', gap: space.md }}>
            <DateField label={tin.onDay} value={next} onChange={setNext} />
            <TimeField label={t.timeLabel} value={time} onChange={setTime} onSubmitEditing={save} />
          </Row>
          <Muted style={{ fontSize: 13 }}>{tin.onceHint}</Muted>
        </>
      ) : (
        <>
          <Row style={{ flexWrap: 'wrap', gap: space.md }}>
            <TimeField label={t.timeLabel} value={time} onChange={setTime} onSubmitEditing={save} />
            {byDay ? null : <AmountField label={tplan.everyUnit[unit as Exclude<Unit, 'weekdays'>]} value={every} onChangeText={setEvery} rule={RULES.days} whyWhole={tval.wholeDays} placeholder={timed || unit !== 'days' ? '1' : '—'} onSubmitEditing={save} />}
          </Row>
          {!r && kind === 'custom' ? (
            <View style={{ gap: space.sm }}>
              {times.length > 0 && (
                <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
                  {times.map((hm) => (
                    <Chip key={hm} label={`${showTime(hm)}  ✕`} accessibilityLabel={tplan.removeTime(showTime(hm))} on onPress={() => setTimes(times.filter((x) => x !== hm))} />
                  ))}
                </Row>
              )}
              <Button
                compact
                variant="ghost"
                icon="add"
                label={tplan.addTime}
                disabled={!parseTime(time)}
                style={{ alignSelf: 'flex-start' }}
                onPress={() => {
                  setTimes([...new Set([...times, normTime(time)!])].sort());
                  setTime('');
                }}
              />
              {times.length > 0 ? <Muted style={{ fontSize: 13 }}>{tplan.timesHint}</Muted> : null}
            </View>
          ) : null}
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {(['days', 'weeks', 'months', 'years', 'weekdays'] as const).map((u) => (
              <Chip key={u} label={tplan.units[u]} on={unit === u} onPress={() => setUnit(u)} />
            ))}
          </Row>
          {byDay ? (
            <Row testID="weekdays" style={{ flexWrap: 'wrap', gap: space.sm }}>
              {/* Monday first. */}
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <Chip key={d} label={weekdayName(d)} on={weekdays.includes(d)} onPress={() => setWeekdays(weekdays.includes(d) ? weekdays.filter((x) => x !== d) : [...weekdays, d])} />
              ))}
            </Row>
          ) : null}
          {byDay && !weekdays.length ? <Muted style={{ fontSize: 13 }}>{tplan.weekdayMissing}</Muted> : null}
          {!needsTime && <Muted style={{ fontSize: 13 }}>{t.timeHint}</Muted>}
        </>
      )}

      {repeat && !timed && (
        <Row style={{ flexWrap: 'wrap', gap: space.md }}>
          {cycles ? <DateField label={t.doneOn} value={done} onChange={onDone} max={today} /> : null}
          <DateField label={t.nextDueLabel} value={next} onChange={setNext} />
        </Row>
      )}
      {doneAhead ? <Muted style={{ fontSize: 13 }}>{tdose.future}</Muted> : null}
      {repeat && timed && <DateField label={t.nextDueLabel} value={next} onChange={setNext} />}
      {farDay(next) || farDay(done) ? <Muted role="alert">{tplan.farDate}</Muted> : null}
      {past.notice(setNext)}
      {timed || guest ? <PushPrompt text={tpush.offReminder} /> : null}
      {timed && kind !== 'change' && r?.preset !== CHECK_IN && (
        <InsistFields kind={kind} canTell={canAlert({ kind, time: repeat ? time : undefined, at, preset: r?.preset })} insist={insist} onInsist={setInsist} alert={alert} onAlert={setAlert} after={after} onAfter={setAfter} />
      )}

      {kind === 'custom' && items.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{tcs.stock}</Eyebrow>
          <StockPicker items={items} value={stock} onPick={pick} />
          {linked && (
            <>
              <Row>
                <AmountField label={tcs.usesEach(linked.unit)} value={uses} onChangeText={setUses} rule={RULES.dose} placeholder="1" />
              </Row>
              <Muted style={{ fontSize: 13 }}>{approx ? tcs.approx : tcs.stockHint}</Muted>
            </>
          )}
        </View>
      )}

      {kind === 'appointment' && <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>}

      {r ? <ReminderMore id={r.id} /> : null}
      {r && (
        <Button
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : t.delete}
          onPress={() =>
            press(() => {
              remove(r.id);
              close();
            })
          }
        />
      )}
      <SaveBar
        onSave={save}
        disabled={!timeOk || !past.ok || doneAhead || !datesOk || !numbersOk || (!title.trim() && kind !== 'change') || (!!r && !dirty)}
        why={why}
      />
      {dialog}
    </Screen>
  );
}

/** Above this many, the items are searched rather than all laid out. */
const ALL_CHIPS = 8;

function StockPicker({ items, value, onPick }: { items: Item[]; value: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const long = items.length > ALL_CHIPS;
  const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const found = items.filter((i) => plain(tName(i.name)).includes(plain(q.trim())));
  const shown = !long ? items : open ? found.slice(0, ALL_CHIPS) : items.filter((i) => i.id === value);
  const choose = (id: string) => {
    onPick(id);
    setOpen(false);
    setQ('');
  };
  return (
    <>
      {long && open ? <Field label={tplan.findItem} value={q} onChangeText={setQ} autoFocus inputMode="search" enterKeyHint="search" onSubmitEditing={() => found.length === 1 && choose(found[0].id)} /> : null}
      <Row testID="stock-picker" style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Chip label={tcs.noItem} on={!value} onPress={() => choose('')} />
        {shown.map((i) => (
          <Chip key={i.id} label={tName(i.name)} on={value === i.id} onPress={() => choose(i.id)} />
        ))}
      </Row>
      {long && open && !found.length ? <Muted>{tplan.noMatch}</Muted> : null}
      {long && !open ? <Button compact variant="soft" icon="search" label={tplan.linkItem} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} /> : null}
    </>
  );
}

/** How an appointment repeats, as the form asks it: weeks, months or years. A year kept in days reads as a year. */
function apptCycle(r?: Reminder): { every: string; unit: 'weeks' | 'months' | 'years' } {
  if (r?.everyMonths) return r.everyMonths % 12 === 0 ? { every: String(r.everyMonths / 12), unit: 'years' } : { every: String(r.everyMonths), unit: 'months' };
  if (r?.everyWeeks) return { every: String(r.everyWeeks), unit: 'weeks' };
  if (r?.everyDays && r.everyDays % 365 === 0) return { every: String(r.everyDays / 365), unit: 'years' };
  return { every: r?.everyDays ? String(Math.max(1, Math.round(r.everyDays / 7))) : '', unit: 'weeks' };
}

/** The same for a reminder. Saved in days, it stays in days: what is on screen is what was chosen. */
function repeatCycle(r?: Reminder): { every: string; unit: Unit } {
  if (r && weekdaysOf(r).length) return { every: '', unit: 'weekdays' };
  if (r?.everyMonths) return r.everyMonths % 12 === 0 ? { every: String(r.everyMonths / 12), unit: 'years' } : { every: String(r.everyMonths), unit: 'months' };
  return { every: r?.everyDays ? String(r.everyDays) : '', unit: 'days' };
}
