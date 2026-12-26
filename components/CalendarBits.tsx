// The calendar's pieces: its header, day cells, day lists and their rows.

import { type Href, router } from 'expo-router';
import { useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, Pressable, View } from 'react-native';
import { accentOf } from '@/components/GoalsBits';
import { ItemIcon } from '@/components/ItemIcon';
import { openEditor, reminderIcon } from '@/components/Reminders';
import { dayData, holdable, useMove } from '@/components/useCalendarDrag';
import { Body, Button, Card, Eyebrow, Icon, IconButton, Mono, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, type Palette, radius, size, space } from '@/constants/theme';
import { type CalEvent, monthOf, forCell, standsOut } from '@/lib/calendar';
import { CALENDAR_VIEWS, type CalendarView } from '@/lib/calendarStore';
import { tcal, titleOf } from '@/lib/calendarText';
import { useGoals } from '@/lib/goalsStore';
import { dateLocale, tName } from '@/lib/i18n';
import { startOfDay } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { listDate } from '@/lib/dates';

export const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(startOfDay(day)).toLocaleDateString(dateLocale, o);
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clock = (at: number) => new Date(at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });

const VIEW_ICONS = { month: 'grid-outline', week: 'calendar-number-outline', list: 'list-outline' } as const;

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

/** One line: the arrows around what is shown (a tap on it goes back to today), then the choice of view. */
export function CalendarHeader({ view, title, year, away, onView, onMove, onToday }: { view: CalendarView; title: string; year?: string; away: boolean; onView: (v: CalendarView) => void; onMove: (n: number) => void; onToday: () => void }) {
  const c = usePalette();
  const arrows = view !== 'list';
  // Two short lines in a fixed height: the chip comes and goes without moving the page.
  const inside = (
    <>
      <Body testID="calendar-heading" numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 16, lineHeight: 22 }}>
        {title}
      </Body>
      {year || away ? (
        <Row style={{ gap: 6 }}>
          {year ? <Mono style={{ fontSize: 13, color: c.muted }}>{year}</Mono> : null}
          {away ? (
            <View style={{ paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: c.accentSoft }}>
              <Body numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: c.accentText }}>{tcal.today}</Body>
            </View>
          ) : null}
        </Row>
      ) : null}
    </>
  );
  const box = { flex: 1, minWidth: 0, minHeight: size.tap, justifyContent: 'center', alignItems: arrows ? 'center' : 'flex-start' } as const;
  return (
    <Row style={{ gap: 0 }}>
      {arrows && <IconButton tone="ghost" icon="chevron-back" label={tcal.prev[view]} onPress={() => onMove(-1)} />}
      {away ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tcal.today} onPress={onToday} style={({ pressed }) => [box, { opacity: pressed ? 0.6 : 1 }]}>
          {inside}
        </Pressable>
      ) : (
        <View style={box}>{inside}</View>
      )}
      {arrows && <IconButton tone="ghost" icon="chevron-forward" label={tcal.next[view]} onPress={() => onMove(1)} />}
      <View style={{ flexDirection: 'row', marginLeft: space.xs, padding: 2, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
        {CALENDAR_VIEWS.map((k) => {
          const on = k === view;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={tcal.modes[k]}
              {...pressedState(on)}
              onPress={() => onView(k)}
              style={{ width: size.icon, height: size.icon, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent' }}>
              <Icon name={VIEW_ICONS[k]} size={20} color={on ? c.ink : c.muted} />
            </Pressable>
          );
        })}
      </View>
    </Row>
  );
}

/** What is being moved: the line that waits for a tap on a day, or the label under the finger. */
export function Moving({ onCancel }: { onCancel: () => void }) {
  const c = usePalette();
  const drag = useMove()?.drag;
  if (!drag) return null;
  if (!drag.live)
    return (
      <Card testID="calendar-moving" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderWidth: 1.5, borderColor: c.accent }}>
        <Icon aria-hidden name="move-outline" size={18} color={c.accent} />
        <Body style={{ flex: 1, fontSize: 14 }}>{tcal.pick(titleOf(drag.e))}</Body>
        <Button compact variant="ghost" label={tcal.cancel} onPress={onCancel} />
      </Card>
    );
  return (
    <View
      pointerEvents="none"
      style={{ position: 'fixed' as 'absolute', zIndex: 50, left: drag.x + 14, top: drag.y - 44, maxWidth: 220, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: c.ink, boxShadow: '0 6px 18px rgba(0,0,0,.25)' }}>
      <Body numberOfLines={1} style={{ fontSize: 14, color: c.bg }}>{titleOf(drag.e)}</Body>
    </View>
  );
}

/** Sideways further than this, and clearly more than up or down, is a swipe. */
const SWIPE = 56;
/** The browser keeps up and down for itself; sideways is ours. */
const panY = Platform.OS === 'web' ? ({ touchAction: 'pan-y pinch-zoom' } as object) : null;

