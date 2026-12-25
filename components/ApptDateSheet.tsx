// An appointment suggestion asks for one thing, its date: the next one, or the last one to count from.

import { useState } from 'react';
import { View } from 'react-native';
import { Segments, Sheet } from '@/components/GoalsBits';
import { DateField } from '@/components/DateField';
import { reminderRepeat, TimeField } from '@/components/Reminders';
import { Button, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayKey } from '@/lib/diabetes';
import { tdose } from '@/lib/doseText';
import { isFr, t } from '@/lib/i18n';
import { badDay } from '@/lib/itemTypes';
import { tplan } from '@/lib/planText';
import { addDays, addMonthsTo, cycleDays, parseTime, type Preset } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';

export function ApptDateSheet({ preset, onClose }: { preset: Preset | null; onClose: () => void }) {
  return (
    <Sheet open={!!preset} title={preset ? (isFr ? preset.title.fr : preset.title.en) : ''} onClose={onClose} testID="appt-date-sheet">
      {preset ? <Form key={preset.preset} preset={preset} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Form({ preset, onClose }: { preset: Preset; onClose: () => void }) {
  const [which, setWhich] = useState<'next' | 'last'>('next');
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const today = dayKey(new Date());
  // "The last one" only says something when it repeats: the next is counted from it.
  const repeats = cycleDays(preset) > 0;
  const year = Number(day.slice(0, 4));
  const real = /^\d{4}-\d{2}-\d{2}$/.test(day) && !badDay(day) && year >= 2000 && year <= new Date().getFullYear() + 50;
  // A time already gone today is no next appointment: it would be late, or filed as done, at once.
  const clock = parseTime(time);
  const gone = which === 'next' && day === today && !!clock && new Date().setHours(clock[0], clock[1], 0, 0) <= Date.now();
  const ok = real && (which === 'next' ? day >= today : day <= today) && (!time.trim() || !!clock) && !gone;
  const save = () => {
    if (!ok) return;
    const { title, only: _only, ...p } = preset;
    const next = which === 'next' ? day : preset.everyMonths ? addMonthsTo(day, preset.everyMonths) : addDays(day, cycleDays(preset));
    useReminders.getState().add({
      ...p,
      title: isFr ? title.fr : title.en,
      enabled: true,
      nextDue: next,
      ...(preset.everyMonths ? { monthDay: Number(day.slice(8)) } : {}),
      ...(which === 'last' ? { lastDone: new Date(`${day}T12:00:00`).toISOString() } : clock ? { at: new Date(`${day}T${String(clock[0]).padStart(2, '0')}:${String(clock[1]).padStart(2, '0')}:00`).toISOString() } : {}),
    });
    onClose();
  };
  return (
    <View style={{ gap: space.md }}>
      {repeats ? (
        <>
          <Muted>{reminderRepeat(preset)}</Muted>
          <Segments options={[{ key: 'next', label: tplan.next }, { key: 'last', label: tplan.last }]} value={which} onChange={setWhich} />
        </>
      ) : null}
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={which === 'next' ? tplan.next : tplan.last} value={day} onChange={setDay} max={which === 'last' ? today : undefined} />
        {which === 'next' ? <TimeField label={tplan.timeOptional} value={time} onChange={setTime} /> : null}
      </Row>
      {gone ? <Muted role="alert">{tplan.timeGone(time)}</Muted> : null}
      {which === 'last' && real && day > today ? <Muted role="alert">{tdose.future}</Muted> : null}
      <Button icon="checkmark" label={t.save} disabled={!ok} onPress={save} />
    </View>
  );
}
