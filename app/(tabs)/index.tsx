import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { GlucosePanel } from '@/components/GlucosePanel';
import { GoalsToday } from '@/components/GoalsToday';
import { PharmacyTrip } from '@/components/PharmacyTrip';
import { TodayReminders } from '@/components/TodayReminders';
import { ItemCard } from '@/components/ItemCard';
import { Upcoming, upcomingLines } from '@/components/Upcoming';
import { Button, Empty, Eyebrow, Icon, Mark, Muted, Row, Screen, Title, TopBar, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { isFr, t } from '@/lib/i18n';
import { sortByUrgency, status } from '@/lib/predict';
import { useStore } from '@/lib/store';

export default function Today() {
  const c = usePalette();
  const items = useStore((s) => s.items);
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

  return (
    <Screen>
      <TopBar eyebrow={date} title={t.today} />

      <GlucosePanel />
      <TodayReminders />
      <PharmacyTrip />
      <GoalsToday />

      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <Eyebrow>{t.stock}</Eyebrow>
        <Row style={{ gap: space.sm }}>
          {count === 0 && items.length > 0 ? (
            // All good is a "done" moment: the warm check.
            <View style={{ width: 32, height: 32, borderRadius: radius.pill, backgroundColor: c.warmSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="checkmark" size={20} color={c.warm} />
            </View>
          ) : null}
          <Title style={{ fontSize: 28, lineHeight: 34, flexShrink: 1 }}>
            {count === 0 ? t.allGood : <>{t.stock}, <Mark>{count}</Mark></>}
          </Title>
        </Row>
      </View>

      {items.length === 0 ? (
        <Empty icon="cube-outline" title={t.emptyStock} action={<Button icon="add" label={t.addFirst} onPress={() => router.push('/add')} />} />
      ) : count === 0 ? (
        <Muted>{t.nothingDue}</Muted>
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
