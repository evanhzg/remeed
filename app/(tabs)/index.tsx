import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { CareToday, HardSpell } from '@/components/CareToday';
import { GlucosePanel, RecheckCard } from '@/components/GlucosePanel';
import { GoalsToday } from '@/components/GoalsToday';
import { PharmacyTrip } from '@/components/PharmacyTrip';
import { TodayReminders } from '@/components/TodayReminders';
import { TodayStock } from '@/components/TodayStock';
import { Button, Screen, TopBar } from '@/components/ui';
import { WorkoutToday } from '@/components/WorkoutToday';
import { useHasDiabetes } from '@/lib/careStore';
import { isFr, t, ttoday } from '@/lib/i18n';
import { shownBlocks, type TodayBlock } from '@/lib/todayLayout';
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
  const diabetes = useHasDiabetes();
  const layout = useTodayLayout();
  const long = new Date().toLocaleDateString(isFr ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  // "Mercredi 16 décembre": only the first letter is a capital in French.
  const date = long.charAt(0).toUpperCase() + long.slice(1);

  return (
    <Screen>
      <TopBar eyebrow={date} title={t.today} />
      {diabetes ? <RecheckCard /> : null}
      {layout.hidden.includes('care') ? <HardSpell /> : null}
      {shownBlocks(layout, diabetes).map((b) => {
        const Block = BLOCK[b];
        return <Block key={b} />;
      })}
      <Button compact variant="ghost" icon="options-outline" label={ttoday.edit} onPress={() => router.push('/settings/today' as Href)} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}
