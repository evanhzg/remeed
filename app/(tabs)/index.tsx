import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { CareToday, HardSpell } from '@/components/CareToday';
import { CheckinToday } from '@/components/Checkin';
import { CircleToday } from '@/components/CircleToday';
import { EveningWrap, WeekCard } from '@/components/DayWrap';
import { OutboxNotice } from '@/components/Outbox';
import { GlucosePanel, RecheckCard } from '@/components/GlucosePanel';
import { GoalsToday } from '@/components/GoalsToday';
import { PharmacyTrip } from '@/components/PharmacyTrip';
import { TodayReminders } from '@/components/TodayReminders';
import { TodayStock } from '@/components/TodayStock';
import { Tiles } from '@/components/TodayTiles';
import { Button, Screen, TopBar } from '@/components/ui';
import { ModesCard } from '@/components/ModesCard';
import { PouchToday } from '@/components/Pouches';
import { useRangeTint } from '@/components/useRangeTint';
import { VisitCard } from '@/components/VisitCard';
import { WorkoutToday } from '@/components/WorkoutToday';
import { WrappedCard } from '@/components/WrappedCard';
import { useHasDiabetes } from '@/lib/careStore';
import { useDesign } from '@/lib/designStore';
import { isFr, t, ttoday } from '@/lib/i18n';
import { drawnLayout, groupsOf, type TodayBlock } from '@/lib/todayLayout';
import { useTodayLayout } from '@/lib/todayStore';

const BLOCK: Record<TodayBlock, () => ReactNode> = {
  glucose: GlucosePanel,
  care: CareToday,
  reminders: TodayReminders,
  pharmacy: PharmacyTrip,
  workout: WorkoutToday,
  goals: GoalsToday,
  stock: TodayStock,
};

export default function Today() {
  // A reminder that rings opens Today with its id: an app not updated yet still opens, on Today.
  const { due } = useLocalSearchParams<{ due?: string }>();
  useEffect(() => {
    if (!due) return;
    router.setParams({ due: undefined, day: undefined });
    router.push(`/due?id=${encodeURIComponent(due)}` as Href);
  }, [due]);
  const diabetes = useHasDiabetes();
  const tint = useRangeTint(diabetes);
  const layout = drawnLayout(useTodayLayout(), useDesign());
  const long = new Date().toLocaleDateString(isFr ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  // "Mercredi 16 décembre": only the first letter is a capital in French.
  const date = long.charAt(0).toUpperCase() + long.slice(1);

  return (
    <Screen tint={tint}>
      <TopBar eyebrow={date} title={t.today} />
      {diabetes ? <RecheckCard /> : null}
      {layout.hidden.includes('care') || layout.tiles?.includes('care') ? <HardSpell /> : null}
      <OutboxNotice />
      <CheckinToday />
      <CircleToday />
      <ModesCard />
      <PouchToday />
      <VisitCard />
      <WeekCard />
      <WrappedCard />
      <EveningWrap />
      {groupsOf(layout, diabetes).map((r) => {
        if ('tiles' in r) return <Tiles key={r.tiles.join()} blocks={r.tiles} />;
        const Block = BLOCK[r.block];
        return <Block key={r.block} />;
      })}
      <Button compact variant="ghost" icon="options-outline" label={ttoday.edit} onPress={() => router.push('/settings/today' as Href)} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}
