import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { TimeField } from '@/components/Reminders';
import { Card, Eyebrow, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { useAlertsStore } from '@/lib/alertsStore';
import { tin } from '@/lib/insistText';
import { cleanAlerts } from '@/lib/quiet';

/** Réglages → Notifications: the hours during which what can wait, waits. Every valid change is kept. */
export function QuietHours() {
  const { prefs, set } = useAlertsStore();
  const on = !!prefs?.quiet;
  const [hours, setHours] = useState(prefs?.quiet ?? { from: '22:30', to: '07:30' });
  const change = (next: typeof hours) => {
    setHours(next);
    const valid = cleanAlerts({ quiet: next });
    if (valid?.quiet) set(valid);
  };
  return (
    <Card testID="quiet-hours" style={{ gap: space.md }}>
      <Eyebrow>{tin.quiet}</Eyebrow>
      <View style={{ alignItems: 'flex-start' }}>
        <Chip label={tin.quietOn} on={on} onPress={() => (on ? set({}) : change(hours))} />
      </View>
      {on ? (
        <Row style={{ gap: space.md }}>
          <TimeField label={tin.from} value={hours.from} onChange={(from) => change({ ...hours, from })} />
          <TimeField label={tin.to} value={hours.to} onChange={(to) => change({ ...hours, to })} />
        </Row>
      ) : null}
      <Muted style={{ fontSize: 13 }}>{tin.quietHint}</Muted>
    </Card>
  );
}
