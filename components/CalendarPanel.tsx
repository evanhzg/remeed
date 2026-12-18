import { type Href, router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { accentOf, Segments } from '@/components/GoalsBits';
import { ItemIcon } from '@/components/ItemIcon';
import { openEditor, reminderIcon } from '@/components/Reminders';
import { scrollerOf } from '@/components/Reorder';
import { Body, Button, Card, Eyebrow, Icon, Mono, Muted, Row, useIsDesktop, usePalette } from '@/components/ui';
import { type Palette, radius, size, space } from '@/constants/theme';
import { addMonths, calendar, type CalEvent, daysBetween, monthGrid, monthOf, weekOf } from '@/lib/calendar';
import { moveOf, type Move } from '@/lib/calendarMove';
import { tcal } from '@/lib/calendarText';
import { dayKey } from '@/lib/diabetes';
import { useGoals } from '@/lib/goalsStore';
import { dateLocale, t, tName } from '@/lib/i18n';
import { addDays, startOfDay } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';
import { usePump } from '@/lib/usePump';

type Mode = 'month' | 'week' | 'list';

/** An event being moved: under the finger (`live`), or picked and waiting for a tap on a day. */
type Drag = { e: CalEvent; x: number; y: number; over?: string; live: boolean };
type MoveApi = { drag: Drag | null; movable: (e: CalEvent) => boolean; press: (e: CalEvent, ev: PointerEvent) => void; drop: (day: string) => void; clicked: () => boolean };
const MoveCtx = createContext<MoveApi | null>(null);
const useMove = () => useContext(MoveCtx);

/** No text selection or iOS callout while holding an event. */
const holdable = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

/** The day under a point of the screen: cells and day lists carry it (web). */
function dayAt(x: number, y: number): string | undefined {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  return el?.closest('[data-day]')?.getAttribute('data-day') ?? undefined;
}
const noScroll = (t: TouchEvent) => t.preventDefault();
/** Closer than this to the top or bottom of the window, the page scrolls along with a moved event. */
const EDGE = 96;

/** A day under the finger: web only, as data-day. */
const dayData = (day: string) => ({ dataSet: { day } }) as object;

function apply(m: Move, which: 'patch' | 'undo') {
  if (m.store === 'reminder') useReminders.getState().update(m.id, m[which]);
  else if (m.store === 'step') useGoals.getState().editStep(m.id, m[which]);
  else useGoals.getState().editGoal(m.id, m[which]);
}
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

function iconOf(e: CalEvent): string {
  const goal = e.goalId && e.kind === 'goal' ? useGoals.getState().goals.find((g) => g.id === e.goalId) : undefined;
  if (e.kind === 'goal') return goal?.icon ?? 'flag-outline';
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
  // Moving events: hold one (or drag it with a mouse) onto a day, or let go and tap the day.
  const [drag, setDrag] = useState<Drag | null>(null);
  const swallow = useRef(false);
  const data = { reminders, steps, goals };
  const dropOn = (e: CalEvent, to: string) => {
    setDrag(null);
    const m = to === e.day ? undefined : moveOf(e, to, data);
    if (!m) return;
    apply(m, 'patch');
    const title = titleOf(e);
    useToast.getState().show({ text: tcal.moved(title, date(to, { weekday: 'short', day: 'numeric', month: 'short' })), action: tcal.undo, onUndo: () => apply(m, 'undo') });
    if (mode === 'month') pick(to);
  };
  const api: MoveApi = {
    drag,
    movable: (e) => Platform.OS === 'web' && !!moveOf(e, e.day === today ? addDays(today, 1) : today, data),
    drop: (to) => drag && dropOn(drag.e, to),
    clicked: () => swallow.current,
    press: (e, ev) => {
      if (ev.button > 0) return;
      const sx = ev.clientX;
      const sy = ev.clientY;
      const touch = ev.pointerType !== 'mouse';
      const scroller = scrollerOf(ev.target as HTMLElement);
      const last = { x: sx, y: sy };
      let started = false;
      // Near an edge, the page scrolls on its own, so a day out of sight can be reached.
      const edge = setInterval(() => {
        if (!started) return;
        // Only once the finger went that way: starting near the bottom does not scroll.
        const dy = last.y < EDGE && last.y < sy - 40 ? -12 : last.y > window.innerHeight - EDGE && last.y > sy + 40 ? 12 : 0;
        if (!dy) return;
        if (scroller) scroller.scrollBy(0, dy);
        else window.scrollBy(0, dy);
        setDrag((d) => d && { ...d, over: dayAt(last.x, last.y) });
      }, 16);
      const begin = (x: number, y: number) => {
        started = true;
        swallow.current = true;
        document.addEventListener('touchmove', noScroll, { passive: false });
        setDrag({ e, x, y, live: true });
      };
      const move = (m: PointerEvent) => {
        last.x = m.clientX;
        last.y = m.clientY;
        if (!started) {
          const far = Math.hypot(m.clientX - sx, m.clientY - sy);
          // A finger moving before the hold is a scroll; a mouse moving is a drag.
          if (touch) return far > 8 ? end() : undefined;
          if (far < 6) return;
          begin(m.clientX, m.clientY);
        }
        setDrag((d) => d && { ...d, x: m.clientX, y: m.clientY, over: dayAt(m.clientX, m.clientY) });
      };
      const up = (u: PointerEvent) => {
        end();
        if (!started) return;
        setTimeout(() => (swallow.current = false), 60);
        const to = dayAt(u.clientX, u.clientY);
        if (to && to !== e.day) dropOn(e, to);
        else setDrag((d) => d && { ...d, live: false, over: undefined });
      };
      const cancel = () => {
        end();
        if (started) setDrag(null);
        swallow.current = false;
      };
      const timer = touch ? setTimeout(() => begin(sx, sy), 350) : undefined;
      function end() {
        clearTimeout(timer);
        clearInterval(edge);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        document.removeEventListener('touchmove', noScroll);
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
    },
  };
  useEffect(() => {
    if (!drag || drag.live || Platform.OS !== 'web') return;
    const key = (k: KeyboardEvent) => k.key === 'Escape' && setDrag(null);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [drag]);

  const showsToday = mode === 'list' || (mode === 'month' ? month === monthOf(today) && day === today : week.includes(today));
  const heading =
    mode === 'month'
      ? upper(date(`${month}-01`, { month: 'long', year: 'numeric' }))
      : mode === 'week'
        ? `${date(week[0], { day: 'numeric', month: 'short' })} – ${date(week[6], { day: 'numeric', month: 'short', year: 'numeric' })}`
        : tcal.modes.list;

  return (
    <MoveCtx.Provider value={api}>
    <View testID="calendar" style={{ gap: space.lg }}>
      {drag && !drag.live && (
        <Card testID="calendar-moving" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderWidth: 1.5, borderColor: c.accent }}>
          <Icon aria-hidden name="move-outline" size={18} color={c.accent} />
          <Body style={{ flex: 1, fontSize: 14 }}>{tcal.pick(titleOf(drag.e))}</Body>
          <Button compact variant="ghost" label={tcal.cancel} onPress={() => setDrag(null)} />
        </Card>
      )}
      {drag?.live && (
        <View
          pointerEvents="none"
          style={{ position: 'fixed' as 'absolute', zIndex: 50, left: drag.x + 14, top: drag.y - 44, maxWidth: 220, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: c.ink, boxShadow: '0 6px 18px rgba(0,0,0,.25)' }}>
          <Body numberOfLines={1} style={{ fontSize: 14, color: c.bg }}>{titleOf(drag.e)}</Body>
        </View>
      )}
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
    </MoveCtx.Provider>
  );
}

function DayCell({ day, events, inMonth, selected, today, onPress }: { day: string; events: CalEvent[]; inMonth: boolean; selected: boolean; today: boolean; onPress: () => void }) {
  const c = usePalette();
  const mv = useMove();
  const marks = events.filter((e) => !e.daily);
  const label = tcal.dayLabel(date(day, { weekday: 'long', day: 'numeric', month: 'long' }), events.length);
  const target = mv?.drag?.over === day && day !== mv.drag.e.day;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={selected}
      {...dayData(day)}
      onPress={() => (mv?.drag && !mv.drag.live ? mv.drop(day) : onPress())}
      style={{ flex: 1, minHeight: size.tap + 6, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: radius.md, borderWidth: 1.5, borderColor: target ? c.accent : 'transparent', backgroundColor: target ? c.accentSoft : selected ? c.accent : 'transparent', opacity: inMonth ? 1 : 0.4 }}>
      <View style={{ width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: today && !selected ? 1.5 : 0, borderColor: c.accent }}>
        <Body style={{ fontSize: 15, color: selected && !target ? c.onAccent : c.ink }}>{Number(day.slice(8))}</Body>
      </View>
      <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
        {marks.slice(0, 3).map((e) => (
          <View key={e.key} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: selected && !target ? c.onAccent : colorOf(c, e), opacity: e.done ? 0.45 : 1 }} />
        ))}
      </View>
    </Pressable>
  );
}

