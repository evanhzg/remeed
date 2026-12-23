import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { useNow } from '@/components/diabetes';
import { Button, Card, H2, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { startOfDay } from '@/lib/reminders';
import { activity, cardFor, periodQuery, recap, windows } from '@/lib/wrapped';
import { titleOf } from '@/lib/wrappedPages';
import { useWrappedCard, useWrappedInput } from '@/lib/wrappedStore';
import { twr } from '@/lib/wrappedText';

/** Today, at the start of a month and around the new year: the way to the look back, until put away. */
export function WrappedCard() {
  const today = startOfDay(useNow(60_000).getTime());
  const due = windows(today);
  return due.year || due.month ? <Offered today={today} /> : null;
}

function Offered({ today }: { today: number }) {
  const input = useWrappedInput(today);
  const put = useWrappedCard((s) => s.put);
  const offer = useMemo(() => {
    if (!input) return null;
    const act = activity(input);
    const card = cardFor(input, put, act);
    return card && { ...card, title: titleOf(recap(input, (card.year ?? card.month)!, act), twr) };
  }, [input, put]);
  if (!offer) return null;
  const { year, month } = offer;
  const open = (query: string) => router.push(`/wrapped?${query}` as Href);

  return (
    <Card testID="wrapped-card" style={{ gap: space.sm }}>
      <H2>{offer.title}</H2>
      <Muted>{twr.card}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact icon="sparkles-outline" label={year ? twr.openYear : twr.open} onPress={() => open(periodQuery((year ?? month)!))} />
        {year && month ? <Button compact variant="soft" label={twr.openMonth(month.year, month.month)} onPress={() => open(periodQuery(month))} /> : null}
        <Button compact variant="ghost" label={twr.putAway} onPress={() => useWrappedCard.getState().putAway(offer.keys)} />
      </Row>
    </Card>
  );
}

/** From the week page and Réglages → Mes données: every month and year, at any time. */
export function WrappedLink() {
  return (
    <Card testID="wrapped-link" style={{ gap: space.sm }}>
      <H2>{twr.listTitle}</H2>
      <Muted>{twr.listHint}</Muted>
      <Button compact variant="soft" icon="sparkles-outline" label={twr.listOpen} onPress={() => router.push('/wrapped' as Href)} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
