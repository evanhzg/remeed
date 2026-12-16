import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DiscussionRow } from '@/components/CircleDiscussion';
import { Chip } from '@/components/diabetes';
import { DateField, openUrl, TimeField } from '@/components/Reminders';
import { Button, Field, Muted, Row, Screen, Title } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayKey } from '@/lib/diabetes';
import { t, tappt } from '@/lib/i18n';
import { addDays, DEFAULT_DURATION_MIN, DOCTOLIB_BOOK_URL, DOCTOLIB_URL, hasAt, parseTime, type Reminder } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';

const close = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function ReminderScreen() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const existing = useReminders((s) => s.reminders.find((r) => r.id === id));
  if ((existing ?? { kind }).kind === 'appointment') return <AppointmentForm key={existing?.id ?? 'new'} r={existing} />;
  return <Form key={existing?.id ?? 'new'} r={existing} />;
}

const clockOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const toInt = (s: string) => Math.round(parseFloat(s.replace(',', '.'))) || undefined;

/** An appointment: kind of visit, who, when (date + time), how long, where, and a way to Doctolib. */
function AppointmentForm({ r }: { r?: Reminder }) {
  const { add, update, remove } = useReminders.getState();
  const timedAt = r && hasAt(r) ? r.at! : undefined;
  const [title, setTitle] = useState(r?.title ?? '');
  const [who, setWho] = useState(r?.practitioner ?? '');
  const [day, setDay] = useState(timedAt ? dayKey(new Date(timedAt)) : (r?.nextDue ?? ''));
  const [time, setTime] = useState(timedAt ? clockOf(timedAt) : '');
  const [duration, setDuration] = useState(r?.durationMin ? String(r.durationMin) : '');
  const [place, setPlace] = useState(r?.place ?? '');
  const [notes, setNotes] = useState(r?.notes ?? '');
  const [link, setLink] = useState(r?.link ?? '');
  const [weeks, setWeeks] = useState(r?.everyWeeks ? String(r.everyWeeks) : r?.everyDays ? String(Math.max(1, Math.round(r.everyDays / 7))) : '');
  const [armed, setArmed] = useState(false);

  const timed = isDay(day) && parseTime(time) !== null;
  const timeOk = time.trim() === '' || parseTime(time) !== null;
  const canSave = timeOk && !!title.trim();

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
      durationMin: toInt(duration),
      everyWeeks: toInt(weeks),
      at,
      nextDue: isDay(day) ? day : undefined,
    };
    if (r) update(r.id, patch);
    else add({ kind: 'appointment', enabled: true, ...patch } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button variant="ghost" icon="close" accessibilityLabel={t.close} onPress={close} />
        <Button label={t.save} onPress={save} disabled={!canSave} />
      </Row>
      <Title>{r ? tappt.edit : tappt.add}</Title>

      <Field label={tappt.kindLabel} value={title} onChangeText={setTitle} autoFocus={!r} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {tappt.kinds.map((k) => (
          <Chip key={k} label={k} on={title.trim() === k} onPress={() => setTitle(k)} />
        ))}
      </Row>
      <Field label={tappt.practitioner} value={who} onChangeText={setWho} placeholder={tappt.practitionerPh} />

      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={tappt.date} value={day} onChange={setDay} />
        <TimeField label={tappt.time} value={time} onChange={setTime} />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <Field label={tappt.duration} value={duration} onChangeText={setDuration} inputMode="numeric" placeholder={String(DEFAULT_DURATION_MIN)} />
        <Field label={tappt.everyWeeks} value={weeks} onChangeText={setWeeks} inputMode="numeric" placeholder="—" />
      </Row>
      <Muted style={{ fontSize: 13 }}>{tappt.everyWeeksHint}</Muted>
      <Field label={tappt.place} value={place} onChangeText={setPlace} />
      <Field label={tappt.notes} value={notes} onChangeText={setNotes} multiline />
      <Field label={tappt.link} value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />

      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {!isDay(day) && <Button icon="calendar-outline" label={tappt.bookDoctolib} onPress={() => openUrl(DOCTOLIB_BOOK_URL)} />}
        <Button variant={isDay(day) ? 'soft' : 'outline'} icon="open-outline" label={tappt.openDoctolib} onPress={() => openUrl(DOCTOLIB_URL)} />
        {link.trim().startsWith('http') && <Button variant="ghost" icon="link-outline" label={tappt.link} onPress={() => openUrl(link.trim())} />}
      </Row>
      <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>
      {r && <DiscussionRow kind="reminder" id={r.id} title={r.title} />}

      {r && (
        <Button
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : t.delete}
          onPress={() => {
            if (!armed) return setArmed(true);
            remove(r.id);
            close();
          }}
        />
      )}
    </Screen>
  );
}

