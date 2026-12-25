import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router } from 'expo-router';
import { createElement, useState } from 'react';
import { Linking, Platform, Pressable, Switch, View } from 'react-native';
import { Fold, FoldCard } from '@/components/Flow';
import { ItemIcon } from '@/components/ItemIcon';
import { LearnOffer } from '@/components/LearnOffer';
import { Body, Button, Card, Field, Mono, Muted, Pill, Row, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import type { Level } from '@/lib/predict';
import { clock } from '@/components/diabetes';
import { completeReminder, uncompleteReminder } from '@/lib/consumeActions';
import { dayKey } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { tdose } from '@/lib/doseText';
import { notThisTime } from '@/lib/insist';
import { syncNow } from '@/lib/sync';
import { changeItem, undoable } from '@/lib/undo';
import { basalWords, dateLocale, num, t, tappt, tcs, tl, tName, tval } from '@/lib/i18n';
import { tfl } from '@/lib/flowText';
import { tin } from '@/lib/insistText';
import { CHECK_IN, consumes, cycleDays, dayDiff, hasAt, isRoutine, monthsOf, type Reminder, type Resolved, isOnce, ringDone, typeTime, weekdaysOf, zoneChange } from '@/lib/reminders';
import { listDate } from '@/lib/dates';
import { tplan } from '@/lib/planText';
import { badDay, normTime, typeOf } from '@/lib/itemTypes';
import { ErrorUnder } from '@/components/AmountField';
import { listKindFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import type { Item } from '@/lib/predict';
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
  // "Not taken yet" only once its time has passed: before, it is just due at that time.
  if (r.kind === 'basal' && r.state === 'overdue') return basalWords(!!r.pump).notTaken;
  return r.title;
}

/** "Today 14:30", "Tomorrow 14:30", "mer. 16 déc. 14:30". */
export function appointmentWhen(r: Resolved): string {
  const at = new Date(r.dueAt!).toISOString();
  if (r.days === 0 && r.state !== 'overdue') return tappt.todayAt(clock(at));
  if (r.days === 1) return tappt.tomorrowAt(clock(at));
  return `${listDate(r.dueAt!)} ${clock(at)}`;
}

/** Late is said in words, not only in colour. */
export const isLate = (r: Resolved) => r.state === 'overdue';

export function reminderLabel(r: Resolved): string {
  const when = whenOf(r);
  // "3 d late" says it already.
  return isLate(r) && !(!r.missed && !r.laterAt && !isRoutine(r) && !hasAt(r) && r.kind !== 'change') ? `${t.overdue} · ${when}` : when;
}

function whenOf(r: Resolved): string {
  if (r.missed) return tdose.missed(missedWhen(r.missed));
  if (r.lastDone && (isDoneOneOff(r) || (r.state === 'done' && isOnce(r) && !r.skipped))) return tdose.doneOn(Date.parse(r.lastDone));
  if (r.skipped) return tin.skipped;
  if (r.laterAt) return tin.again(clock(new Date(r.laterAt).toISOString()));
  if (hasAt(r)) return appointmentWhen(r);
  if (r.state === 'unscheduled') return t.setLastDate;
  if (r.state === 'done') return t.doneToday;
  if (r.kind === 'change') return t.changeIn(r.days ?? 0);
  if (isRoutine(r) && r.days === 0) return r.time!;
  const days = r.days ?? 0;
  // Further than tomorrow, or gone by, the date itself is said too.
  return days > 1 || days < 0 ? `${t.dueIn(days)} · ${listDate(r.dueAt!)}` : t.dueIn(days);
}

/** 2023-01-01 was a Sunday: the short name of a day of the week, 0 being Sunday. */
export const weekdayName = (d: number) => new Date(2023, 0, 1 + d).toLocaleDateString(dateLocale, { weekday: 'short' });

export function reminderRepeat(r: Pick<Reminder, 'time' | 'kind' | 'everyDays' | 'everyWeeks' | 'everyMonths' | 'weekdays' | 'at'>): string {
  const time = isRoutine(r) ? r.time! : '';
  if (monthsOf(r)) return tplan.everyMonth(monthsOf(r), time);
  // Monday first.
  const days = weekdaysOf(r).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (days.length) return tplan.everyWeekday(days.map(weekdayName).join(', '), time);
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
  // A dose logged late is for its own day, not today's.
  if (r.kind === 'basal') return router.push(`/log?insulin=basal${at ? `&for=${dayKey(new Date(at))}` : ''}` as Href);
  if (r.kind === 'check') return router.push('/log' as Href);
  // Done once the check-in is saved (careStore.ts).
  if (r.preset === CHECK_IN) return router.push('/check' as Href);
  if (r.kind === 'change' && r.itemId) return changeItem(r.itemId);
  const done = completeReminder(r, at);
  const item = done.move && useStore.getState().items.find((i) => i.id === done.move!.itemId);
  const taken = done.move && item ? tcs.taken(num(r.uses ?? 1), item.unit) : null;
  const empty = !!taken && item!.qty <= 0;
  undoable(taken ? (empty ? `${taken} · ${tcs.emptyNow}` : taken) : tdose.done(r.title), done.undo, {
    extra: empty
      ? {
          label: tcs.toListNamed(targetListName(item!)),
          onPress: () => {
            useLists.getState().addStockItem(item!.id, tName(item!.name));
          },
        }
      : undefined,
  });
  // A custom reminder with an app link (the pharmacy trip) opens it once done.
  if (r.kind === 'custom' && r.link?.startsWith('/')) router.push(r.link as Href);
}

/** The list a stock item would go to ("Pharmacie", "Courses"), by its type. */
export function targetListName(item: Item): string {
  const kind = listKindFor(typeOf(item));
  return useLists.getState().lists.find((l) => l.kind === kind)?.name ?? (kind === 'pharmacy' ? tcs.pharmacy : tl.kinds.groceries);
}

/** Something ticked (or set aside) can be taken back. Done by the diabetes log: that is undone in the log. */
export const canUndo = (r: Resolved) => {
  if (r.state !== 'done') return false;
  if (r.skipped) return isRoutine(r) || isOnce(r);
  if (isOnce(r)) return !!r.lastDone;
  return isRoutine(r) && r.dueAt !== null && ringDone(r, dayKey(new Date(r.dueAt)), r.dueAt);
};

/** A one-off without a set moment, switched off because it is done. */
export const isDoneOneOff = (r: Reminder) => !r.enabled && !!r.lastDone && !isRoutine(r) && !isOnce(r) && r.kind !== 'change' && !cycleDays(r);

/** A medicine: its late tick reads "taken", not "done". */
const isMedicine = (r: Reminder) => r.kind === 'basal' || consumes(r) || !!r.preset?.startsWith('med:');

/** "Hier 23:00", or the day and time: the ring that was not answered. */
function missedWhen(ring: number): string {
  const time = clock(new Date(ring).toISOString());
  return dayDiff(ring, Date.now()) === 1 ? tdose.yesterday(time) : `${listDate(ring)} ${time}`;
}

/** An earlier ring set aside, with a way back. */
function skipMissed(r: Resolved) {
  const { update } = useReminders.getState();
  const before = r.later;
  update(r.id, notThisTime({ at: r.missed!, day: dayKey(new Date(r.missed!)) }));
  void syncNow();
  undoable(tdose.skipped(r.title, isMedicine(r)), () => update(r.id, { later: before }));
}

/** Its time has come and it waits for an answer. */
const canLater = (r: Resolved) => (isRoutine(r) || isOnce(r)) && r.state === 'overdue' && !r.missed && r.preset !== CHECK_IN;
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
export function ReminderRow({ r, compact, offer = true, line }: { r: Resolved; compact?: boolean; offer?: boolean; line?: boolean }) {
  const c = usePalette();
  const update = useReminders((s) => s.update);
  const canDo = r.enabled && !r.missed && r.state !== 'done' && r.state !== 'unscheduled';
  // What is due waits for its answer, loud; what comes later can be done early, quietly. So does
  // tonight's while last night's is still unanswered: the loud button is the one for last night.
  const now = r.state === 'overdue' || (r.state === 'today' && !r.behind);
  const entries = useDiabetes((s) => s.entries);
  const travelled = !r.missed && r.enabled && (r.state === 'overdue' || r.state === 'today') ? zoneChange(r, Date.now(), entries) : null;
  const planNext = hasAt(r) && r.state === 'overdue' && !!r.next;
  const undo = canUndo(r);
  const where = hasAt(r) ? [r.practitioner, r.place].filter(Boolean).join(' · ') : '';
  return (
    <View testID="reminder-row" style={{ paddingVertical: 6, paddingLeft: space.md, paddingRight: space.sm, gap: space.xs, borderTopWidth: line ? 1 : 0, borderTopColor: c.line }}>
      <Row style={{ gap: space.xs }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => (r.kind === 'change' && r.itemId ? router.push(`/item/${r.itemId}`) : openEditor(r.id))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minHeight: size.tap + 4 }}>
          <View style={{ width: 32, height: 32, borderRadius: radius.pill, backgroundColor: r.state === 'done' ? c.warmSoft : c.bgMuted, alignItems: 'center', justifyContent: 'center' }}>
            {r.state === 'done' ? <Ionicons aria-hidden name="checkmark" size={18} color={c.warm} /> : <ItemIcon name={reminderIcon(r)} size={17} />}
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
              <Pill text={reminderLabel(r)} level={stateLevel(r)} icon={isLate(r) ? 'alert-circle' : undefined} />
              {/* "08:15" says it all for something of every day at that time. */}
              {!compact && !(isRoutine(r) && cycleDays(r) <= 1 && now) && reminderRepeat(r) ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12, flexShrink: 1 }}>{reminderRepeat(r)}</Mono> : null}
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
        {isDoneOneOff(r) ? (
          <Button compact variant="ghost" icon="arrow-undo" accessibilityLabel={tcs.notYet} onPress={() => uncompleteReminder(r)} />
        ) : !r.enabled ? (
          <Button compact variant="soft" label={t.enable} accessibilityLabel={`${t.enable} · ${reminderTitle(r)}`} onPress={() => update(r.id, { enabled: true })} />
        ) : canDo ? (
          now ? (
            <Button compact variant="warm" icon="checkmark" label={planNext ? tappt.planNext : t.markDone} onPress={() => markDone(r)} />
          ) : (
            <Button compact variant="ghost" icon="checkmark" accessibilityLabel={t.markDone} onPress={() => markDone(r)} />
          )
        ) : undo ? (
          <Button compact variant="ghost" icon="arrow-undo" accessibilityLabel={tcs.notYet} onPress={() => uncompleteReminder(r)} />
        ) : r.state === 'unscheduled' ? (
          <Button compact variant="soft" icon="calendar-outline" label={t.doneOn} onPress={() => openEditor(r.id)} />
        ) : null}
      </Row>
      {r.missed ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm, justifyContent: 'flex-end' }}>
          <Button compact variant="ghost" label={isMedicine(r) ? tdose.skippedDose : tdose.skippedOther} accessibilityLabel={`${isMedicine(r) ? tdose.skippedDose : tdose.skippedOther} · ${reminderTitle(r)}`} onPress={() => skipMissed(r)} />
          <Button compact variant="warm" icon="checkmark" label={isMedicine(r) ? tdose.takenLate : tdose.doneLate} accessibilityLabel={`${isMedicine(r) ? tdose.takenLate : tdose.doneLate} · ${reminderTitle(r)}`} onPress={() => markDone(r, r.missed)} />
        </Row>
      ) : null}
      {travelled ? <Mono testID="zone-changed" style={{ color: c.warn, fontSize: 12 }}>{tdose.zone(travelled.hours)}</Mono> : null}
      {offer && !r.missed ? <LearnOffer r={r} /> : null}
      {planNext && !compact ? (
        <Mono style={{ color: c.muted, fontSize: 12 }}>{tappt.proposed(listDate(r.next!) + ' ' + clock(new Date(r.next!).toISOString()))}</Mono>
      ) : null}
    </View>
  );
}