/** The month as weeks of day cells; a swipe changes month. */
export function MonthGrid({ grid, month, day, today, on, onPick, onSwipe, titles }: { grid: string[]; month: string; day: string; today: string; on: (d: string) => CalEvent[]; onPick: (d: string) => void; onSwipe: (n: number) => void; /** Room in the cells for what each day holds. */ titles?: boolean }) {
  const c = usePalette();
  const start = useRef<{ x: number; y: number } | null>(null);
  const point = (ev: GestureResponderEvent) => {
    const p = ev.nativeEvent.changedTouches[0];
    return { x: p.pageX, y: p.pageY };
  };
  return (
    <View
      testID="calendar-month"
      style={panY}
      onTouchStart={(ev) => (start.current = point(ev))}
      onTouchCancel={() => (start.current = null)}
      onTouchEnd={(ev) => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        const to = point(ev);
        const dx = to.x - from.x;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > 2 * Math.abs(to.y - from.y)) onSwipe(dx < 0 ? 1 : -1);
      }}>
      <Card style={{ padding: space.sm, gap: 2 }}>
        <View style={{ flexDirection: 'row' }}>
          {grid.slice(0, 7).map((d) => (
            <Mono key={d} aria-hidden style={{ flex: 1, textAlign: 'center', fontSize: 13, color: c.muted, paddingVertical: 2 }}>
              {date(d, { weekday: 'narrow' })}
            </Mono>
          ))}
        </View>
        {Array.from({ length: grid.length / 7 }, (_, w) => (
          <View key={w} style={{ flexDirection: 'row' }}>
            {grid.slice(w * 7, w * 7 + 7).map((d) => (
              <DayCell key={d} day={d} events={on(d)} dim={monthOf(d) !== month} selected={d === day} today={d === today} titles={titles} onPress={() => onPick(d)} />
            ))}
          </View>
        ))}
      </Card>
    </View>
  );
}

/** How many titles a day of the month shows before "+n". */
const CELL_TITLES = 2;

