import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { accentOf, Segments } from '@/components/GoalsBits';
import { openEditor, reminderIcon } from '@/components/Reminders';
import { Body, Button, Card, Eyebrow, Icon, type IconName, Mono, Muted, Row, useIsDesktop, usePalette } from '@/components/ui';
import { type Palette, radius, size, space } from '@/constants/theme';
import { addMonths, calendar, type CalEvent, daysBetween, monthGrid, monthOf, weekOf } from '@/lib/calendar';
import { tcal } from '@/lib/calendarText';
import { dayKey } from '@/lib/diabetes';
import { useGoals } from '@/lib/goalsStore';
import { dateLocale, t, tName } from '@/lib/i18n';
import { addDays, startOfDay } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { usePump } from '@/lib/usePump';

type Mode = 'month' | 'week' | 'list';
const AHEAD_DAYS = 90;

const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(startOfDay(day)).toLocaleDateString(dateLocale, o);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clock = (at: number) => new Date(at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });

const titleOf = (e: CalEvent) => (e.kind === 'change' ? t.changeOf(tName(e.title)) : e.kind === 'runout' ? tcal.runsOut(tName(e.title)) : e.title);

function colorOf(c: Palette, e: CalEvent) {
  if (e.accent) return accentOf(c, e.accent);
  if (e.kind === 'appointment') return c.accent;
  if (e.kind === 'change' || e.kind === 'runout') return c.warm;
  return c.muted;
}

function iconOf(e: CalEvent): IconName {
  if (e.kind === 'goal') return 'flag-outline';
  if (e.kind === 'chapter') return 'bookmark-outline';
  if (e.kind === 'step') return e.done ? 'checkmark-circle' : 'ellipse-outline';
  if (e.kind === 'runout') return 'cube-outline';
  const r = e.reminderId ? useReminders.getState().reminders.find((x) => x.id === e.reminderId) : undefined;
  return r ? reminderIcon(r) : 'calendar-outline';
}

function open(e: CalEvent) {
  if (e.goalId) return router.push(`/goals/${e.goalId}` as Href);
  if (e.kind === 'runout' || (e.kind === 'change' && e.itemId)) return router.push(`/item/${e.itemId}` as Href);
  if (e.reminderId) openEditor(e.reminderId);
}