function Form({ r }: { r?: Reminder }) {
  const { add, update, remove } = useReminders.getState();
  const kind = r?.kind ?? 'custom';
  const needsTime = kind === 'basal' || kind === 'check';
  const [title, setTitle] = useState(r?.title ?? '');
  const [time, setTime] = useState(r?.time ?? '');
  const [every, setEvery] = useState(r?.everyDays ? String(r.everyDays) : '');
  const [next, setNext] = useState(r?.nextDue ?? (r ? '' : dayKey(new Date())));
  const [done, setDone] = useState(r?.lastDone && !r.time ? dayKey(r.lastDone) : '');
  const [armed, setArmed] = useState(false);

  const everyDays = Math.round(parseFloat(every.replace(',', '.'))) || undefined;
  const timed = parseTime(time) !== null;
  const timeOk = time.trim() === '' ? !needsTime : timed;

  // "Done on" sets the next date from the cycle; the next date stays editable.
  const onDone = (day: string) => {
    setDone(day);
    if (isDay(day) && everyDays) setNext(addDays(day, everyDays));
  };

  const save = () => {
    if (!timeOk || (!title.trim() && kind !== 'change')) return;
    const patch: Partial<Reminder> = {
      title: title.trim(),
      time: timed ? time.trim().replace('h', ':').padStart(5, '0') : undefined,
      everyDays: timed ? (everyDays ?? 1) : everyDays,
      nextDue: isDay(next) ? next : timed ? undefined : r?.nextDue,
    };
    if (isDay(done)) patch.lastDone = new Date(`${done}T12:00:00`).toISOString();
    if (r) update(r.id, patch);
    else add({ kind, enabled: true, ...patch } as Omit<Reminder, 'id'>);
    close();
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button variant="ghost" icon="close" accessibilityLabel={t.close} onPress={close} />
        <Button label={t.save} onPress={save} disabled={!timeOk} />
      </Row>
      <Title>{r ? t.editReminder : t.addReminder}</Title>

      <Field label={t.reminderTitle} value={title} onChangeText={setTitle} autoFocus={!r} onSubmitEditing={save} />
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <Field
          label={t.timeLabel}
          value={time}
          onChangeText={setTime}
          placeholder={needsTime ? '21:00' : '—'}
          keyboardType="numbers-and-punctuation"
          onSubmitEditing={save}
        />
        <Field label={t.everyDaysLabel} value={every} onChangeText={setEvery} inputMode="numeric" placeholder={timed ? '1' : '—'} onSubmitEditing={save} />
      </Row>
      {!needsTime && <Muted style={{ fontSize: 13 }}>{t.timeHint}</Muted>}

      {!timed && (
        <Row style={{ flexWrap: 'wrap', gap: space.md }}>
          {everyDays ? <DateField label={t.doneOn} value={done} onChange={onDone} /> : null}
          <DateField label={t.nextDueLabel} value={next} onChange={setNext} />
        </Row>
      )}
      {timed && <DateField label={t.nextDueLabel} value={next} onChange={setNext} />}

      {kind === 'appointment' && <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>}
      {r && <DiscussionRow kind="reminder" id={r.id} title={r.title} />}

      {r && (
        <Button
          variant="danger"
          icon="trash-outline"
          label={armed ? t.confirmDelete : t.delete}
          onPress={() => {
            if (!armed) return setArmed(true);
            remove(r.id);
            close();
          }}
        />
      )}
    </Screen>
  );
}
