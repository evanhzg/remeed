import { type Href, router } from 'expo-router';
import { callNumber } from '@/components/CrisisLines';
import { openUrl } from '@/components/Reminders';
import { Body, Button, Card, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { deviceCountry, EMERGENCY } from '@/lib/crisis';
import type { Escalation } from '@/lib/medSafety';
import { EMERGENCY_SOURCE_URL, tsafety } from '@/lib/safetyText';

/** What a very low or very high reading adds to the usual advice, with the numbers one tap away. */
export function EscalationCard({ level, sickDay = true }: { level: Escalation; /** Offers the sick-day check (not on that screen itself). */ sickDay?: boolean }) {
  const c = usePalette();
  const tels = EMERGENCY[deviceCountry()];
  const low = level === 'veryLow';
  return (
    <Card testID="escalation" role="alert" style={{ borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.sm }}>
      <Body color={c.danger}>{low ? tsafety.veryLowTitle : tsafety.veryHighTitle}</Body>
      <Body>{low ? tsafety.veryLow(tels) : tsafety.veryHigh(tels)}</Body>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {tels.map((tel) => (
          <Button key={tel} compact variant="outline" icon="call" label={tsafety.call(tel)} onPress={() => callNumber(tel)} />
        ))}
        {!low && sickDay && <Button compact variant="soft" icon="thermometer-outline" label={tsafety.sickDay} onPress={() => router.push('/sick' as Href)} />}
      </Row>
      <Muted style={{ fontSize: 13 }} onPress={() => openUrl(EMERGENCY_SOURCE_URL)} role="link">
        {tsafety.source}
      </Muted>
    </Card>
  );
}
