import { router } from 'expo-router';
import { View } from 'react-native';
import { ItemCard } from '@/components/ItemCard';
import { Prop3D } from '@/components/Prop3D';
import { Upcoming, upcomingLines } from '@/components/Upcoming';
import { Button, Empty, Eyebrow, Icon, Mark, Muted, Row, Title, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { t } from '@/lib/i18n';
import { sortByUrgency, status } from '@/lib/predict';
import { useStore } from '@/lib/store';
import { useSee } from '@/lib/useSee';

/** Aujourd'hui: what to change or buy, now, soon and later. */
export function TodayStock() {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const moves = useStore((s) => s.moves);
  const see = useSee();
  const sorted = sortByUrgency(items, Date.now(), see);
  const now = sorted.filter((i) => status(see(i)).level === 'now');
  const soon = sorted.filter((i) => status(see(i)).level === 'soon');
  const entries = useDiabetes((s) => s.entries);
  const listed = new Set([...now, ...soon].map((i) => i.id));
  const upcoming = upcomingLines(items, entries, moves, listed);
  const count = new Set([...listed, ...upcoming.map((l) => l.item.id)]).size;
  const allGood = count === 0 && items.length > 0;

  return (
    <>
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
    </>
  );
}