/** Plan → Calendrier: what falls on which day, by month, week or as a list. */
export function CalendarPanel() {
  const c = usePalette();
  const desk = useIsDesktop();
  const reminders = useReminders((s) => s.reminders);
  const items = useStore((s) => s.items);
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const pump = usePump();
  const today = dayKey(new Date());
  const [mode, setMode] = useState<Mode>('month');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(monthOf(today));

  const grid = useMemo(() => monthGrid(month), [month]);
  const week = useMemo(() => weekOf(day), [day]);
  const [from, to] = mode === 'month' ? [grid[0], grid[grid.length - 1]] : mode === 'week' ? [week[0], week[6]] : [today, addDays(today, AHEAD_DAYS)];
  // Today's state (done) and the hour matter: worked out again when the data or the page changes.
  const events = useMemo(() => calendar({ now: Date.now(), reminders, items, goals, steps, pump }, from, to), [reminders, items, goals, steps, pump, from, to]);
  const on = (d: string) => events.get(d) ?? [];

  const pick = (d: string) => {
    setDay(d);
    setMonth(monthOf(d));
  };
  const move = (n: number) => (mode === 'month' ? (setMonth(addMonths(month, n)), setDay(`${addMonths(month, n)}-01`)) : pick(addDays(day, 7 * n)));
  const showsToday = mode === 'list' || (mode === 'month' ? month === monthOf(today) && day === today : week.includes(today));
  const heading =
    mode === 'month'
      ? upper(date(`${month}-01`, { month: 'long', year: 'numeric' }))
      : mode === 'week'
        ? `${date(week[0], { day: 'numeric', month: 'short' })} – ${date(week[6], { day: 'numeric', month: 'short', year: 'numeric' })}`
        : tcal.modes.list;

  return (
    <View testID="calendar" style={{ gap: space.lg }}>
      <Segments options={(['month', 'week', 'list'] as const).map((k) => ({ key: k, label: tcal.modes[k] }))} value={mode} onChange={setMode} />

      <Row style={{ gap: space.sm }}>
        {mode !== 'list' && <Button compact variant="ghost" icon="chevron-back" accessibilityLabel={tcal.prev[mode]} onPress={() => move(-1)} />}
        <Body testID="calendar-heading" style={{ flex: 1, fontSize: 17, textAlign: mode === 'list' ? 'left' : 'center' }} numberOfLines={1}>
          {heading}
        </Body>
        {mode !== 'list' && <Button compact variant="ghost" icon="chevron-forward" accessibilityLabel={tcal.next[mode]} onPress={() => move(1)} />}
      </Row>
      {!showsToday && <Button compact variant="soft" icon="today-outline" label={tcal.today} onPress={() => pick(today)} style={{ alignSelf: 'center', marginTop: -space.sm }} />}

      {mode === 'month' && (
        <>
          <Card style={{ padding: space.sm, gap: 2 }}>
            <View style={{ flexDirection: 'row' }}>
              {grid.slice(0, 7).map((d) => (
                <Mono key={d} aria-hidden style={{ flex: 1, textAlign: 'center', fontSize: 11, color: c.muted, paddingVertical: 4 }}>
                  {date(d, { weekday: 'narrow' })}
                </Mono>
              ))}
            </View>
            {Array.from({ length: grid.length / 7 }, (_, w) => (
              <View key={w} style={{ flexDirection: 'row' }}>
                {grid.slice(w * 7, w * 7 + 7).map((d) => (
                  <DayCell key={d} day={d} events={on(d)} inMonth={monthOf(d) === month} selected={d === day} today={d === today} onPress={() => pick(d)} />
                ))}
              </View>
            ))}
          </Card>
          <DayList day={day} events={on(day)} today={today} />
        </>
      )}

      {mode === 'week' && (
        <>
          <Daily events={week.flatMap(on)} />
          <View style={desk ? { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' } : { gap: space.md }}>
            {week.map((d) => (
              <View key={d} style={desk ? { flex: 1, minWidth: 0 } : undefined}>
                <DayList day={d} events={on(d).filter((e) => !e.daily)} today={today} compact narrow={desk} />
              </View>
            ))}
          </View>
        </>
      )}

      {mode === 'list' && <Upcoming days={daysBetween(from, to)} on={on} today={today} />}

      <Muted style={{ fontSize: 13 }}>{tcal.hint}</Muted>
    </View>
  );
}

function DayCell({ day, events, inMonth, selected, today, onPress }: { day: string; events: CalEvent[]; inMonth: boolean; selected: boolean; today: boolean; onPress: () => void }) {
  const c = usePalette();
  const marks = events.filter((e) => !e.daily);
  const label = tcal.dayLabel(date(day, { weekday: 'long', day: 'numeric', month: 'long' }), events.length);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={selected}
      onPress={onPress}
      style={{ flex: 1, minHeight: size.tap + 6, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: radius.md, backgroundColor: selected ? c.accent : 'transparent', opacity: inMonth ? 1 : 0.4 }}>
      <View style={{ width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: today && !selected ? 1.5 : 0, borderColor: c.accent }}>
        <Body style={{ fontSize: 15, color: selected ? c.onAccent : c.ink }}>{Number(day.slice(8))}</Body>
      </View>
      <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
        {marks.slice(0, 3).map((e) => (
          <View key={e.key} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: selected ? c.onAccent : colorOf(c, e), opacity: e.done ? 0.45 : 1 }} />
        ))}
      </View>
    </Pressable>
  );
}

