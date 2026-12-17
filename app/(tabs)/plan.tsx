import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { CalendarPanel } from '@/components/CalendarPanel';
import { GoalsPanel } from '@/components/GoalsPanel';
import { ListsPanel } from '@/components/ListsPanel';
import { openEditor, reminderRepeat, ReminderRow, runExport } from '@/components/Reminders';
import { Platform } from 'react-native';
import { isIos } from '@/lib/backup';
import { Body, Button, Card, Empty, Eyebrow, Mono, Muted, Row, Screen, TopBar, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { tcal } from '@/lib/calendarText';
import { useDiabetes } from '@/lib/diabetesStore';
import { isFr, t, tappt, tg, tl, tName, tnav } from '@/lib/i18n';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { hasAt, presetsFor, type Resolved, resolve } from '@/lib/reminders';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { usePump } from '@/lib/usePump';

const PLAN_TABS = ['reminders', 'calendar', 'lists', 'goals'] as const;
type PlanTab = (typeof PLAN_TABS)[number];

type Suggestion = { key: string; title: string; hint: string; add: () => void };

export default function Plan() {
  const c = usePalette();
  const { tab, add } = useLocalSearchParams<{ tab?: string; add?: string }>();
  const current: PlanTab = PLAN_TABS.find((k) => k === tab) ?? 'reminders';
  const labels: Record<PlanTab, string> = { reminders: tl.reminders, calendar: tcal.tab, lists: tl.lists, goals: tg.goals };
  return (
    <Screen>
      <TopBar title={tnav.plan} />

      <View style={{ flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
        {PLAN_TABS.map((key) => {
          const on = key === current;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              aria-pressed={on}
              onPress={() => router.setParams({ tab: key, add: undefined })}
              style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.bg : 'transparent' }}>
              <Body numberOfLines={1} style={{ color: on ? c.ink : c.muted }}>{labels[key]}</Body>
            </Pressable>
          );
        })}
      </View>

      {current === 'calendar' ? <CalendarPanel /> : current === 'lists' ? <ListsPanel /> : current === 'goals' ? <GoalsPanel key={add ?? ''} adding={add === '1'} /> : <RemindersPanel />}
    </Screen>
  );
}

function RemindersPanel() {
  const c = usePalette();
  const list = useResolvedReminders();
  const reminders = useReminders((s) => s.reminders);
  const dismissed = useReminders((s) => s.dismissed);
  // A pump gives the basal by itself: no daily dose to suggest a reminder for.
  const pump = usePump();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const care = useCare((s) => s.care);
  const diabetes = useHasDiabetes();

  const off = useMemo(
    () => reminders.filter((r) => !r.enabled).map((r) => resolve(r, { items, entries, pump })),
    [reminders, items, entries, pump],
  );

  const suggestions = useMemo<Suggestion[]>(() => {
    const { addPreset, add } = useReminders.getState();
    const fromPresets = presetsFor(care?.conditions ?? null, { diabetes, checks: !!care?.measures.length }).filter((p) => !(pump && p.kind === 'basal') && !dismissed.includes(p.preset) && !reminders.some((r) => r.preset === p.preset)).map((p) => ({
      key: p.preset,
      title: isFr ? p.title.fr : p.title.en,
      hint: reminderRepeat(p),
      add: () => {
        const id = addPreset(p);
        // A follow-up needs its last date before it can be scheduled.
        if (p.kind === 'appointment') openEditor(id);
      },
    }));
    const fromStock = items
      .filter((i) => i.changeEveryDays && !dismissed.includes(`change:${i.id}`) && !reminders.some((r) => r.kind === 'change' && r.itemId === i.id))
      .map((i) => ({
        key: `change:${i.id}`,
        title: t.changeOf(tName(i.name)),
        hint: t.everyN(i.changeEveryDays!),
        add: () => add({ kind: 'change', title: i.name, itemId: i.id, enabled: true, preset: `change:${i.id}` }),
      }));
    return [...fromStock, ...fromPresets];
  }, [reminders, dismissed, items, pump, care, diabetes]);

  const groups: { key: string; label: string; list: Resolved[] }[] = [
    { key: 'late', label: t.overdue, list: list.filter((r) => r.state === 'overdue') },
    { key: 'today', label: t.today_, list: list.filter((r) => r.state === 'today' || (r.state === 'done' && !(hasAt(r) && (r.days ?? 0) < 0))) },
    { key: 'next', label: t.upcoming, list: list.filter((r) => r.state === 'soon' || r.state === 'later' || r.state === 'unscheduled') },
    { key: 'past', label: tappt.past, list: list.filter((r) => r.state === 'done' && hasAt(r) && (r.days ?? 0) < 0) },
    { key: 'off', label: t.remindersOff, list: off },
  ].filter((g) => g.list.length > 0);

  return (
    <View style={{ gap: space.lg }}>

      {reminders.length === 0 && suggestions.length === 0 && (
        <Empty icon="notifications-outline" scene="bell" title={t.noReminders} action={
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button icon="add" label={t.addReminder} onPress={() => openEditor()} />
              <Button variant="soft" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />
            </Row>
          } />
      )}

      {groups.map((g, n) => (
        <View key={g.key} style={{ gap: space.sm }}>
          <Eyebrow n={String(n + 1).padStart(2, '0')}>{g.label}</Eyebrow>
          {g.list.map((r) => (
            <ReminderRow key={r.id} r={r} />
          ))}
        </View>
      ))}

      {reminders.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button variant="outline" icon="calendar-outline" label={t.exportIcs} onPress={() => runExport(list)} disabled={list.length === 0} />
            <Button variant="soft" icon="add" label={t.addReminder} onPress={() => openEditor()} />
            <Button variant="soft" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />
          </Row>
          <Muted>{t.calendarHint}</Muted>
          {Platform.OS === 'web' && isIos() && <Muted style={{ fontSize: 13 }}>{t.icsIosHint}</Muted>}
        </View>
      )}

      {suggestions.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{t.suggestions}</Eyebrow>
          <Card style={{ paddingVertical: space.sm, gap: 0 }}>
            {suggestions.map((sg, i) => (
              <Row key={sg.key} style={{ paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body>{sg.title}</Body>
                  {sg.hint ? <Mono style={{ color: c.muted, fontSize: 12 }}>{sg.hint}</Mono> : null}
                </View>
                <Button compact variant="ghost" icon="close" accessibilityLabel={t.hide} onPress={() => useReminders.getState().dismiss(sg.key)} />
                <Button compact variant="soft" icon="add" label={t.enable} onPress={sg.add} />
              </Row>
            ))}
          </Card>
          {reminders.length === 0 && <Button variant="ghost" icon="add" label={t.addReminder} onPress={() => openEditor()} />}
          {reminders.length === 0 && <Button variant="ghost" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />}
        </View>
      )}

      <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>
    </View>
  );
}
