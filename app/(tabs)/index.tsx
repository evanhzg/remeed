import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { CareToday } from '@/components/CareToday';
import { GlucosePanel } from '@/components/GlucosePanel';
import { GoalsToday } from '@/components/GoalsToday';
import { Prop3D } from '@/components/Prop3D';
import { PharmacyTrip } from '@/components/PharmacyTrip';
import { WorkoutToday } from '@/components/WorkoutToday';
import { TodayReminders } from '@/components/TodayReminders';
import { ItemCard } from '@/components/ItemCard';
import { Upcoming, upcomingLines } from '@/components/Upcoming';
import { Button, Empty, Eyebrow, Icon, Mark, Muted, Row, Screen, Title, TopBar, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { isFr, t } from '@/lib/i18n';
import { sortByUrgency, status } from '@/lib/predict';
import { useStore } from '@/lib/store';

export default function Today() {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const diabetes = useHasDiabetes();
  const { now, soon } = useMemo(() => {
    const sorted = sortByUrgency(items);
    return {
      now: sorted.filter((i) => status(i).level === 'now'),
      soon: sorted.filter((i) => status(i).level === 'soon'),
    };
  }, [items]);

  const long = new Date().toLocaleDateString(isFr ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  // "Mercredi 16 décembre": only the first letter is a capital in French.
  const date = long.charAt(0).toUpperCase() + long.slice(1);
  const entries = useDiabetes((s) => s.entries);
  const listed = new Set([...now, ...soon].map((i) => i.id));
  const upcoming = upcomingLines(items, entries, listed);
  const count = new Set([...listed, ...upcoming.map((l) => l.item.id)]).size;
  const allGood = count === 0 && items.length > 0;

  return (
    <Screen>
      <TopBar eyebrow={date} title={t.today} />

      {diabetes ? <GlucosePanel /> : null}
      <CareToday />
      <TodayReminders />
      <PharmacyTrip />
      <WorkoutToday />
      <GoalsToday />

      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <Eyebrow>{t.stock}</Eyebrow>
        <Row style={{ gap: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Title style={{ fontSize: 28, lineHeight: 34 }}>
              {count === 0 ? t.allGood : <>{t.stock}, <Mark>{count}</Mark></>}
            </Title>
            {allGood ? <Muted>{t.nothingDue}</Muted> : null}
          </View>
          {allGood ? (
            // All good is a "done" moment: a full blister, the warm check until it is drawn.
            <Prop3D
              scene="blister"
              size={88}
              fallback={
                <View style={{ width: 32, height: 32, borderRadius: radius.pill, backgroundColor: c.warmSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="checkmark" size={20} color={c.warm} />
                </View>
              }
            />
          ) : null}
        </Row>
      </View>

      {items.length === 0 ? (
        <Empty icon="cube-outline" scene="blister" title={t.emptyStock} action={<Button icon="add" label={t.addFirst} onPress={() => router.push('/add')} />} />
      ) : null}

      {now.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow n="01">{t.dueNow}</Eyebrow>
          {now.map((i) => <ItemCard key={i.id} item={i} />)}
        </View>
      )}
      {soon.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow n={now.length ? '02' : '01'}>{t.restockSoon}</Eyebrow>
          {soon.map((i) => <ItemCard key={i.id} item={i} />)}
        </View>
      )}
      <Upcoming lines={upcoming} />
    </Screen>
  );
}
