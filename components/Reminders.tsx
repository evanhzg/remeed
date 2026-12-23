import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router } from 'expo-router';
import { createElement } from 'react';
import { Linking, Platform, Pressable, Switch, View } from 'react-native';
import { ItemIcon } from '@/components/ItemIcon';
import { LearnOffer } from '@/components/LearnOffer';
import { Body, Button, Card, Field, Mono, Pill, Row, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import type { Level } from '@/lib/predict';
import { clock } from '@/components/diabetes';
import { completeReminder, uncompleteReminder } from '@/lib/consumeActions';
import { basalWords, dateLocale, num, t, tappt, tcs, tl, tName } from '@/lib/i18n';
import { tfl } from '@/lib/flowText';
import { tin } from '@/lib/insistText';
import { CHECK_IN, consumes, cycleDays, hasAt, isRoutine, type Reminder, type Resolved, isOnce, typeTime } from '@/lib/reminders';
import { typeOf } from '@/lib/itemTypes';
import { listKindFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import type { Item } from '@/lib/predict';
import { useToast } from '@/lib/toast';
import { exportIcs } from '@/lib/remindersExport';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';

const ICONS: Record<Reminder['kind'], IconName> = {
  basal: 'eyedrop-outline',
  check: 'water-outline',
  change: 'refresh',
  appointment: 'medkit-outline',
  custom: 'notifications-outline',
};

/** Its own icon, else its stock item's (a change), else its kind's: a drawn name or an Ionicons one. */
export function reminderIcon(r: Pick<Reminder, 'kind' | 'itemId' | 'icon'>): string {
  if (r.icon) return r.icon;
  if (r.kind === 'change') {
    const item = useStore.getState().items.find((i) => i.id === r.itemId);
    if (item) return item.icon;
  }
  return ICONS[r.kind];
}

export function reminderTitle(r: Resolved): string {
  if (r.kind === 'change') return t.changeOf(tName(r.title));
  if (r.kind === 'basal' && (r.state === 'overdue' || r.state === 'today')) return basalWords(!!r.pump).notTaken;
  return r.title;
}

/** "Today 14:30", "Tomorrow 14:30", "mer. 16 déc. 14:30". */
export function appointmentWhen(r: Resolved): string {
  const at = new Date(r.dueAt!).toISOString();
  if (r.days === 0 && r.state !== 'overdue') return tappt.todayAt(clock(at));
  if (r.days === 1) return tappt.tomorrowAt(clock(at));
  return `${new Date(r.dueAt!).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' })} ${clock(at)}`;
}

export function reminderLabel(r: Resolved): string {
  if (r.skipped) return tin.skipped;
  if (r.laterAt) return tin.again(clock(new Date(r.laterAt).toISOString()));
  if (hasAt(r)) return appointmentWhen(r);
  if (r.state === 'unscheduled') return t.setLastDate;
  if (r.state === 'done') return t.doneToday;
  if (r.kind === 'change') return t.changeIn(r.days ?? 0);
  if (isRoutine(r) && r.days === 0) return r.time!;
  return t.dueIn(r.days ?? 0);
}

export function reminderRepeat(r: Pick<Reminder, 'time' | 'kind' | 'everyDays' | 'everyWeeks' | 'at'>): string {
  if (isRoutine(r)) return t.dailyAt(r.time!, Math.max(1, Math.round(r.everyDays ?? 0)));
  if (r.everyWeeks && r.everyWeeks > 0) return tappt.everyW(Math.round(r.everyWeeks));
  const every = cycleDays(r);
  return every > 0 ? t.everyN(every) : '';
}

export function stateLevel(r: Resolved): Level {
  if (r.state === 'overdue') return 'now';
  if (r.state === 'today' || r.state === 'soon' || r.state === 'unscheduled') return 'soon';
  return 'ok';
}

/**
 * Basal and checks are done by logging; a change by marking the stock item changed.
 * Anything else is done in place: a reminder linked to a stock item (an intake) also takes
 * its dose out of the stock, once, with a toast to undo. `at`: the ring it answers, when that isn't today's.
 */
export function markDone(r: Reminder, at?: number) {
  if (r.kind === 'basal') return router.push('/log?insulin=basal' as Href);
  if (r.kind === 'check') return router.push('/log' as Href);
  // Done once the check-in is saved (careStore.ts).
  if (r.preset === CHECK_IN) return router.push('/check' as Href);
  if (r.kind === 'change' && r.itemId) return useStore.getState().markChanged(r.itemId);
  const done = completeReminder(r, at);
  const item = done.move && useStore.getState().items.find((i) => i.id === done.move!.itemId);
  if (done.move && item) {
    const empty = item.qty <= 0;
    useToast.getState().show({
      text: empty ? `${tcs.taken(num(r.uses ?? 1), item.unit)} · ${tcs.emptyNow}` : tcs.taken(num(r.uses ?? 1), item.unit),
      action: tcs.undo,
      onUndo: done.undo,
      extra: empty
        ? {
            label: tcs.toListNamed(targetListName(item)),
            onPress: () => {
              useLists.getState().addStockItem(item.id, tName(item.name));
            },
          }
        : undefined,
    });
  }
  // A custom reminder with an app link (the pharmacy trip) opens it once done.
  if (r.kind === 'custom' && r.link?.startsWith('/')) router.push(r.link as Href);
}

/** The list a stock item would go to ("Pharmacie", "Courses"), by its type. */
export function targetListName(item: Item): string {
  const kind = listKindFor(typeOf(item));
  return useLists.getState().lists.find((l) => l.kind === kind)?.name ?? (kind === 'pharmacy' ? tcs.pharmacy : tl.kinds.groceries);
}

/** A routine done today and linked to the stock can go back to "not taken yet". */
export const canUndo = (r: Resolved) => r.state === 'done' && isRoutine(r) && (consumes(r) || !!r.skipped);

/** Its time has come and it waits for an answer. */
const canLater = (r: Resolved) => (isRoutine(r) || isOnce(r)) && r.state === 'overdue' && r.preset !== CHECK_IN;
const openDue = (id: string) => router.push(`/due?id=${encodeURIComponent(id)}` as Href);

/** Export from a tap; a failure is said out loud instead of doing nothing. */
export function runExport(list: Resolved[], name?: string) {
  exportIcs(list, name).catch(() => (Platform.OS === 'web' ? window.alert(t.exportFailed) : undefined));
}

export const openEditor = (id?: string, kind?: Reminder['kind']) => router.push((id ? `/reminder?id=${id}` : kind ? `/reminder?kind=${kind}` : '/reminder') as Href);

/** Opens a page in a new tab on the web, in the browser on native. */
export function openUrl(url: string) {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else Linking.openURL(url).catch(() => undefined);
}

/**
 * One reminder on one line: what, when, and the one thing to do now. The rest (turning it off, the calendar,
 * the repeat) is in its page, a tap away. `compact`: on Today, without how it repeats. `offer`: may ask to move to the hour it is really done.
 */
export function ReminderRow({ r, compact, offer = true }: { r: Resolved; compact?: boolean; offer?: boolean }) {
  const c = usePalette();
  const update = useReminders((s) => s.update);
  const canDo = r.enabled && r.state !== 'done' && r.state !== 'unscheduled';
  // What is due waits for its answer, loud; what comes later can be done early, quietly.
  const now = r.state === 'overdue' || r.state === 'today';
  const planNext = hasAt(r) && r.state === 'overdue' && !!r.next;
  const undo = canUndo(r);
  const where = hasAt(r) ? [r.practitioner, r.place].filter(Boolean).join(' · ') : '';
  return (
    <Card testID="reminder-row" style={{ paddingVertical: space.sm, gap: space.xs }}>
      <Row style={{ gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => (r.kind === 'change' && r.itemId ? router.push(`/item/${r.itemId}`) : openEditor(r.id))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minHeight: size.tap + 4 }}>
          <View style={{ width: 36, height: 36, borderRadius: radius.pill, backgroundColor: r.state === 'done' ? c.warmSoft : c.bgMuted, alignItems: 'center', justifyContent: 'center' }}>
            {r.state === 'done' ? <Ionicons aria-hidden name="checkmark" size={18} color={c.warm} /> : <ItemIcon name={reminderIcon(r)} size={18} />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontSize: 16 }} numberOfLines={2}>
              {reminderTitle(r)}
            </Body>
            {where ? (
              <Mono style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>
                {where}
              </Mono>
            ) : null}
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <Pill text={reminderLabel(r)} level={stateLevel(r)} />
              {/* "08:15" says it all for something of every day at that time. */}
              {!compact && !(isRoutine(r) && cycleDays(r) <= 1 && now) && reminderRepeat(r) ? <Mono style={{ color: c.muted, fontSize: 12 }}>{reminderRepeat(r)}</Mono> : null}
            </Row>
          </View>
        </Pressable>
        {canLater(r) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tin.laterButton}
            onPress={() => openDue(r.id)}
            style={{ width: size.tap, minHeight: size.tap, marginHorizontal: -space.xs, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons aria-hidden name="time-outline" size={20} color={c.ink} />
          </Pressable>
        ) : null}
        {!r.enabled ? (
          <Button compact variant="soft" label={t.enable} accessibilityLabel={`${t.enable} · ${reminderTitle(r)}`} onPress={() => update(r.id, { enabled: true })} />
        ) : canDo ? (
          now ? (
            <Button compact variant="warm" icon="checkmark" label={planNext ? tappt.planNext : t.markDone} onPress={() => markDone(r)} />
          ) : (
            <Button compact variant="ghost" icon="checkmark" accessibilityLabel={t.markDone} onPress={() => markDone(r)} />
          )
        ) : undo ? (
          <Button compact variant="ghost" icon="arrow-undo" label={tcs.notYet} onPress={() => uncompleteReminder(r)} />
        ) : r.state === 'unscheduled' ? (
          <Button compact variant="soft" icon="calendar-outline" label={t.doneOn} onPress={() => openEditor(r.id)} />
        ) : null}
      </Row>
      {offer ? <LearnOffer r={r} /> : null}
      {planNext && !compact ? (
        <Mono style={{ color: c.muted, fontSize: 12 }}>{tappt.proposed(new Date(r.next!).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + clock(new Date(r.next!).toISOString()))}</Mono>
      ) : null}
    </Card>
  );
}

/** At the foot of a reminder's page: on or off, and a copy for the phone's calendar. */
export function ReminderMore({ id }: { id: string }) {
  const c = usePalette();
  const r = useReminders((s) => s.reminders.find((x) => x.id === id));
  const list = useResolvedReminders();
  if (!r) return null;
  const mine = list.filter((x) => x.id === id);
  return (
    <Card style={{ gap: space.xs, paddingVertical: space.sm }}>
      {/* The switch itself is small on the web: the whole line toggles it. */}
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={tfl.active}
        accessibilityState={{ checked: r.enabled }}
        aria-checked={r.enabled}
        onPress={() => useReminders.getState().update(id, { enabled: !r.enabled })}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: size.tap }}>
        <Body>{tfl.active}</Body>
        <View pointerEvents="none">
          <Switch value={r.enabled} trackColor={{ true: c.accent, false: c.lineDefault }} thumbColor={c.onAccent} {...({ activeThumbColor: c.onAccent } as object)} />
        </View>
      </Pressable>
      {mine.length ? <Button compact variant="ghost" icon="calendar-outline" label={t.addToCalendar} onPress={() => runExport(mine, `remeed-${id}.ics`)} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

/** A day picker: the browser's date input on web, YYYY-MM-DD text on native. */
export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const c = usePalette();
  if (Platform.OS !== 'web') return <Field label={label} value={value} onChangeText={onChange} keyboardType="numbers-and-punctuation" placeholder="2026-12-31" />;
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 140 }}>
      <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</Mono>
      {createElement('input', {
        type: 'date',
        'aria-label': label,
        value,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: {
          minHeight: size.tap,
          padding: `0 ${space.md}px`,
          borderRadius: radius.md,
          border: `1px solid ${c.lineDefault}`,
          background: c.surface,
          color: c.ink,
          fontSize: 16,
          fontFamily: font.text,
          colorScheme: 'light dark',
        },
      })}
    </View>
  );
}

/** A time-of-day input (HH:mm): the browser's time input on web, text on native. */
export function TimeField({ label, value, onChange, onSubmitEditing }: { label: string; value: string; onChange: (time: string) => void; onSubmitEditing?: () => void }) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(next) => onChange(typeTime(next, value))}
      inputMode="numeric"
      keyboardType="number-pad"
      maxLength={5}
      placeholder={tin.hhmm}
      onSubmitEditing={onSubmitEditing}
    />
  );
}
