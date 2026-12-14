import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { GlucosePanel } from '@/components/GlucosePanel';
import { TodayReminders } from '@/components/TodayReminders';
import { ItemCard } from '@/components/ItemCard';
import { Button, Empty, Eyebrow, Mark, Mono, Muted, Row, Screen, Title, usePalette } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { size, space } from '@/constants/theme';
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
      <Row style={{ justifyContent: 'space-between' }}>
        <Mono style={{ color: c.muted, textTransform: 'capitalize' }}>{date}</Mono>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="remeed"
          onPress={() => router.push('/settings' as Href)}
          style={{ minWidth: size.tap, minHeight: size.tap, alignItems: 'center', justifyContent: 'center' }}>
          <Logo size={36} word={false} />
        </Pressable>
      </Row>

      <GlucosePanel />
      <TodayReminders />

      <Title>
        {count === 0 ? t.allGood : <>{t.stock}, <Mark>{count}</Mark></>}
      </Title>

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
