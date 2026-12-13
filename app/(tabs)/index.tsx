import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { ItemCard } from '@/components/ItemCard';
import { Button, Empty, Eyebrow, Mark, Mono, Muted, Screen, Title, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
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

  const date = new Date().toLocaleDateString(isFr ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const count = now.length + soon.length;

  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <Mono style={{ color: c.muted, textTransform: 'capitalize' }}>{date}</Mono>
        <Title>
          {count === 0 ? t.allGood : <>{t.today}, <Mark>{count}</Mark></>}
        </Title>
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
    </Screen>
  );
}
