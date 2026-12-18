import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { TimeField } from '@/components/Reminders';
import { Card, Eyebrow, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { DEFAULT_DAY_PUSH } from '@/lib/dayPush';
import { useDays } from '@/lib/daysStore';
import { t } from '@/lib/i18n';
import { parseTime } from '@/lib/reminders';

const tx = t.dayWeek;

/** Réglages → Notifications: the evening push to close the day, and Sunday's week. Every valid change is kept. */
export function DayPushCard() {
  const { push, setPush } = useDays();
  const prefs = push ?? DEFAULT_DAY_PUSH;
  const [time, setTime] = useState(prefs.time);
  const changeTime = (next: string) => {
    setTime(next);
    if (parseTime(next)) setPush({ ...prefs, time: next });
  };
  return (
    <Card testID="day-push" style={{ gap: space.md }}>
      <Eyebrow>{tx.pushTitle}</Eyebrow>
      <View style={{ alignItems: 'flex-start' }}>
        <Chip label={tx.eveningOn} on={prefs.evening} onPress={() => setPush({ ...prefs, evening: !prefs.evening })} />
      </View>
      {prefs.evening ? (
        <View style={{ width: 160 }}>
          <TimeField label={tx.eveningTime} value={time} onChange={changeTime} />
        </View>
      ) : null}
      <View style={{ alignItems: 'flex-start' }}>
        <Chip label={tx.weeklyOn} on={prefs.weekly} onPress={() => setPush({ ...prefs, weekly: !prefs.weekly })} />
      </View>
      <Muted style={{ fontSize: 13 }}>{tx.pushHint}</Muted>
    </Card>
  );
}
