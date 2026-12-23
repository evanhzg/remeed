// Moving calendar events: hold one (or drag it with a mouse) onto a day, or let go and tap the day.

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { scrollerOf } from '@/components/Reorder';
import type { CalEvent } from '@/lib/calendar';
import { moveOf, type Move } from '@/lib/calendarMove';
import { useCalendarPrefs } from '@/lib/calendarStore';
import { tcal, titleOf } from '@/lib/calendarText';
import type { Goal, Step } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { dateLocale } from '@/lib/i18n';
import { addDays, type Reminder, startOfDay } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useToast } from '@/lib/toast';

/** An event being moved: under the finger (`live`), or picked and waiting for a tap on a day. */
export type Drag = { e: CalEvent; x: number; y: number; over?: string; live: boolean };
export type MoveApi = { drag: Drag | null; movable: (e: CalEvent) => boolean; press: (e: CalEvent, ev: PointerEvent) => void; drop: (day: string) => void; clicked: () => boolean };
export const MoveCtx = createContext<MoveApi | null>(null);
export const useMove = () => useContext(MoveCtx);

/** No text selection or iOS callout while holding an event. */
export const holdable = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

/** The day under a point of the screen: cells and day lists carry it (web). */
function dayAt(x: number, y: number): string | undefined {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  return el?.closest('[data-day]')?.getAttribute('data-day') ?? undefined;
}
const noScroll = (t: TouchEvent) => t.preventDefault();
/** Closer than this to the top or bottom of the window, the page scrolls along with a moved event. */
const EDGE = 96;

/** A day under the finger: web only, as data-day. */
export const dayData = (day: string) => ({ dataSet: { day } }) as object;

function apply(m: Move, which: 'patch' | 'undo') {
  if (m.store === 'reminder') useReminders.getState().update(m.id, m[which]);
  else if (m.store === 'step') useGoals.getState().editStep(m.id, m[which]);
  else useGoals.getState().editGoal(m.id, m[which]);
}
type Data = { reminders: Reminder[]; steps: Step[]; goals: Goal[] };

/** `onDropped`: the day an event was just moved to. */
export function useCalendarDrag({ reminders, steps, goals, today, onDropped }: Data & { today: string; onDropped: (day: string) => void }): { api: MoveApi; cancel: () => void } {
  const setMoved = useCalendarPrefs((s) => s.setMoved);
  const [drag, setDrag] = useState<Drag | null>(null);
  const swallow = useRef(false);
  const data = { reminders, steps, goals };
  const dropOn = (e: CalEvent, to: string) => {
    setDrag(null);
    const m = to === e.day ? undefined : moveOf(e, to, data);
    if (!m) return;
    apply(m, 'patch');
    const title = titleOf(e);
    useToast.getState().show({ text: tcal.moved(title, new Date(startOfDay(to)).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' })), action: tcal.undo, onUndo: () => apply(m, 'undo') });
    setMoved();
    onDropped(to);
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
  return { api, cancel: () => setDrag(null) };
}