/** One day: its heading, what falls on it, and adding to it. */
function DayList({ day, events, today, compact, narrow }: { day: string; events: CalEvent[]; today: string; compact?: boolean; narrow?: boolean }) {
  const c = usePalette();
  const mv = useMove();
  const target = !!mv?.drag && mv.drag.over === day && day !== mv.drag.e.day;
  const name = upper(date(day, narrow ? { weekday: 'short', day: 'numeric' } : compact ? { weekday: 'long', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' }));
  return (
    <View testID="calendar-day" {...dayData(day)} style={{ gap: space.sm, borderRadius: radius.md, outlineWidth: target ? 2 : 0, outlineStyle: 'solid', outlineColor: c.accent, outlineOffset: 4 } as object}>
      <Row style={{ gap: space.sm }}>
        {narrow ? (
          <Mono numberOfLines={1} style={{ fontSize: 12, color: day === today ? c.accent : c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>
            {name}
          </Mono>
        ) : (
          <Eyebrow>{day === today ? `${tcal.today} · ${name}` : name}</Eyebrow>
        )}
        {mv?.drag && !mv.drag.live && mv.drag.e.day !== day && (
          <Button compact variant="soft" icon="arrow-down" label={tcal.putHere} accessibilityLabel={`${tcal.putHere} : ${name}`} onPress={() => mv.drop(day)} style={{ marginLeft: 'auto' }} />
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
  const mv = useMove();
  const movable = !!mv?.movable(e);
  const moving = mv?.drag?.e.key === e.key;
  const hold = movable ? ({ onPointerDown: (ev: { nativeEvent: PointerEvent }) => mv!.press(e, ev.nativeEvent) } as object) : null;
  const tap = () => {
    if (mv?.clicked()) return;
    open(e);
  };
  const color = colorOf(c, e);
  const when = e.at !== undefined ? clock(e.at) : tcal.allDay;
  const note = e.done ? tcal.done : e.late ? tcal.late : e.proposed ? tcal.proposed : e.kind === 'goal' ? tcal.target : e.kind === 'chapter' ? [tcal.chapter, e.sub].join(' · ') : e.sub;
  // A column of the week on a computer: the hour above, the title below, its colour on the side.
  if (narrow)
    return (
      <Pressable
        testID="calendar-event"
        accessibilityRole="button"
        onPress={tap}
        {...hold}
        style={({ pressed }) => [{ gap: 2, paddingVertical: space.sm, paddingLeft: space.sm, borderLeftWidth: 3, borderLeftColor: color, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: moving ? 0.35 : pressed ? 0.6 : e.done ? 0.6 : 1 }, movable && holdable]}>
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
      onPress={tap}
      {...hold}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingVertical: space.sm, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: moving ? 0.35 : pressed ? 0.6 : 1 }, movable && holdable]}>
      <Mono numberOfLines={1} style={{ width: 56, fontSize: 11, color: c.muted }}>{when}</Mono>
      <View style={{ width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bgMuted }}>
        <ItemIcon name={iconOf(e)} size={16} color={color} />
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