/** One day: its heading, what falls on it, and adding to it. */
function DayList({ day, events, today, compact, narrow }: { day: string; events: CalEvent[]; today: string; compact?: boolean; narrow?: boolean }) {
  const c = usePalette();
  const name = upper(date(day, narrow ? { weekday: 'short', day: 'numeric' } : compact ? { weekday: 'long', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' }));
  return (
    <View testID="calendar-day" style={{ gap: space.sm }}>
      <Row style={{ gap: space.sm }}>
        {narrow ? (
          <Mono numberOfLines={1} style={{ fontSize: 12, color: day === today ? c.accent : c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>
            {name}
          </Mono>
        ) : (
          <Eyebrow>{day === today ? `${tcal.today} · ${name}` : name}</Eyebrow>
        )}
      </Row>
      {events.length ? (
        <Card style={narrow ? { padding: space.sm, gap: 0 } : { paddingVertical: space.xs, gap: 0 }}>
          {events.map((e, i) => (
            <EventRow key={e.key} e={e} first={i === 0} narrow={narrow} />
          ))}
        </Card>
      ) : compact ? null : (
        <Muted>{tcal.nothing}</Muted>
      )}
      {!compact && (
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          <Button compact variant="soft" icon="add" label={tcal.addReminder} onPress={() => router.push(`/reminder?day=${day}` as Href)} />
          <Button compact variant="soft" icon="medkit-outline" label={tcal.addAppointment} onPress={() => router.push(`/reminder?kind=appointment&day=${day}` as Href)} />
        </Row>
      )}
    </View>
  );
}

function EventRow({ e, first, narrow }: { e: CalEvent; first: boolean; narrow?: boolean }) {
  const c = usePalette();
  const color = colorOf(c, e);
  const when = e.at !== undefined ? clock(e.at) : tcal.allDay;
  const note = e.done ? tcal.done : e.late ? tcal.late : e.proposed ? tcal.proposed : e.kind === 'goal' ? tcal.target : e.kind === 'chapter' ? [tcal.chapter, e.sub].join(' · ') : e.sub;
  // A column of the week on a computer: the hour above, the title below, its colour on the side.
  if (narrow)
    return (
      <Pressable
        testID="calendar-event"
        accessibilityRole="button"
        onPress={() => open(e)}
        style={({ pressed }) => ({ gap: 2, paddingVertical: space.sm, paddingLeft: space.sm, borderLeftWidth: 3, borderLeftColor: color, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: pressed ? 0.6 : e.done ? 0.6 : 1 })}>
        <Mono numberOfLines={1} style={{ fontSize: 11, color: e.late ? c.danger : c.muted }}>{e.late ? `${when} · ${tcal.late}` : when}</Mono>
        <Body numberOfLines={3} style={{ fontSize: 14, color: e.done ? c.muted : c.ink, textDecorationLine: e.done ? 'line-through' : 'none', fontStyle: e.proposed ? 'italic' : 'normal' }}>
          {titleOf(e)}
        </Body>
      </Pressable>
    );
  return (
    <Pressable
      testID="calendar-event"
      accessibilityRole="button"
      onPress={() => open(e)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingVertical: space.sm, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: pressed ? 0.6 : 1 })}>
      <Mono numberOfLines={1} style={{ width: 56, fontSize: 11, color: c.muted }}>{when}</Mono>
      <View style={{ width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bgMuted }}>
        <Icon aria-hidden name={iconOf(e)} size={16} color={color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Body numberOfLines={2} style={{ fontSize: 15, color: e.done ? c.muted : c.ink, textDecorationLine: e.done ? 'line-through' : 'none', fontStyle: e.proposed ? 'italic' : 'normal' }}>
          {titleOf(e)}
        </Body>
        {note ? (
          <Mono numberOfLines={1} style={{ fontSize: 11, color: e.late ? c.danger : c.muted }}>
            {e.daily ? `${tcal.daily} · ${note}` : note}
          </Mono>
        ) : e.daily ? (
          <Mono style={{ fontSize: 11, color: c.muted }}>{tcal.daily}</Mono>
        ) : null}
      </View>
    </Pressable>
  );
}

/** What comes back every day, once for the whole week. */
function Daily({ events }: { events: CalEvent[] }) {
  const c = usePalette();
  const seen = new Map<string, CalEvent>();
  for (const e of events) if (e.daily && e.reminderId && !seen.has(e.reminderId)) seen.set(e.reminderId, e);
  if (!seen.size) return null;
  return (
    <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
      <Icon aria-hidden name="repeat" size={16} color={c.muted} />
      <Muted style={{ fontSize: 13, flexShrink: 1 }}>{`${tcal.daily} : ${[...seen.values()].map((e) => `${titleOf(e)} ${e.at !== undefined ? clock(e.at) : ''}`.trim()).join(' · ')}`}</Muted>
    </Row>
  );
}

function Upcoming({ days, on, today }: { days: string[]; on: (d: string) => CalEvent[]; today: string }) {
  const shown = days.map((d) => [d, on(d).filter((e) => !e.daily)] as const).filter(([, l]) => l.length);
  return (
    <View style={{ gap: space.lg }}>
      <Daily events={on(today)} />
      {shown.length ? shown.map(([d, l]) => <DayList key={d} day={d} events={l} today={today} compact />) : <Muted>{tcal.nothingAhead}</Muted>}
    </View>
  );
}
