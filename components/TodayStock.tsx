import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ItemCard } from '@/components/ItemCard';
import { Prop3D } from '@/components/Prop3D';
import { Upcoming, upcomingLines } from '@/components/Upcoming';
import { Button, Empty, Eyebrow, Icon, Mark, Muted, Row, Title, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { t } from '@/lib/i18n';
import { tfl } from '@/lib/flowText';
import { sortByUrgency, status } from '@/lib/predict';
import { useStore } from '@/lib/store';
import { useSee } from '@/lib/useSee';

const FIRST = 3;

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
  // A device to change is not something to buy: the heading says which it is.
  const changes = soon.filter((i) => status(see(i)).reason === 'change').length;
  const soonTitle = !changes ? t.restockSoon : changes === soon.length ? t.changeSoon : t.comingSoon;
  const listed = new Set([...now, ...soon].map((i) => i.id));
  const upcoming = upcomingLines(items, entries, moves, listed);
  const count = new Set([...listed, ...upcoming.map((l) => l.item.id)]).size;
  const allGood = count === 0 && items.length > 0;
  // The most urgent first; the rest a tap away. One left over is shown rather than hidden.
  const [all, setAll] = useState(false);
  const cut = listed.size > FIRST + 1;
  const shownNow = cut && !all ? now.slice(0, FIRST) : now;
  const shownSoon = cut && !all ? soon.slice(0, FIRST - shownNow.length) : soon;

  return (
    <>
      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <Eyebrow>{t.stock}</Eyebrow>
        <Row style={{ gap: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Title aria-level={2} style={{ fontSize: 28, lineHeight: 34 }}>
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

      {shownNow.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow n="01">{t.dueNow}</Eyebrow>
          {shownNow.map((i) => <ItemCard key={i.id} item={i} />)}
        </View>
      )}
      {shownSoon.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow n={now.length ? '02' : '01'}>{soonTitle}</Eyebrow>
          {shownSoon.map((i) => <ItemCard key={i.id} item={i} />)}
        </View>
      )}
      {cut ? <Button compact variant="ghost" icon={all ? 'chevron-up' : 'chevron-down'} label={all ? tfl.less : tfl.others(listed.size - FIRST)} aria-expanded={all} onPress={() => setAll(!all)} style={{ alignSelf: 'center' }} /> : null}
      <Upcoming lines={upcoming} />
    </>
  );
}