/** Reminders as the lines of one card, `first` of them until the rest is asked for. */
export function ReminderList({ list, first = list.length, compact, asks }: { list: Resolved[]; first?: number; compact?: boolean; asks?: string }) {
  return (
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Fold items={list} first={first}>{(r, i) => <ReminderRow key={r.missed ? `${r.id}:missed` : r.id} r={r} compact={compact} offer={r.id === asks} line={i > 0} />}</Fold>
    </Card>
  );
}

/**
 * What is done today, closed on one line. Inside, a line each, with a way back for an intake;
 * the same reminder at several hours is one line with its hours.
 */
export function DoneToday({ list }: { list: Resolved[] }) {
  const c = usePalette();
  const lines: { r: Resolved; hours: string[] }[] = [];
  for (const r of list) {
    const same = !canUndo(r) && !r.skipped && lines.find((l) => !canUndo(l.r) && !l.r.skipped && l.r.kind === r.kind && l.r.title === r.title);
    const hour = r.time ?? '';
    if (same) same.hours.push(hour);
    else lines.push({ r, hours: [hour] });
  }
  return (
    <FoldCard testID="done-today" title={tfl.doneToday(list.length)} hint={[...new Set(lines.map((l) => reminderTitle(l.r)))].join(', ')}>
      <View>
        {lines.map(({ r, hours }, i) => (
          <Row key={r.id} testID="done-row" style={{ gap: space.sm, minHeight: size.tap, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <Pressable accessibilityRole="button" onPress={() => (r.kind === 'change' && r.itemId ? router.push(`/item/${r.itemId}`) : openEditor(r.id))} style={{ flex: 1, minHeight: size.tap, justifyContent: 'center' }}>
              <Body style={{ fontSize: 15 }}>{reminderTitle(r)}</Body>
              {hours.some(Boolean) || r.skipped ? <Mono style={{ color: c.muted, fontSize: 12 }}>{[hours.filter(Boolean).join(' · '), r.skipped && tin.skipped].filter(Boolean).join(' · ')}</Mono> : null}
            </Pressable>
            {canUndo(r) ? <Button compact variant="ghost" icon="arrow-undo" accessibilityLabel={tcs.notYet} onPress={() => uncompleteReminder(r)} /> : null}
          </Row>
        ))}
      </View>
    </FoldCard>
  );
}

/** At the foot of a reminder's page: on or off, and a copy for the phone's calendar. */
export function ReminderMore({ id }: { id: string }) {
  const c = usePalette();
  const r = useReminders((s) => s.reminders.find((x) => x.id === id));
  const list = useResolvedReminders();
  if (!r) return null;
  const mine = list.filter((x) => x.id === id && !x.missed);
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
export function DateField({ label, value, onChange, onFocus, onBlur, max }: { label: string; value: string; onChange: (day: string) => void; onFocus?: () => void; onBlur?: () => void; max?: string }) {
  const c = usePalette();
  // A date that can't be read says so instead of being dropped.
  const error = badDay(value) ? tval.date : null;
  if (Platform.OS !== 'web')
    return (
      <ErrorUnder error={error}>
        {(tied) => <Field label={label} value={value} onChangeText={onChange} onFocus={onFocus} onBlur={onBlur} keyboardType="numbers-and-punctuation" placeholder="2026-12-31" {...tied} />}
      </ErrorUnder>
    );
  return (
    <ErrorUnder error={error}>
      {(tied) => (
        <View style={{ gap: 6, flex: 1, minWidth: 140 }}>
          <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</Mono>
          {createElement('input', {
            type: 'date',
            'aria-label': label,
            ...tied,
            value,
            max,
            onChange: (e: { target: { value: string } }) => onChange(e.target.value),
            onFocus,
            onBlur,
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
      )}
    </ErrorUnder>
  );
}

/**
 * A time, typed: "HH:MM" goes to `onChange` once it can be read ("8:30 pm" → "20:30"),
 * else the text as typed, so the form can refuse it. The field keeps what was typed until it is left.
 */
export function TimeField({ label, value, onChange, onSubmitEditing }: { label: string; value: string; onChange: (time: string) => void; onSubmitEditing?: () => void }) {
  const [typed, setTyped] = useState<{ text: string; out: string } | null>(null);
  const [focused, setFocused] = useState(false);
  // A value set from elsewhere wins over what was typed.
  const text = typed && typed.out === value ? typed.text : value;
  const read = normTime(text);
  const refused = !!text.trim() && !read && (!focused || text.length >= 5);
  return (
    <ErrorUnder error={refused ? tval.time : null}>
      {(tied) => (
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row' }}>
          <Field
            label={label}
            value={text}
            onChangeText={(next) => {
              const t = typeTime(next, text);
              const out = normTime(t) ?? t;
              setTyped({ text: t, out });
              onChange(out);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              if (read) setTyped(null);
            }}
            inputMode="numeric"
            keyboardType="number-pad"
            maxLength={10}
            placeholder={tin.hhmm}
            onSubmitEditing={onSubmitEditing}
            {...tied}
          />
        </View>
        {read && /[ap]/i.test(text) ? <Muted style={{ fontSize: 13 }}>{tval.readAs(read)}</Muted> : null}
      </View>
      )}
    </ErrorUnder>
  );
}
