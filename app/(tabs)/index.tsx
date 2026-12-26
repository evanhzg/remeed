import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { View } from 'react-native';
import { CareToday, HardSpell } from '@/components/CareToday';
import { CheckinToday } from '@/components/Checkin';
import { CircleToday } from '@/components/CircleToday';
import { EveningWrap } from '@/components/DayWrap';
import { StretchedBubble } from '@/components/Drop';
import { OutboxNotice } from '@/components/Outbox';
import { GlucosePanel, RecheckCard } from '@/components/GlucosePanel';
import { GoalsToday } from '@/components/GoalsToday';
import { PharmacyTrip } from '@/components/PharmacyTrip';
import { TodayReminders } from '@/components/TodayReminders';
import { TodayStock } from '@/components/TodayStock';
import { TodayBubbles } from '@/components/TodayBubbles';
import { Lines, Tiles } from '@/components/TodayTiles';
import { Button, Screen, TopBar, useIsWide } from '@/components/ui';
import { space } from '@/constants/theme';
import { useRangeTint } from '@/components/useRangeTint';
import { WorkoutToday } from '@/components/WorkoutToday';
import { useHasDiabetes } from '@/lib/careStore';
import { useDesign } from '@/lib/designStore';
import { isFr, t, ttoday } from '@/lib/i18n';
import { drawnLayout, groupsOf, sizeOf, type TodayBlock } from '@/lib/todayLayout';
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

const full = (b: TodayBlock) => {
  const Block = BLOCK[b];
  return <Block key={b} />;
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
  const wide = useIsWide();
  const groups = groupsOf(layout, diabetes);
  const blocks = groups.map((r) => {
    if ('tiles' in r) return <Tiles key={r.tiles.join()} blocks={r.tiles} />;
    if ('lines' in r) return <Lines key={r.lines.join()} blocks={r.lines} full={full} />;
    return full(r.block);
  });

  return (
    <>
      <Screen tint={tint} aside={<TodayBubbles />} spread>
        <TopBar eyebrow={date} title={t.today} />
        {diabetes ? <RecheckCard /> : null}
        {layout.hidden.includes('care') || sizeOf(layout, 'care') !== 'card' ? <HardSpell /> : null}
        <OutboxNotice />
        <CheckinToday />
        <CircleToday />
        <EveningWrap folded />
        {wide && blocks.length > 1 && 'block' in groups[0] && groups[0].block === 'glucose' ? (
          // A large window: the glucose card, when it comes first, beside the rest of the day. Another
          // first block can have nothing to show, which would leave its half empty.
          <View testID="today-columns" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.lg }}>
            <View style={{ flex: 1, minWidth: 0, gap: space.lg }}>{blocks[0]}</View>
            <View style={{ flex: 1, minWidth: 0, gap: space.lg }}>{blocks.slice(1)}</View>
          </View>
        ) : (
          blocks
        )}
        <Button compact variant="ghost" icon="options-outline" label={ttoday.edit} onPress={() => router.push('/settings/today' as Href)} style={{ alignSelf: 'center' }} />
      </Screen>
      <StretchedBubble />
    </>
  );
}
