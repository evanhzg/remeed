import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router } from 'expo-router';
import { createElement } from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';
import { Body, Button, Card, Field, Mono, Pill, Row, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import type { Level } from '@/lib/predict';
import { t, tName } from '@/lib/i18n';
import { doneOn, isRoutine, type Reminder, type Resolved } from '@/lib/reminders';
import { exportIcs } from '@/lib/remindersExport';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';

const ICONS: Record<Reminder['kind'], IconName> = {
  basal: 'eyedrop-outline',
  check: 'water-outline',
  change: 'refresh',
  appointment: 'medkit-outline',
  custom: 'notifications-outline',
};

export function reminderIcon(r: Reminder): IconName {
  if (r.kind === 'change') {
    const item = useStore.getState().items.find((i) => i.id === r.itemId);
    if (item) return item.icon as IconName;
  }
  return ICONS[r.kind];
}

export function reminderTitle(r: Resolved): string {
  if (r.kind === 'change') return t.changeOf(tName(r.title));
  if (r.kind === 'basal' && (r.state === 'overdue' || r.state === 'today')) return t.basalNotTaken;
  return r.title;
}

export function reminderLabel(r: Resolved): string {
  if (r.state === 'unscheduled') return t.setLastDate;
  if (r.state === 'done') return t.doneToday;
  if (r.kind === 'change') return t.changeIn(r.days ?? 0);
  if (isRoutine(r) && r.days === 0) return r.time!;
  return t.dueIn(r.days ?? 0);
}

export function reminderRepeat(r: Pick<Reminder, 'time' | 'kind' | 'everyDays'>): string {
  const every = Math.round(r.everyDays ?? 0);
  if (isRoutine(r)) return t.dailyAt(r.time!, Math.max(1, every));
  return every > 0 ? t.everyN(every) : '';
}

export function stateLevel(r: Resolved): Level {
  if (r.state === 'overdue') return 'now';
  if (r.state === 'today' || r.state === 'soon' || r.state === 'unscheduled') return 'soon';
  return 'ok';
}

/** Basal and checks are done by logging; a change by marking the stock item changed. */
export function markDone(r: Reminder) {
  if (r.kind === 'basal') return router.push('/log?insulin=basal' as Href);
  if (r.kind === 'check') return router.push('/log' as Href);
  if (r.kind === 'change' && r.itemId) return useStore.getState().markChanged(r.itemId);
  useReminders.getState().update(r.id, doneOn(r, Date.now()));
}

/** Export from a tap; a failure is said out loud instead of doing nothing. */
export function runExport(list: Resolved[], name?: string) {
  exportIcs(list, name).catch(() => (Platform.OS === 'web' ? window.alert(t.exportFailed) : undefined));
}

export const openEditor = (id?: string) => router.push((id ? `/reminder?id=${id}` : '/reminder') as Href);

export function ReminderRow({ r, compact }: { r: Resolved; compact?: boolean }) {
  const c = usePalette();
  const update = useReminders((s) => s.update);
  const canDo = r.state !== 'done' && r.state !== 'unscheduled';
  return (
    <Card style={{ paddingVertical: space.md, gap: space.sm }}>
      <Row>
        <Pressable
          accessibilityRole="button"
          onPress={() => (r.kind === 'change' && r.itemId ? router.push(`/item/${r.itemId}`) : openEditor(r.id))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1, minHeight: size.tap }}>
          <View style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: c.bgMuted, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={r.state === 'done' ? 'checkmark' : reminderIcon(r)} size={20} color={r.state === 'done' ? c.success : c.ink} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Body style={{ fontSize: 16 }} numberOfLines={2}>
              {reminderTitle(r)}
            </Body>
            <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
              <Pill text={reminderLabel(r)} level={stateLevel(r)} />
              {!compact && <Mono style={{ color: c.muted, fontSize: 12 }}>{reminderRepeat(r)}</Mono>}
            </Row>
          </View>
        </Pressable>
        {compact ? (
          canDo && <Button compact variant="soft" icon="checkmark" label={t.markDone} onPress={() => markDone(r)} />
        ) : (
          <Switch value={r.enabled} onValueChange={(v) => update(r.id, { enabled: v })} trackColor={{ true: c.accent, false: c.lineDefault }} thumbColor={c.onAccent} {...({ activeThumbColor: c.onAccent } as object)} />
        )}
      </Row>
      {!compact && (
        <Row style={{ gap: space.sm, justifyContent: 'flex-end' }}>
          {r.state === 'unscheduled' ? (
            <Button compact variant="soft" icon="calendar-outline" label={t.doneOn} onPress={() => openEditor(r.id)} />
          ) : (
            <>
              <Button compact variant="ghost" icon="calendar-outline" accessibilityLabel={t.addToCalendar} onPress={() => runExport([r], `remeed-${r.id}.ics`)} />
              {canDo && <Button compact variant="soft" icon="checkmark" label={t.markDone} onPress={() => markDone(r)} />}
            </>
          )}
        </Row>
      )}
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
          background: c.bg,
          color: c.ink,
          fontSize: 16,
          fontFamily: font.text,
          colorScheme: 'light dark',
        },
      })}
    </View>
  );
}
