import { AmountField } from '@/components/AmountField';
import { amountOf, anyInvalid, RULES } from '@/lib/input';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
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
import { num as fmtNum, t, tappt, tcs, tName, tpush, tval } from '@/lib/i18n';
import { ALERT_AFTER, alertAfter, canAlert } from '@/lib/insist';
import { addDays, CHECK_IN, cycleDays, DEFAULT_DURATION_MIN, DOCTOLIB_BOOK_URL, DOCTOLIB_URL, hasAt, isOnce, isRoutine, parseTime, type Reminder } from '@/lib/reminders';
import { tin } from '@/lib/insistText';
import { tvi } from '@/lib/visitText';
import { Segments } from '@/components/GoalsBits';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { badDay, typeOf } from '@/lib/itemTypes';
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
    weeks: r?.everyWeeks ? String(r.everyWeeks) : r?.everyDays ? String(Math.max(1, Math.round(r.everyDays / 7))) : '',
    icon: r?.icon,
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
  const [weeks, setWeeks] = useState(start.weeks);
  const [armed, press] = useConfirm();
  const [visit, setVisit] = useState('');
  const dirty = useDirty(start, { title, who, day, time, duration, place, notes, link, weeks, icon }) || !!visit;
  const { leave, dialog } = useLeaveGuard(dirty);

  const timed = isDay(day) && parseTime(time) !== null;
  const timeOk = time.trim() === '' || parseTime(time) !== null;
  // Not booked yet: the last visit, if given, says when the next one is.
  const unbooked = !!r && !timedAt && !r.nextDue;
  const cycle = weeks !== start.weeks ? (amountOf(weeks, RULES.lead) || 0) * 7 : r ? cycleDays(r) : 0;
  const today = dayKey(new Date());
  const visitAhead = isDay(visit) && visit > today;
  const canSave = timeOk && !badDay(day) && !badDay(visit) && !visitAhead && !!title.trim() && !anyInvalid([duration, RULES.lead], [weeks, RULES.lead]);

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
      // Shown in weeks, but a year kept in days stays a year unless it is changed here.
      everyWeeks: weeks === start.weeks ? r?.everyWeeks : amountOf(weeks, RULES.lead) || undefined,
      icon,
      at,
      nextDue: isDay(day) ? day : undefined,
    };
    if (unbooked && isDay(visit)) {
      patch.lastDone = new Date(`${visit}T12:00:00`).toISOString();
      if (!patch.nextDue && cycle) patch.nextDue = addDays(visit, cycle);
    }
    if (r) update(r.id, patch);
    else add({ kind: 'appointment', enabled: true, ...patch } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <PageHeader title={r ? tappt.edit : tappt.add} onClose={() => leave(close)} right={r && <DiscussionButton kind="reminder" id={r.id} title={r.title} />} />

      {r ? <Button variant="soft" icon="help-circle-outline" label={tvi.title} onPress={() => router.push(`/visit?id=${r.id}` as Href)} /> : null}
      <Field label={tappt.kindLabel} value={title} onChangeText={setTitle} autoFocus={!r} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {tappt.kinds.map((k) => (
          <Chip key={k} label={k} on={title.trim() === k} onPress={() => setTitle(k)} />
        ))}
      </Row>
      <IconField value={icon} auto={reminderIcon({ kind: 'appointment' })} onChange={setIcon} />
      <Field label={tappt.practitioner} value={who} onChangeText={setWho} placeholder={tappt.practitionerPh} />

      {unbooked ? <DateField label={tdose.lastVisit} value={visit} onChange={setVisit} max={today} /> : null}
      {visitAhead ? <Muted style={{ fontSize: 13 }}>{tdose.future}</Muted> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={unbooked ? tdose.nextVisit : tappt.date} value={day} onChange={setDay} />
        <TimeField label={tappt.time} value={time} onChange={setTime} />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <AmountField label={tappt.duration} value={duration} onChangeText={setDuration} rule={RULES.lead} placeholder={String(DEFAULT_DURATION_MIN)} />
        <AmountField label={tappt.everyWeeks} value={weeks} onChangeText={setWeeks} rule={RULES.lead} placeholder="—" />
      </Row>
      <Muted style={{ fontSize: 13 }}>{tappt.everyWeeksHint}</Muted>
      {guest ? <NoRing /> : null}
      <Field label={tappt.place} value={place} onChangeText={setPlace} />
      <Field label={tappt.notes} value={notes} onChangeText={setNotes} multiline />
      <Field label={tappt.link} value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />

      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {!isDay(day) && <Button icon="calendar-outline" label={tappt.bookDoctolib} onPress={() => openUrl(DOCTOLIB_BOOK_URL)} />}
        <Button variant={isDay(day) ? 'soft' : 'outline'} icon="open-outline" label={tappt.openDoctolib} onPress={() => openUrl(DOCTOLIB_URL)} />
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
      <SaveBar onSave={save} disabled={!canSave || (!!r && !dirty)} />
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
    every: r?.everyDays ? String(r.everyDays) : '',
    next: onceAt ? dayKey(onceAt) : (r?.nextDue ?? (r ? '' : (day ?? dayKey(new Date())))),
    done: r?.lastDone && !r.time ? dayKey(r.lastDone) : '',
    stock: r?.kind === 'change' ? '' : (r?.itemId ?? ''),
    uses: r?.uses ? String(r.uses) : '',
    insist: !!r?.insist,
    alert: r?.alert ?? [],
    after: alertAfter(r ?? {}),
    icon: r?.icon,
  }));
  const [icon, setIcon] = useState(start.icon);
  const items = useStore((s) => s.items);
  const [title, setTitle] = useState(start.title);
  const [repeat, setRepeat] = useState(start.repeat);
  const [time, setTime] = useState(start.time);
  const [every, setEvery] = useState(start.every);
  const [next, setNext] = useState(start.next);
  const [done, setDone] = useState(start.done);
  const [armed, press] = useConfirm();
  const [stock, setStock] = useState(start.stock);
  const [uses, setUses] = useState(start.uses);
  const [insist, setInsist] = useState(start.insist);
  const [alert, setAlert] = useState(start.alert);
  const [after, setAfter] = useState(start.after);
  const dirty = useDirty(start, { title, repeat, time, every, next, done, stock, uses, insist, alert, after, icon });
  const { leave, dialog } = useLeaveGuard(dirty);
  const linked = items.find((i) => i.id === stock);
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
  const everyDays = amountOf(every, RULES.days);
  const timed = parseTime(time) !== null;
  const timeOk = (time.trim() === '' ? !needsTime : timed) && (repeat || isDay(next));
  // A date on screen that is refused holds Save back: the next one, and "done on" where it shows.
  const datesOk = !badDay(next) && !(repeat && !timed && everyDays && badDay(done));
  const numbersOk = !anyInvalid([repeat ? every : '', RULES.days], [kind === 'custom' && linked ? uses : '', RULES.dose]);
  const [h, m] = parseTime(time) ?? [0, 0];
  const at = !repeat && timed && isDay(next) ? new Date(`${next}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString() : undefined;

  // "Done on" sets the next date from the cycle; the next date stays editable.
  const today = dayKey(new Date());
  // Only while the field is on screen: a hidden date holds nothing back, and is not stored.
  const doneAhead = repeat && !timed && !!everyDays && isDay(done) && !badDay(done) && done > today;
  const onDone = (day: string) => {
    setDone(day);
    // A date that doesn't exist, or one to come, gives no next one.
    if (isDay(day) && !badDay(day) && day <= today && everyDays) setNext(addDays(day, everyDays));
  };

  const save = () => {
    if (!timeOk || doneAhead || !datesOk || !numbersOk || (!title.trim() && kind !== 'change')) return;
    const patch: Partial<Reminder> = repeat
      ? {
          title: title.trim(),
          at: undefined,
          time: timed ? time.trim().replace('h', ':').padStart(5, '0') : undefined,
          everyDays: timed ? (everyDays ?? 1) : everyDays,
          nextDue: isDay(next) ? next : timed ? undefined : r?.nextDue,
        }
      : // Once: on a day, at a time or for the whole day. Moved to another moment, it is due again.
        { title: title.trim(), at, time: undefined, everyDays: undefined, nextDue: next, ...(at !== r?.at || next !== r?.nextDue ? { enabled: true, later: undefined } : {}) };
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
    if (r) update(r.id, patch);
    else add({ kind, enabled: true, ...patch } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <PageHeader title={r ? t.editReminder : t.addReminder} onClose={() => leave(close)} right={r && <DiscussionButton kind="reminder" id={r.id} title={r.title} />} />

      <Field label={t.reminderTitle} value={title} onChangeText={setTitle} autoFocus={!r} onSubmitEditing={save} />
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
            <AmountField label={t.everyDaysLabel} value={every} onChangeText={setEvery} rule={RULES.days} whyWhole={tval.wholeDays} placeholder={timed ? '1' : '—'} onSubmitEditing={save} />
          </Row>
          {!needsTime && <Muted style={{ fontSize: 13 }}>{t.timeHint}</Muted>}
        </>
      )}

      {repeat && !timed && (
        <Row style={{ flexWrap: 'wrap', gap: space.md }}>
          {everyDays ? <DateField label={t.doneOn} value={done} onChange={onDone} max={today} /> : null}
          <DateField label={t.nextDueLabel} value={next} onChange={setNext} />
        </Row>
      )}
      {doneAhead ? <Muted style={{ fontSize: 13 }}>{tdose.future}</Muted> : null}
      {repeat && timed && <DateField label={t.nextDueLabel} value={next} onChange={setNext} />}
      {timed || guest ? <PushPrompt text={tpush.offReminder} /> : null}
      {timed && kind !== 'change' && r?.preset !== CHECK_IN && (
        <InsistFields kind={kind} canTell={canAlert({ kind, time: repeat ? time : undefined, at, preset: r?.preset })} insist={insist} onInsist={setInsist} alert={alert} onAlert={setAlert} after={after} onAfter={setAfter} />
      )}

      {kind === 'custom' && items.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{tcs.stock}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Chip label={tcs.noItem} on={!stock} onPress={() => pick('')} />
            {items.map((i) => (
              <Chip key={i.id} label={tName(i.name)} on={stock === i.id} onPress={() => pick(i.id)} />
            ))}
          </Row>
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
      <SaveBar onSave={save} disabled={!timeOk || doneAhead || !datesOk || !numbersOk || (!title.trim() && kind !== 'change') || (!!r && !dirty)} />
      {dialog}
    </Screen>
  );
}
