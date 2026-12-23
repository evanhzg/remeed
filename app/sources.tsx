import type { Href } from 'expo-router';
import { type ReactNode, useEffect, useMemo } from 'react';
import { useNow } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { useChecks, useHasDiabetes } from '@/lib/careStore';
import { useCgm } from '@/lib/cgmStore';
import { useCodes } from '@/lib/codesStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { t, tsen } from '@/lib/i18n';
import { loadRxPhotos, useRxPhotos } from '@/lib/rxPhotos';
import { countSources, LATE_MIN, minutesSince } from '@/lib/sources';
import { tsrc } from '@/lib/sourcesText';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { syncNow, useSync } from '@/lib/sync';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card testID={`source-${id}`} style={{ gap: space.xs }}>
      <Eyebrow>{title}</Eyebrow>
      {children}
    </Card>
  );
}

/** Where the data comes from, and how fresh each source is. */
export default function Sources() {
  const now = useNow(30_000).getTime();
  const ago = (iso?: string | number) => {
    const m = minutesSince(typeof iso === 'number' ? new Date(iso).toISOString() : iso, now);
    return m === null ? null : t.ago(m);
  };
  const diabetes = useHasDiabetes();
  const status = useCgm((s) => s.status);
  const readings = useCgm((s) => s.readings.length);
  const sync = useSync();
  const entries = useDiabetes((s) => s.entries);
  const checks = useChecks();
  const counts = useMemo(() => countSources(entries, checks), [entries, checks]);
  const photos = useRxPhotos((s) => s.ids.length);
  const codes = useCodes((s) => Object.keys(s.names).length);
  useEffect(() => void loadRxPhotos(), []);
  const late = status?.status === 'connected' ? minutesSince(status.lastReading, now) : null;

  return (
    <Screen>
      <PageHeader title={tsrc.title} onClose={() => goBack('/settings' as Href)} />
      <Body>{tsrc.intro}</Body>
      {diabetes ? (
        <Section id="sensor" title={tsrc.sensor}>
          {!status ? (
            <Body>{tsrc.sensorNone}</Body>
          ) : (
            <>
              <Body>{tsrc.sensorFrom(tsen.names[status.provider ?? 'carelink'])}</Body>
              {status.status === 'error' ? <Body role="alert">{tsrc.error}</Body> : null}
              {ago(status.lastFetch) ? <Muted>{tsrc.asked(ago(status.lastFetch)!)}</Muted> : null}
              {ago(status.lastReading) ? <Muted>{tsrc.newest(ago(status.lastReading)!)}</Muted> : null}
              {late !== null && late >= LATE_MIN ? <Body testID="source-late">{tsrc.late(t.ago(late))}</Body> : null}
              <Muted>{tsrc.readings(readings)}</Muted>
            </>
          )}
        </Section>
      ) : null}
      <Section id="account" title={tsrc.account}>
        {sync.status === 'off' ? (
          <Body>{tsrc.signedOut}</Body>
        ) : sync.status === 'consent' ? (
          <ConsentFirst text={tco.no} />
        ) : (
          <>
            {sync.status === 'syncing' ? <Body>{tsrc.syncing}</Body> : sync.status === 'error' ? <Body role="alert">{tsrc.syncError}</Body> : ago(sync.lastSync) ? <Body>{tsrc.synced(ago(sync.lastSync)!)}</Body> : null}
            <Button compact variant="soft" icon="sync-outline" label={tsrc.syncNow} disabled={sync.status === 'syncing'} onPress={() => void syncNow()} style={{ alignSelf: 'flex-start' }} />
          </>
        )}
      </Section>
      <Section id="typed" title={tsrc.typed}>
        {diabetes ? (
          <>
            <Body>{tsrc.glucose(counts.glucoseTyped, counts.glucoseSensor + readings)}</Body>
            <Body>{tsrc.insulin(counts.insulinTyped, counts.insulinPump)}</Body>
            <Body>{tsrc.carbs(counts.carbs)}</Body>
          </>
        ) : null}
        <Body>{tsrc.checks(counts.checks)}</Body>
        {counts.lastTyped ? <Muted>{tsrc.lastTyped(ago(counts.lastTyped)!)}</Muted> : null}
        {counts.lastCheck ? <Muted>{tsrc.lastCheck(ago(counts.lastCheck)!)}</Muted> : null}
      </Section>
      <Section id="device" title={tsrc.device}>
        <Muted>{tsrc.deviceHint}</Muted>
        <Body>{tsrc.photos(photos)}</Body>
        <Body>{tsrc.codes(codes)}</Body>
      </Section>
      <Muted style={{ fontSize: 13 }}>{tsrc.lookups}</Muted>
    </Screen>
  );
}
