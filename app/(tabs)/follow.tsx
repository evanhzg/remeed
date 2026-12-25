import { type Href, router, useLocalSearchParams } from 'expo-router';
import { CareFollow } from '@/components/CareFollow';
import { FollowJournal } from '@/components/FollowJournal';
import { FollowTools } from '@/components/FollowTools';
import { GlucoseFollow } from '@/components/GlucoseFollow';
import { RecheckCard } from '@/components/GlucosePanel';
import { LocalOnly } from '@/components/LocalOnly';
import { type PageTab, PageTabs } from '@/components/PageTabs';
import { IconButton, Screen, TopBar } from '@/components/ui';
import { useSignedIn } from '@/lib/account';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { tfl } from '@/lib/flowText';
import { t } from '@/lib/i18n';

type View = 'glucose' | 'care' | 'journal' | 'tools';

/** Suivi in parts, one at a time: how the glucose and the check-ins go, what was noted day by day, and the pages made from it. */
export default function Follow() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const diabetes = useHasDiabetes();
  const guest = !useSignedIn();
  const checks = useCare((s) => !!s.care?.measures.length || s.tracks.length > 0);
  const tabs: PageTab<View>[] = [
    ...(diabetes ? [{ key: 'glucose' as const, label: tca.glucose }] : []),
    // Check-ins need an account.
    ...(!guest && (!diabetes || checks) ? [{ key: 'care' as const, label: tfl.checks }] : []),
    { key: 'journal', label: tfl.journal },
    { key: 'tools', label: tfl.tools },
  ];
  const current = tabs.find((x) => x.key === view)?.key ?? tabs[0].key;
  const care = current === 'care' || !diabetes;
  return (
    <Screen>
      <TopBar
        title={t.follow}
        actions={<IconButton caption icon="options-outline" label={care ? tca.title : t.diabetesSettings} onPress={() => router.push((care ? '/settings/care' : '/diabetes-settings') as Href)} />}
      />
      {/* Today carries it, and a guest has no Today. */}
      {guest ? <RecheckCard /> : null}
      <LocalOnly link />
      <PageTabs tabs={tabs} value={current} onChange={(key) => router.setParams({ view: key })} />
      {current === 'glucose' ? <GlucoseFollow /> : current === 'care' ? <CareFollow /> : current === 'journal' ? <FollowJournal /> : <FollowTools />}
    </Screen>
  );
}
