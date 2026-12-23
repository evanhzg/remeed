import { type Href, router } from 'expo-router';
import { Platform, View } from 'react-native';
import { LinkGroup, type LinkRow } from '@/components/Flow';
import { space } from '@/constants/theme';
import { tagp } from '@/lib/agpText';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { tcost } from '@/lib/costsText';
import { useDiabetes } from '@/lib/diabetesStore';
import { exportCsv } from '@/lib/exportCsv';
import { tfl } from '@/lib/flowText';
import { t } from '@/lib/i18n';
import { tmo } from '@/lib/modesText';
import { tpat } from '@/lib/patternsText';
import { trx } from '@/lib/rxText';

const to = (href: string) => () => router.push(href as Href);

/** Suivi, the pages made from what was noted: each says what it is for. */
export function FollowTools() {
  const diabetes = useHasDiabetes();
  const checks = useCare((s) => !!s.care?.measures.length || s.tracks.length > 0);
  const logged = useDiabetes((s) => s.entries.length > 0);
  const doctor: LinkRow[] = [
    ...(diabetes ? [{ key: 'agp', icon: 'pulse-outline' as const, label: tagp.open, hint: tfl.agpHint, onPress: to('/glucose-report') }] : []),
    ...(checks ? [{ key: 'report', icon: 'document-text-outline' as const, label: tca.report, hint: tfl.reportHint, onPress: to('/report') }] : []),
    { key: 'rx', icon: 'receipt-outline', label: trx.title, hint: tfl.rxHint, onPress: to('/prescriptions') },
    { key: 'visits', icon: 'medkit-outline', label: tfl.visits, hint: tfl.visitsHint, onPress: to('/visits') },
    // A file: on the web only (docs/NATIVE.md).
    ...(Platform.OS === 'web' && diabetes && logged
      ? [{ key: 'csv', icon: 'download-outline' as const, label: t.exportCsv, hint: tfl.csvHint, onPress: () => exportCsv(useDiabetes.getState().entries, useDiabetes.getState().settings) }]
      : []),
  ];
  return (
    <View testID="follow-tools" style={{ gap: space.lg }}>
      <LinkGroup
        title={tfl.understand}
        rows={[
          { key: 'week', icon: 'calendar-outline', label: t.dayWeek.weekTitle, hint: tfl.weekHint, onPress: to('/week') },
          { key: 'patterns', icon: 'git-compare-outline', label: tpat.open, hint: tfl.patternsHint, onPress: to('/patterns') },
        ]}
      />
      <LinkGroup title={tfl.doctor} rows={doctor} />
      <LinkGroup
        title={tfl.moments}
        rows={[
          { key: 'sick', icon: 'thermometer-outline', label: tmo.sickOpen, hint: tfl.sickHint, onPress: to('/sick') },
          { key: 'trip', icon: 'airplane-outline', label: tmo.tripOpen, hint: tfl.tripHint, onPress: to('/travel') },
        ]}
      />
      <LinkGroup title={tfl.money} rows={[{ key: 'costs', icon: 'wallet-outline', label: tcost.open, hint: tfl.costsHint, onPress: to('/costs') }]} />
    </View>
  );
}
