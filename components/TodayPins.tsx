import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '@/components/diabetes';
import { openAll, openPouch, pouchWaiting } from '@/components/Pouches';
import { appointmentWhen } from '@/components/Reminders';
import { Body, ItemIcon, useIsDesktop, usePalette } from '@/components/ui';
import { font, type Palette, radius, size, space } from '@/constants/theme';
import { useDays } from '@/lib/daysStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { t } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { currentTrip, dayNumber, nextCheck, packing, tripDays } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { tmo } from '@/lib/modesText';
import { useShownPouches } from '@/lib/pouchesStore';
import { tpo } from '@/lib/pouchesText';
import { resolve, startOfDay } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { tto } from '@/lib/todayText';
import { visitToday } from '@/lib/visits';
import { useVisits } from '@/lib/visitsStore';
import { tvi } from '@/lib/visitText';
import { weekCardShown, weekKey } from '@/lib/week';
import { activity, cardFor, periodQuery, recap, windows } from '@/lib/wrapped';
import { titleOf } from '@/lib/wrappedPages';
import { useWrappedCard, useWrappedInput } from '@/lib/wrappedStore';
import { twr } from '@/lib/wrappedText';

type Pin = { id: string; icon: string; color: keyof Palette['goal']; /** On the pin. */ label: string; /** The whole of it, for a screen reader. */ full: string; open: () => void; /** Opens in place rather than on a page: open now? */ expanded?: boolean };
const go = (href: string) => () => router.push(href as Href);

function useSickPin(): Pin | null {
  const now = useNow(30_000).getTime();
  const sick = useModes((s) => s.modes?.sick);
  if (!sick) return null;
  const next = nextCheck(sick.every, now);
  return { id: 'sick-card', icon: 'thermometer-outline', color: 'clay', label: tto.sick(next.time, next.tomorrow), full: `${tmo.cardTitle(dayNumber(sick.since, dayOf(now)))}. ${tmo.next(next.time, next.tomorrow)}`, open: go('/sick') };
}

/** A trip within two weeks, or under way, and what it still needs. */
function useTripPin(): Pin | null {
  const today = dayOf(useNow(60_000).getTime());
  const trip = useModes((s) => currentTrip(s.modes?.trips ?? [], today));
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const until = trip ? Math.round((Date.parse(`${trip.from}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : Infinity;
  const near = until <= 14;
  const missing = useMemo(() => (trip && near ? packing(items, entries, tripDays(trip), trip.margin, Date.now()).filter((r) => r.missing > 0).length : 0), [trip, near, items, entries]);
  if (!trip || !near) return null;
  return { id: 'trip-card', icon: 'airplane-outline', color: 'teal', label: tto.trip(trip.name, until, missing), full: `${tmo.tripCard(until, trip.name)}. ${tmo.tripCardHint(missing)}`, open: go('/travel') };
}

function usePouchPin(): Pin | null {
  const all = useShownPouches();
  const waiting = all ? pouchWaiting(all) : [];
  if (!waiting.length) return null;
  const [{ p, n }] = waiting;
  const one = waiting.length === 1;
  const total = waiting.reduce((a, x) => a + x.n, 0);
  return { id: 'pouch-today', icon: one ? (p.icon ?? 'briefcase-outline') : 'briefcase-outline', color: 'ochre', label: tpo.toPut(total), full: one ? tpo.today(p.name, n) : tpo.todayMany(waiting.length, total), open: () => (one ? openPouch(p.id) : openAll()) };
}

/** An appointment to get ready for. One that just took place asks for a note, on its card (VisitCard). */
function useVisitPin(): Pin | null {
  const reminders = useReminders((s) => s.reminders);
  const visits = useVisits((s) => s.visits) ?? [];
  const now = Date.now();
  const it = visitToday(reminders, visits, now);
  if (it?.state !== 'soon') return null;
  const title = tvi.soon(it.reminder.title, appointmentWhen(resolve(it.reminder, { now })));
  return { id: 'visit-pin', icon: 'medkit-outline', color: 'plum', label: title, full: `${title}. ${tvi.ready(it.visit.ask.length)}`, open: go(`/visit?id=${it.reminder.id}`) };
}

/** Sunday evening and Monday: the way to the weekly review, until it is opened. */
function useWeekPin(): Pin | null {
  const now = useNow(60_000).getTime();
  const seen = useDays((s) => s.seenWeek);
  if (!weekCardShown(now) || seen === weekKey(now)) return null;
  return { id: 'week-card', icon: 'calendar-outline', color: 'blue', label: t.dayWeek.weekTitle, full: t.dayWeek.weekOpen, open: go('/week') };
}

/** At the start of a month and around the new year: the look back, until it is opened. It stays in Réglages → Mes données. */
function useWrappedPin(): Pin | null {
  const today = startOfDay(useNow(60_000).getTime());
  const due = windows(today);
  const input = useWrappedInput(due.year || due.month ? today : null);
  const put = useWrappedCard((s) => s.put);
  return useMemo(() => {
    if (!input) return null;
    const act = activity(input);
    const card = cardFor(input, put, act);
    if (!card) return null;
    const period = (card.year ?? card.month)!;
    const title = titleOf(recap(input, period, act), twr);
    const open = () => {
      useWrappedCard.getState().putAway(card.keys);
      router.push(`/wrapped?${periodQuery(period)}` as Href);
    };
    return { id: 'wrapped-card', icon: 'sparkles-outline', color: 'sage', label: title, full: `${title}. ${twr.card}`, open };
  }, [input, put]);
}

/**
 * What goes on for a while (a sick day, a trip, a pouch to fill…), as coloured pins on one line
 * that stays under the header while the page scrolls, rather than a card each. `evening`: the end of the day's card, behind a pin in the compact layouts.
 */
export function TodayPins({ evening }: { evening?: { open: boolean; toggle: () => void } }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const desk = useIsDesktop();
  const day: Pin | null = evening ? { id: 'evening-pin', icon: 'moon-outline', color: 'blue', label: tto.evening, full: tto.evening, open: evening.toggle, expanded: evening.open } : null;
  const pins = [useSickPin(), day, usePouchPin(), useTripPin(), useVisitPin(), useWeekPin(), useWrappedPin()].filter((p) => p !== null);
  if (!pins.length) return null;
  const float = Platform.OS === 'web' ? ({ position: 'sticky', top: insets.top + (desk ? space.lg : 0) + size.bar } as object) : null;
  return (
    // The row takes no room of its own beside the pins: what is around them can still be tapped.
    <View testID="today-pins" pointerEvents="box-none" style={[{ zIndex: 5, marginVertical: -space.sm, marginHorizontal: desk ? 0 : -space.lg }, float]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={tto.pins} style={{ flexGrow: 0, alignSelf: 'flex-start', maxWidth: '100%' }} contentContainerStyle={{ gap: 6, paddingVertical: space.sm, paddingHorizontal: desk ? 0 : space.lg }}>
        {pins.map((p) => (
          <Pressable
            key={p.id}
            testID={p.id}
            accessibilityRole={p.expanded === undefined ? 'link' : 'button'}
            aria-expanded={p.expanded}
            accessibilityLabel={p.full}
            onPress={p.open}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, maxWidth: 230, paddingLeft: 10, paddingRight: 14, borderRadius: radius.pill, backgroundColor: c.goal[p.color], boxShadow: c.shadowCard, opacity: pressed ? 0.85 : 1 })}>
            <ItemIcon name={p.icon} size={18} color={c.surface} />
            <Body numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.textMedium, fontSize: 14, color: c.surface }}>{p.label}</Body>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