/** One day to tap: its number and a dot per thing, or with `titles` the first ones written out. `weekday`: its letter above, in the week's strip. */
export function DayCell({ day, events, dim, selected, today, weekday, titles, onPress }: { day: string; events: CalEvent[]; dim?: boolean; selected: boolean; today: boolean; weekday?: boolean; titles?: boolean; onPress: () => void }) {
  const c = usePalette();
  const mv = useMove();
  // With titles, what has a time comes first; the dots keep the day's own order.
  const marks = titles ? forCell(events) : events.filter(standsOut);
  const label = tcal.dayLabel(date(day, { weekday: 'long', day: 'numeric', month: 'long' }), events.length);
  const target = mv?.drag?.over === day && day !== mv.drag.e.day;
  const filled = selected && !target;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={selected}
      {...dayData(day)}
      onPress={() => (mv?.drag && !mv.drag.live ? mv.drop(day) : onPress())}
      style={{ flex: 1, minWidth: 0, minHeight: titles ? 76 : size.icon, alignItems: 'center', justifyContent: titles ? 'flex-start' : 'center', gap: 2, paddingVertical: weekday ? space.xs : 0, borderRadius: radius.md, borderWidth: 1.5, borderColor: target ? c.accent : 'transparent', backgroundColor: target ? c.accentSoft : selected ? c.accent : 'transparent', opacity: dim ? 0.4 : 1 }}>
      {weekday ? <Mono aria-hidden style={{ fontSize: 13, color: filled ? c.onAccent : c.muted }}>{date(day, { weekday: 'narrow' })}</Mono> : null}
      {/* Today is a ringed number, the chosen day a filled cell: both can be seen at once. */}
      <View style={{ width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: today ? 1.5 : 0, borderColor: filled ? c.onAccent : c.accent, backgroundColor: today && !selected ? c.accentSoft : 'transparent' }}>
        <Body style={{ fontSize: 15, fontFamily: today ? font.textSemi : font.text, color: filled ? c.onAccent : today ? c.accentText : c.ink }}>{Number(day.slice(8))}</Body>
      </View>
      {titles ? (
        <View aria-hidden style={{ alignSelf: 'stretch', gap: 1, paddingHorizontal: 2, paddingBottom: 2 }}>
          {marks.slice(0, CELL_TITLES).map((e) => (
            <Body key={e.key} numberOfLines={2} testID="cell-title" style={{ fontSize: 13, lineHeight: 16, paddingLeft: 3, borderLeftWidth: 2, borderLeftColor: filled ? c.onAccent : colorOf(c, e), color: filled ? c.onAccent : c.ink, opacity: e.done ? 0.55 : 1, textDecorationLine: e.done ? 'line-through' : 'none' }}>
              {/* A cell is narrow: a change is the item's name alone, a run-out keeps a short word to tell them apart. */}
              {e.kind === 'runout' ? tcal.runsOutShort(tName(e.title)) : e.kind === 'change' ? tName(e.title) : titleOf(e)}
            </Body>
          ))}
          {marks.length > CELL_TITLES ? <Mono style={{ fontSize: 13, color: filled ? c.onAccent : c.muted }}>{`+${marks.length - CELL_TITLES}`}</Mono> : null}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
          {marks.slice(0, 3).map((e) => (
            <View key={e.key} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: filled ? c.onAccent : colorOf(c, e), opacity: e.done ? 0.45 : 1 }} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

/**
 * One day: its heading and what falls on it. In full (the chosen day), what comes back every day is
 * folded on one line and something can be added; `compact` is just the lines given.
 */
export function DayList({ day, events, today, compact, narrow, plain }: { day: string; events: CalEvent[]; today: string; compact?: boolean; narrow?: boolean; plain?: boolean }) {
  const c = usePalette();
  const mv = useMove();
  // Kept by day: another day starts folded again.
  const [daily, setDaily] = useState<string>();
  const [adding, setAdding] = useState<string>();
  const target = !!mv?.drag && mv.drag.over === day && day !== mv.drag.e.day;
  const full = listDate(startOfDay(day), Date.now(), true);
  // A column of the week sits under a header that says the month; a list of days doesn't.
  const name = narrow ? upper(date(day, { weekday: 'short', day: 'numeric' })) : upper(compact ? listDate(startOfDay(day), Date.now(), true) : full);
  const lines = compact ? events : events.filter(standsOut);
  const folded = compact ? [] : events.filter((e) => !standsOut(e));
  const card = (list: CalEvent[]) => (
    <Card style={narrow ? { padding: space.sm, gap: 0 } : { paddingVertical: space.xs, gap: 0 }}>
      {list.map((e, i) => (
        <EventRow key={e.key} e={e} first={i === 0} narrow={narrow} />
      ))}
    </Card>
  );
  return (
    <View testID="calendar-day" {...dayData(day)} style={{ gap: space.sm, borderRadius: radius.md, outlineWidth: target ? 2 : 0, outlineStyle: 'solid', outlineColor: c.accent, outlineOffset: 4 } as object}>
      <Row style={{ gap: space.sm }}>
        {narrow ? (
          <Mono numberOfLines={1} style={{ fontSize: 13, color: day === today ? c.accent : c.muted }}>
            {name}
          </Mono>
        ) : (
          <Eyebrow>{day === today && !plain ? `${tcal.today} · ${full}` : name}</Eyebrow>
        )}
        {mv?.drag && !mv.drag.live && mv.drag.e.day !== day && (
          <Button compact variant="soft" icon="arrow-down" label={tcal.putHere} accessibilityLabel={`${tcal.putHere} : ${name}`} onPress={() => mv.drop(day)} style={{ marginLeft: 'auto' }} />
        )}
      </Row>
      {lines.length ? card(lines) : compact || folded.length ? null : <Muted>{tcal.nothing}</Muted>}
      {folded.length > 0 && (
        <Pressable accessibilityRole="button" aria-expanded={daily === day} onPress={() => setDaily(daily === day ? undefined : day)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.icon }}>
          <Icon aria-hidden name="repeat" size={16} color={c.muted} />
          <Muted style={{ flex: 1 }}>{tcal.dailyCount(folded.length)}</Muted>
          <Icon aria-hidden name={daily === day ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
        </Pressable>
      )}
      {folded.length > 0 && daily === day && card(folded)}
      {!compact && (
        <>
          <Button compact variant="soft" icon="add" label={tcal.add} aria-expanded={adding === day} onPress={() => setAdding(adding === day ? undefined : day)} style={{ alignSelf: 'flex-start' }} />
          {adding === day && (
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <Button compact variant="soft" icon="notifications-outline" label={tcal.addReminder} onPress={() => router.push(`/reminder?day=${day}` as Href)} />
              <Button compact variant="soft" icon="medkit-outline" label={tcal.addAppointment} onPress={() => router.push(`/reminder?kind=appointment&day=${day}` as Href)} />
            </Row>
          )}
        </>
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
        <Mono numberOfLines={1} style={{ fontSize: 13, color: e.late ? c.danger : c.muted }}>{e.late ? `${when} · ${tcal.late}` : when}</Mono>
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
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingVertical: space.sm, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: moving ? 0.35 : pressed || e.done ? 0.6 : 1 }, movable && holdable]}>
      <Mono numberOfLines={1} style={{ width: 56, fontSize: 13, color: c.muted }}>{when}</Mono>
      <View style={{ width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bgMuted }}>
        <ItemIcon name={iconOf(e)} size={16} color={color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Body style={{ fontSize: 15, color: e.done ? c.muted : c.ink, textDecorationLine: e.done ? 'line-through' : 'none', fontStyle: e.proposed ? 'italic' : 'normal' }}>
          {titleOf(e)}
        </Body>
        {note ? (
          <Mono numberOfLines={1} style={{ fontSize: 13, color: e.late ? c.danger : c.muted }}>
            {e.daily ? `${tcal.daily} · ${note}` : note}
          </Mono>
        ) : e.daily ? (
          <Mono style={{ fontSize: 13, color: c.muted }}>{tcal.daily}</Mono>
        ) : null}
      </View>
    </Pressable>
  );
}

/** What comes back every day, once for the whole week. */
export function Daily({ events }: { events: CalEvent[] }) {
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
