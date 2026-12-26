import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { CalendarHeader, Daily, date, DayCell, DayList, MonthGrid, Moving, upper } from '@/components/CalendarBits';
import { Fold } from '@/components/Flow';
import { MoveCtx, useCalendarDrag } from '@/components/useCalendarDrag';
import { Body, Muted, useContentWidth, useIsDesktop, useIsWide } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { addMonths, ahead, type AheadGroup, calendar, type CalEvent, monthGrid, monthOf, standsOut, weekOf } from '@/lib/calendar';
import { useCalendarPrefs } from '@/lib/calendarStore';
import { tcal } from '@/lib/calendarText';
import { dayKey } from '@/lib/diabetes';
import { useGoals } from '@/lib/goalsStore';
import { addDays } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { useDiabetes } from '@/lib/diabetesStore';
import { seeing } from '@/lib/itemTypes';
import { usePump } from '@/lib/usePump';

/** The width from which a day of the month has room for words. */
const TITLES_FROM = 600;
const AHEAD_DAYS = 90;
/** How many coming days show before "see the others". */
const FIRST_DAYS = 6;

/** Plan → Calendrier: what falls on which day, by month, week or as a list. */
export function CalendarPanel() {
  const desk = useIsDesktop();
  // A tablet or a computer writes the titles in the month; a large window also keeps the day beside it.
  const wide = useIsWide();
  const titles = useContentWidth() >= TITLES_FROM;
  const reminders = useReminders((s) => s.reminders);
  const items = useStore((s) => s.items);
  const moves = useStore((s) => s.moves);
  const entries = useDiabetes((s) => s.entries);
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const pump = usePump();
  const today = dayKey(new Date());
  const { view, moved, setView } = useCalendarPrefs();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(monthOf(today));

  const grid = useMemo(() => monthGrid(month), [month]);
  const week = useMemo(() => weekOf(day), [day]);
  const [from, to] = view === 'month' ? [grid[0], grid[grid.length - 1]] : view === 'week' ? [week[0], week[6]] : [today, addDays(today, AHEAD_DAYS)];
  // Today's state (done) and the hour matter: worked out again when the data or the page changes.
  const events = useMemo(() => calendar({ now: Date.now(), reminders, items, see: seeing(entries, moves, Date.now()), goals, steps, pump }, from, to), [reminders, items, entries, moves, goals, steps, pump, from, to]);
  const on = (d: string) => events.get(d) ?? [];

  const pick = (d: string) => {
    setDay(d);
    setMonth(monthOf(d));
  };
  const move = (n: number) => (view === 'month' ? (setMonth(addMonths(month, n)), setDay(`${addMonths(month, n)}-01`)) : pick(addDays(day, 7 * n)));
  const { api, cancel } = useCalendarDrag({ reminders, steps, goals, today, onDropped: (d) => view === 'month' && pick(d) });

  const away = view === 'month' ? month !== monthOf(today) || day !== today : view === 'week' && !week.includes(today);
  const [y0, y1] = [week[0].slice(0, 4), week[6].slice(0, 4)];
  const title =
    view === 'month'
      ? upper(date(`${month}-01`, { month: 'long', year: 'numeric' }))
      : view === 'week'
        ? `${date(week[0], week[0].slice(0, 7) === week[6].slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${date(week[6], { day: 'numeric', month: 'short' })}`
        : tcal.modes.list;

  return (
    <MoveCtx.Provider value={api}>
      <View testID="calendar" style={{ gap: space.md }}>
        <Moving onCancel={cancel} />
        <CalendarHeader view={view} title={title} year={view === 'week' ? (y0 === y1 ? y1 : `${y0} – ${y1}`) : undefined} away={away} onView={setView} onMove={move} onToday={() => pick(today)} />

        {view === 'month' && (
          <View style={wide ? { flexDirection: 'row', alignItems: 'flex-start', gap: space.lg } : { gap: space.md }}>
            <View style={wide ? { flex: 2, minWidth: 0 } : undefined}>
              <MonthGrid grid={grid} month={month} day={day} today={today} on={on} onPick={pick} onSwipe={move} titles={titles} />
            </View>
            <View style={wide ? { flex: 1, minWidth: 0 } : undefined}>
              <DayList day={day} events={on(day)} today={today} />
            </View>
          </View>
        )}

        {view === 'week' &&
          (desk ? (
            <>
              <Daily events={week.flatMap(on)} />
              <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                {week.map((d) => (
                  <View key={d} style={{ flex: 1, minWidth: 0 }}>
                    <DayList day={d} events={on(d).filter(standsOut)} today={today} compact narrow />
                  </View>
                ))}
              </View>
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row' }}>
                {week.map((d) => (
                  <DayCell key={d} day={d} events={on(d)} selected={d === day} today={d === today} weekday onPress={() => pick(d)} />
                ))}
              </View>
              <DayList day={day} events={on(day)} today={today} />
              {week
                .filter((d) => d !== day && on(d).some(standsOut))
                .map((d) => (
                  <DayList key={d} day={d} events={on(d).filter(standsOut)} today={today} compact />
                ))}
            </>
          ))}

        {view === 'list' && <Upcoming events={events} today={today} all={!!api.drag} />}

        {!moved && <Muted style={{ fontSize: 13 }}>{tcal.hint}</Muted>}
      </View>
    </MoveCtx.Provider>
  );
}

const GROUPS: Record<AheadGroup, string> = { today: tcal.today, tomorrow: tcal.tomorrow, week: tcal.thisWeek, later: tcal.later };

/** `all`: every day shown, so that an event being moved can reach any of them. */
function Upcoming({ events, today, all }: { events: Map<string, CalEvent[]>; today: string; all: boolean }) {
  const days = ahead(events, today);
  if (!days.length) return <Muted>{tcal.nothingAhead}</Muted>;
  return (
    <View style={{ gap: space.md }}>
      <Fold items={days} first={all ? days.length : FIRST_DAYS}>
        {(d, i) => (
          <View key={d.day} style={{ gap: space.sm }}>
            {d.group !== days[i - 1]?.group && <Body style={{ fontFamily: font.textMedium, fontSize: 17 }}>{GROUPS[d.group]}</Body>}
            <DayList day={d.day} events={d.events} today={today} compact plain />
          </View>
        )}
      </Fold>
    </View>
  );
}
