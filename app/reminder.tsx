import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField } from '@/components/Reminders';
import { Button, Field, Muted, Row, Screen, Title } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayKey } from '@/lib/diabetes';
import { t } from '@/lib/i18n';
import { addDays, parseTime, type Reminder } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';

const close = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function ReminderScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useReminders((s) => s.reminders.find((r) => r.id === id));
  return <Form key={existing?.id ?? 'new'} r={existing} />;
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
        <Button variant="ghost" icon="close" accessibilityLabel="close" onPress={close} />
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
