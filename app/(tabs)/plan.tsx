import { router, useLocalSearchParams } from 'expo-router';
import { PersonSwitch, useShowName } from '@/components/People';
import { tfor } from '@/lib/forText';
import { isShown, reminderTag } from '@/lib/people';
import { useShowFor } from '@/lib/showForStore';
import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { RecheckCard } from '@/components/GlucosePanel';
import { CalendarPanel } from '@/components/CalendarPanel';
import { GoalsPanel } from '@/components/GoalsPanel';
import { useFirstOffer } from '@/components/LearnOffer';
import { ListsPanel } from '@/components/ListsPanel';
import { TabPages } from '@/components/PageTabs';
import { DoneToday, isDoneOneOff, openEditor, reminderIcon, ReminderList, reminderRepeat, runExport } from '@/components/Reminders';
import { NoRing } from '@/components/PushPrompt';
import { type Suggestion, Suggestions } from '@/components/Suggestions';
import { isIos } from '@/lib/backup';
import { Button, Empty, Eyebrow, type IconName, Muted, Row, Screen, TopBar } from '@/components/ui';
import { space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { tcal } from '@/lib/calendarText';
import { tdose } from '@/lib/doseText';
import { dueState, dueSteps, localDay } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { isFr, t, tappt, tg, tl, tName, tnav } from '@/lib/i18n';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { hasAt, type Preset, presetsFor, type Reminder, type Resolved, resolve } from '@/lib/reminders';
import { ApptDateSheet } from '@/components/ApptDateSheet';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { REMINDER_ACCENT } from '@/lib/tint';
import { usePump } from '@/lib/usePump';

const PLAN_TABS = ['reminders', 'calendar', 'lists', 'goals'] as const;
type PlanTab = (typeof PLAN_TABS)[number];

/** How many lines of each part show before "see the others". The late ones are never cut. */
const FIRST: Record<string, number> = { today: 5, next: 4, past: 1, ticked: 3, off: 1 };

const TAB_ICONS: Record<PlanTab, IconName> = { reminders: 'notifications-outline', calendar: 'calendar-outline', lists: 'list-outline', goals: 'flag-outline' };

export default function Plan() {
  const { tab, add } = useLocalSearchParams<{ tab?: string; add?: string }>();
  const current: PlanTab = PLAN_TABS.find((k) => k === tab) ?? 'reminders';
  const guest = !useSignedIn();
  const late: Partial<Record<PlanTab, number>> = { reminders: useResolvedReminders().filter((r) => r.state === 'overdue').length, goals: useLateSteps() };
  const labels: Record<PlanTab, string> = { reminders: tl.reminders, calendar: tcal.tab, lists: tl.lists, goals: tg.goals };
  return (
    <Screen>
      <TopBar title={tnav.plan} />
      {/* Today carries it, and a guest has no Today. */}
      {guest ? <RecheckCard /> : null}

      <TabPages tabs={PLAN_TABS.map((key) => ({ key, label: labels[key], icon: TAB_ICONS[key], badge: late[key] }))} value={current} onChange={(tab) => router.setParams({ tab, add: undefined })}>
        {current === 'calendar' ? <CalendarPanel /> : current === 'lists' ? <ListsPanel /> : current === 'goals' ? <GoalsPanel key={add ?? ''} adding={add === '1'} /> : <RemindersPanel />}
      </TabPages>
    </Screen>
  );
}

/** Already in the plan under the suggestion's name, however it was added: not offered a second time. */
const sameVisit = (p: Preset, r: Reminder) =>
  p.kind === 'appointment' && r.kind === 'appointment' && [p.title.fr, p.title.en].some((title) => title.toLowerCase() === r.title.trim().toLowerCase());

/** Steps whose day has gone by. */
function useLateSteps(): number {
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const today = localDay();
  return dueSteps(goals, steps, today).filter((s) => dueState(s, today) === 'overdue').length;
}

function RemindersPanel() {
  const everyone = useResolvedReminders();
  const guest = !useSignedIn();
  const reminders = useReminders((s) => s.reminders);
  const dismissed = useReminders((s) => s.dismissed);
  // A pump gives the basal by itself: no daily dose to suggest a reminder for.
  const pump = usePump();
  const items = useStore((s) => s.items);
  const entries = useDiabetes((s) => s.entries);
  const care = useCare((s) => s.care);
  const diabetes = useHasDiabetes();
  // One person's reminders only, when chosen on the switch (as on Stock and Lists). Today never is.
  const show = useShowFor();
  const showName = useShowName(show);
  const list = useMemo(() => everyone.filter((r) => isShown(show, reminderTag(r, items))), [everyone, show, items]);

  const asks = useFirstOffer(list);
  const [dating, setDating] = useState<Preset | null>(null);
  const off = useMemo(
    () => reminders.filter((r) => !r.enabled && isShown(show, reminderTag(r, items))).map((r) => resolve(r, { items, entries, pump })),
    [reminders, items, entries, pump, show],
  );

  const suggestions = useMemo<Suggestion[]>(() => {
    const { addPreset, add, dismiss } = useReminders.getState();
    const fromPresets = presetsFor(care?.conditions ?? null, { diabetes, checks: !!care?.measures.length }).filter((p) => !(pump && p.kind === 'basal') && !dismissed.includes(p.preset) && !reminders.some((r) => r.preset === p.preset || sameVisit(p, r))).map((p) => ({
      key: p.preset,
      title: isFr ? p.title.fr : p.title.en,
      hint: reminderRepeat(p),
      icon: reminderIcon(p),
      accent: REMINDER_ACCENT[p.kind],
      hide: () => dismiss(p.preset),
      // A follow-up needs a date before it can be scheduled: nothing is made without one.
      add: () => (p.kind === 'appointment' ? setDating(p) : void addPreset(p)),
    }));
    const fromStock = items
      .filter((i) => isShown(show, i.for) && i.changeEveryDays && !dismissed.includes(`change:${i.id}`) && !reminders.some((r) => r.kind === 'change' && r.itemId === i.id))
      .map((i) => ({
        key: `change:${i.id}`,
        title: t.changeOf(tName(i.name)),
        hint: t.everyN(i.changeEveryDays!),
        icon: reminderIcon({ kind: 'change', itemId: i.id }),
        accent: REMINDER_ACCENT.change,
        hide: () => dismiss(`change:${i.id}`),
        add: () => add({ kind: 'change', title: i.name, itemId: i.id, enabled: true, preset: `change:${i.id}` }),
      }));
    // The presets come from the main person's conditions: not offered while someone else is shown.
    return [...fromStock, ...(show === 'all' || show === 'main' ? fromPresets : [])];
  }, [reminders, dismissed, items, pump, care, diabetes, show]);

  const groups: { key: string; label: string; list: Resolved[] }[] = [
    { key: 'late', label: t.overdue, list: list.filter((r) => r.state === 'overdue') },
    { key: 'today', label: t.today_, list: list.filter((r) => r.state === 'today') },
    { key: 'next', label: t.upcoming, list: list.filter((r) => r.state === 'soon' || r.state === 'later' || r.state === 'unscheduled') },
    // Under what is left to do, on one line.
    { key: 'done', label: '', list: list.filter((r) => r.state === 'done' && !(hasAt(r) && (r.days ?? 0) < 0)) },
    { key: 'past', label: tappt.past, list: list.filter((r) => r.state === 'done' && hasAt(r) && (r.days ?? 0) < 0) },
    { key: 'ticked', label: tdose.doneGroup, list: off.filter(isDoneOneOff) },
    { key: 'off', label: t.remindersOff, list: off.filter((r) => !isDoneOneOff(r)) },
  ].filter((g) => g.list.length > 0);
  const numbered = groups.filter((g) => g.key !== 'done');

  return (
    <View style={{ gap: space.lg }}>
      <PersonSwitch />
      {reminders.length > 0 && !list.length && !off.length ? <Muted>{tfor.nothingFor(showName)}</Muted> : null}
      {list.length > 0 && <NoRing list={list} many />}

      {reminders.length === 0 && suggestions.length === 0 && (
        <Empty icon="notifications-outline" scene="bell" title={t.noReminders} action={
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button icon="add" label={t.addReminder} onPress={() => openEditor()} />
              <Button variant="soft" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />
            </Row>
          } />
      )}

      {groups.map((g) => g.key === 'done' ? <DoneToday key={g.key} list={g.list} /> : (
        <View key={g.key} style={{ gap: space.sm }}>
          <Eyebrow n={String(numbered.indexOf(g) + 1).padStart(2, '0')}>{g.label}</Eyebrow>
          <ReminderList list={g.list} first={FIRST[g.key]} asks={asks} />
        </View>
      ))}

      {reminders.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button variant="soft" icon="add" label={t.addReminder} onPress={() => openEditor()} />
            <Button variant="soft" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />
          </Row>
          <Button compact variant="ghost" icon="calendar-outline" label={t.exportIcs} onPress={() => runExport(everyone)} disabled={everyone.length === 0} style={{ alignSelf: 'flex-start' }} />
          {guest ? null : <Muted style={{ fontSize: 13 }}>{t.calendarHint}</Muted>}
          {Platform.OS === 'web' && isIos() && <Muted style={{ fontSize: 13 }}>{t.icsIosHint}</Muted>}
        </View>
      )}

      {suggestions.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Suggestions list={suggestions} />
          {reminders.length === 0 && <Button variant="ghost" icon="add" label={t.addReminder} onPress={() => openEditor()} />}
          {reminders.length === 0 && <Button variant="ghost" icon="medkit-outline" label={tappt.add} onPress={() => openEditor(undefined, 'appointment')} />}
        </View>
      )}

      <Muted style={{ fontSize: 13 }}>{t.notAdvice}</Muted>
      <ApptDateSheet preset={dating} onClose={() => setDating(null)} />
    </View>
  );
}
