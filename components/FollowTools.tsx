import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { LinkGroup, type LinkRow } from '@/components/Flow';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { tagp } from '@/lib/agpText';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { tcost } from '@/lib/costsText';
import { useDiabetes } from '@/lib/diabetesStore';
import { exportCsv } from '@/lib/exportCsv';
import { tfl } from '@/lib/flowText';
import { t } from '@/lib/i18n';
import { tmo } from '@/lib/modesText';
import { guestMay } from '@/lib/nav';
import { tpat } from '@/lib/patternsText';
import { trx } from '@/lib/rxText';

const to = (href: string) => () => router.push(href as Href);

/** Suivi, the pages made from what was noted: each says what it is for. */
export function FollowTools() {
  const diabetes = useHasDiabetes();
  const checks = useCare((s) => !!s.care?.measures.length || s.tracks.length > 0);
  const logged = useDiabetes((s) => s.entries.length > 0);
  // Without an account, only the pages that open.
  const guest = !useSignedIn();
  const open = (rows: (Omit<LinkRow, 'onPress'> & { href?: string; onPress?: () => void })[]): LinkRow[] =>
    rows.filter((r) => !guest || !r.href || guestMay(r.href)).map(({ href, onPress, ...r }) => ({ ...r, onPress: onPress ?? to(href!) }));
  const understand = open([
    { key: 'week', icon: 'calendar-outline', label: t.dayWeek.weekTitle, hint: tfl.weekHint, href: '/week' },
    { key: 'patterns', icon: 'git-compare-outline', label: tpat.open, hint: tfl.patternsHint, href: '/patterns' },
  ]);
  const doctor = open([
    ...(diabetes ? [{ key: 'agp', icon: 'pulse-outline' as const, label: tagp.open, hint: tfl.agpHint, href: '/glucose-report' }] : []),
    ...(checks ? [{ key: 'report', icon: 'document-text-outline' as const, label: tca.report, hint: tfl.reportHint, href: '/report' }] : []),
    { key: 'rx', icon: 'receipt-outline', label: trx.title, hint: tfl.rxHint, href: '/prescriptions' },
    { key: 'visits', icon: 'medkit-outline', label: tfl.visits, hint: tfl.visitsHint, href: '/visits' },
    ...(diabetes && logged
      ? [{ key: 'csv', icon: 'download-outline' as const, label: t.exportCsv, hint: tfl.csvHint, onPress: () => exportCsv(useDiabetes.getState().entries, useDiabetes.getState().settings) }]
      : []),
  ]);
  return (
    <View testID="follow-tools" style={{ gap: space.lg }}>
      {understand.length ? <LinkGroup title={tfl.understand} rows={understand} /> : null}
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
