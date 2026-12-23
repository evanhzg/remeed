import { type ComponentRef, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useMyQuestions } from '@/components/Checkin';
import { useEveningDue } from '@/components/DayWrap';
import { useNow } from '@/components/diabetes';
import { useReducedMotion } from '@/components/Gummy';
import { pouchWaiting } from '@/components/Pouches';
import { appointmentWhen } from '@/components/Reminders';
import { Body, ItemIcon, Scrolled, usePalette } from '@/components/ui';
import { font, type Palette, space } from '@/constants/theme';
import { tok } from '@/lib/checkinText';
import { useDays } from '@/lib/daysStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { BUBBLE } from '@/lib/drop';
import { openDrop } from '@/lib/dropStore';
import { t } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { currentTrip, dayNumber, nextCheck, packing, tripDays } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { tmo } from '@/lib/modesText';
import { POUCH_ICON } from '@/lib/pouches';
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

type Bubble = {
  id: string;
  icon: string;
  /** Null: nothing to do there, drawn quietly. */
  color: keyof Palette['goal'] | null;
  /** Said beside the bubble when it arrives or changes, and under the mouse. */
  label: string;
  /** The whole of it, for a screen reader. */
  full: string;
  href: string;
  /** The page's name in app/_layout.tsx. */
  route: string;
  onOpen?: () => void;
};

function useSick(): Bubble | null {
  const now = useNow(30_000).getTime();
  const sick = useModes((s) => s.modes?.sick);
  if (!sick) return null;
  const next = nextCheck(sick.every, now);
  return { id: 'sick', icon: 'thermometer-outline', color: 'clay', label: tto.sick(next.time, next.tomorrow), full: `${tmo.cardTitle(dayNumber(sick.since, dayOf(now)))}. ${tmo.next(next.time, next.tomorrow)}`, href: '/sick', route: 'sick' };
}

/** "Tout va bien ?" asked in the last two hours, and where it stands. */
function useCheckin(): Bubble | null {
  const mine = useMyQuestions();
  if (!mine.length) return null;
  const late = mine.some((q) => q.stand === 'late');
  const ok = mine.every((q) => q.stand === 'ok');
  const names = mine.map((q) => q.name).join(', ');
  return { id: 'checkin', icon: ok ? 'heart' : 'heart-outline', color: late ? 'clay' : ok ? 'sage' : 'ochre', label: ok ? tto.fine(names) : tto.asked(names), full: `${tok.title} ${mine.map((q) => `${q.name} : ${q.line}`).join('. ')}`, href: '/allwell', route: 'allwell' };
}

/** What was done today, to close the day. */
function useEvening(): Bubble | null {
  const due = useEveningDue();
  return due ? { id: 'evening', icon: 'moon-outline', color: 'blue', label: tto.evening, full: tto.evening, href: '/evening', route: 'evening' } : null;
}

/** Always there for who has a pouch: in colour when something is to put back. */
function usePouches(): Bubble | null {
  const all = useShownPouches();
  if (!all?.pouches.length) return null;
  const waiting = pouchWaiting(all);
  const total = waiting.reduce((a, x) => a + x.n, 0);
  const only = all.pouches.length === 1 ? all.pouches[0] : null;
  const full = !total ? `${only?.name ?? tpo.tab} · ${tpo.full}` : waiting.length === 1 ? tpo.today(waiting[0].p.name, total) : tpo.todayMany(waiting.length, total);
  return {
    id: 'pouches',
    icon: only?.icon ?? POUCH_ICON,
    color: total ? 'ochre' : null,
    label: total ? tpo.toPut(total) : tpo.full,
    full,
    ...(only ? { href: `/pouch/${encodeURIComponent(only.id)}`, route: 'pouch/[id]' } : { href: '/pouches', route: 'pouches' }),
  };
}

