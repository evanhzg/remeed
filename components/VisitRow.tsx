import { type Href, router } from 'expo-router';
import { Pressable } from 'react-native';
import { clock } from '@/components/diabetes';
import { Body, Card, H2, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { dayLabel } from '@/lib/careFormat';
import { dayKey } from '@/lib/diabetes';
import type { Visit } from '@/lib/visits';
import { tvi } from '@/lib/visitText';

export const visitDate = (v: Visit) => (v.at ? `${dayLabel(dayKey(new Date(v.at)))} ${clock(v.at)}` : '');

/** One visit in a list: its date, its note, and how many questions. */
export function VisitRow({ visit, title }: { visit: Visit; title?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/visit?v=${visit.id}` as Href)}>
      <Card testID="visit-row" style={{ gap: space.xs }}>
        {title ? <H2 style={{ fontSize: 17 }}>{visit.title}</H2> : null}
        <Muted>{[title ? visit.who : undefined, visitDate(visit), visit.ask.length ? tvi.questions(visit.ask.length) : undefined].filter(Boolean).join(' · ')}</Muted>
        {visit.after ? <Body numberOfLines={3}>{visit.after}</Body> : null}
      </Card>
    </Pressable>
  );
}