/** A trip within two weeks, or under way, and what it still needs. */
function useTrip(): Bubble | null {
  const today = dayOf(useNow(60_000).getTime());
  const trip = useModes((s) => currentTrip(s.modes?.trips ?? [], today));
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const until = trip ? Math.round((Date.parse(`${trip.from}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : Infinity;
  const near = until <= 14;
  const missing = useMemo(() => (trip && near ? packing(items, entries, tripDays(trip), trip.margin, Date.now()).filter((r) => r.missing > 0).length : 0), [trip, near, items, entries]);
  if (!trip || !near) return null;
  return { id: 'trip', icon: 'airplane-outline', color: 'teal', label: tto.trip(trip.name, until, missing), full: `${tmo.tripCard(until, trip.name)}. ${tmo.tripCardHint(missing)}`, href: '/travel', route: 'travel' };
}

/** An appointment to get ready for, or one that just took place and has no note yet. */
function useVisit(): Bubble | null {
  const reminders = useReminders((s) => s.reminders);
  const visits = useVisits((s) => s.visits) ?? [];
  const now = Date.now();
  const it = visitToday(reminders, visits, now);
  if (!it) return null;
  const soon = it.state === 'soon';
  const label = soon ? tvi.soon(it.reminder.title, appointmentWhen(resolve(it.reminder, { now }))) : tvi.how(it.reminder.title);
  return { id: 'visit', icon: soon ? 'chatbubbles-outline' : 'create-outline', color: 'plum', label, full: soon ? `${label}. ${tvi.ready(it.visit.ask.length)}` : label, href: `/visit?id=${it.reminder.id}`, route: 'visit' };
}

/** Sunday evening and Monday: the weekly review, until it is opened. */
function useWeek(): Bubble | null {
  const now = useNow(60_000).getTime();
  const seen = useDays((s) => s.seenWeek);
  if (!weekCardShown(now) || seen === weekKey(now)) return null;
  return { id: 'week', icon: 'calendar-outline', color: 'blue', label: t.dayWeek.weekTitle, full: t.dayWeek.weekOpen, href: '/week', route: 'week' };
}

/** At the start of a month and around the new year: the look back, until it is opened. It stays in Réglages → Mes données. */
function useLookBack(): Bubble | null {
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
    return { id: 'wrapped', icon: 'sparkles-outline', color: 'sage', label: title, full: `${title}. ${twr.card}`, href: `/wrapped?${periodQuery(period)}`, route: 'wrapped', onOpen: () => useWrappedCard.getState().putAway(card.keys) };
  }, [input, put]);
}

/**
 * What goes on for a while (a sick day, a trip, a visit…) and the pouches: half bubbles in a column
 * on the left edge, that stay while the page scrolls. Each opens over the page as a drop (components/Drop.tsx).
 */
export function TodayBubbles() {
  const list = [useSick(), useCheckin(), useEvening(), usePouches(), useTrip(), useVisit(), useWeek(), useLookBack()].filter((b) => b !== null);
  if (!list.length) return null;
  return (
    <View testID="today-bubbles" role="navigation" aria-label={tto.pins} pointerEvents="box-none" style={{ alignItems: 'flex-start', gap: 6 }}>
      {list.map((b) => (
        <Half key={b.id} b={b} />
      ))}
    </View>
  );
}

/** What each bubble last said (a number that stands for it), on this device: said once, or it would cover the page each time. */
const SAID = 'remeed-bubbles';
const SAY_MS = 2600;
const mark = (text: string) => [...text].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
function isNews(id: string, label: string): boolean {
  const store = globalThis.localStorage;
  if (!store) return false;
  let said: Record<string, number> = {};
  try {
    said = JSON.parse(store.getItem(SAID) ?? '{}');
  } catch {
    // Unreadable: said again, once.
  }
  if (said[id] === mark(label)) return false;
  store.setItem(SAID, JSON.stringify({ ...said, [id]: mark(label) }));
  return true;
}

function Half({ b }: { b: Bubble }) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const scrolled = useContext(Scrolled);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [saying, setSaying] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => {
    // A complete pouch has nothing to say.
    if (!b.color || !isNews(b.id, b.label)) return setSaying(false);
    setSaying(true);
    const end = setTimeout(() => setSaying(false), SAY_MS);
    return () => clearTimeout(end);
  }, [b.id, b.label]);
  const wide = saying || over;
  const fill = b.color ? c.goal[b.color] : c.surface;
  const ink = b.color ? c.surface : c.ink2;
  const open = () => {
    const box = (ref.current as unknown as HTMLElement | null)?.getBoundingClientRect?.();
    b.onOpen?.();
    openDrop(b.href, { route: b.route, y: box ? box.top + box.height / 2 : 120, color: b.color ? fill : c.bgMuted });
  };
  const spring = (property: string) => (reduced ? null : ({ transitionProperty: property, transitionDuration: '380ms', transitionTimingFunction: 'cubic-bezier(0.34, 1.45, 0.64, 1)' } as object));
  return (
    <Pressable
      ref={ref}
      testID={`bubble-${b.id}`}
      accessibilityRole="link"
      accessibilityLabel={b.full}
      onPress={open}
      onHoverIn={() => setOver(true)}
      onHoverOut={() => setOver(false)}
      // Easier to touch than it is wide.
      hitSlop={{ right: 10 }}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          height: BUBBLE.h,
          minWidth: BUBBLE.w,
          // More of it hides past the edge, so that it never comes off it as it springs.
          marginLeft: -24,
          paddingLeft: 24 + 6,
          paddingRight: 7,
          borderTopRightRadius: BUBBLE.h / 2,
          borderBottomRightRadius: BUBBLE.h / 2,
          backgroundColor: fill,
          borderWidth: b.color ? 0 : 1,
          borderColor: c.line,
          boxShadow: c.shadowCard,
          // Tucked in while reading further down.
          transform: [{ translateX: scrolled && !wide ? -8 : 0 }, { scaleX: pressed ? 0.88 : 1 }, { scaleY: pressed ? 1.08 : 1 }],
        },
        spring('transform'),
      ]}>
      <ItemIcon name={b.icon} size={19} color={ink} />
      <View style={[{ maxWidth: wide ? 230 : 0, overflow: 'hidden' }, spring('max-width')]}>
        <Body numberOfLines={1} style={{ paddingLeft: space.sm, paddingRight: space.sm, fontFamily: font.textMedium, fontSize: 14, color: ink }}>{b.label}</Body>
      </View>
    </Pressable>
  );
}
