import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { dropped } from '@/components/Drop';
import { Chip } from '@/components/diabetes';
import { visitDate, VisitRow } from '@/components/VisitRow';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Icon, IconButton, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { EMPTY_CARE } from '@/lib/care';
import { averageOf, dayLabel } from '@/lib/careFormat';
import { useCare, useChecks, useHasDiabetes } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';
import { tagp } from '@/lib/agpText';
import { dayKey } from '@/lib/diabetes';
import { tName } from '@/lib/i18n';
import { typeOf } from '@/lib/itemTypes';
import { useReminders } from '@/lib/remindersStore';
import { useRx } from '@/lib/rxStore';
import { useStore } from '@/lib/store';
import { before, leftOver, MAX_AFTER, MAX_QUESTION, MAX_QUESTIONS, type Visit, visitFor, visitToday } from '@/lib/visits';
import { useVisits, visitId } from '@/lib/visitsStore';
import { tvi } from '@/lib/visitText';
import { useConfirm } from '@/lib/useConfirm';
import { tun } from '@/lib/undoText';
import { putBack, undoable } from '@/lib/undo';

const DAY = 86_400_000;
const close = () => goBack('/plan' as Href);

export default dropped(VisitScreen);

/** /visit?id=<appointment>: its visit now. /visit?v=<visit>: that one, even if the appointment is gone. */
function VisitScreen() {
  const { id, v } = useLocalSearchParams<{ id?: string; v?: string }>();
  const hydrated = () => useVisits.persist.hasHydrated() && useReminders.persist.hasHydrated();
  const [ready, setReady] = useState(hydrated);
  useEffect(() => {
    const offs = [useVisits, useReminders].map((s) => s.persist.onFinishHydration(() => setReady(hydrated())));
    return () => offs.forEach((off) => off());
  }, []);
  const [now] = useState(() => Date.now());
  const [newId] = useState(visitId);
  // Still drawn while the page closes, or "nothing noted" would flash over the list.
  const [deleted, setDeleted] = useState<Visit>();
  const visits = useVisits((s) => s.visits) ?? [];
  const reminder = useReminders((s) => s.reminders.find((r) => r.id === id));
  if (!ready) return null;
  const visit = deleted ?? (v ? visits.find((x) => x.id === v) : reminder ? visitFor(visits, reminder, now, newId) : undefined);
  if (!visit)
    return (
      <Screen>
        <PageHeader title={tvi.title} onClose={close} />
        <Muted>{tvi.none}</Muted>
      </Screen>
    );
  const remove = () => {
    setDeleted(visit);
    useVisits.getState().remove(visit.id);
    close();
  };
  return <Page visit={visit} visits={visits} now={now} onDelete={deleted ? undefined : remove} />;
}

function Page({ visit, visits, now, onDelete }: { visit: Visit; visits: Visit[]; now: number; onDelete?: () => void }) {
  const c = usePalette();
  const [text, setText] = useState('');
  const [confirm, press] = useConfirm();
  const diabetes = useHasDiabetes();
  const save = (patch: Partial<Visit>) => useVisits.getState().save({ ...visit, ...patch });
  const add = (...texts: string[]) => {
    const has = new Set(visit.ask.map((q) => q.text));
    const fresh = texts.map((x) => x.trim()).filter((x) => x && !has.has(x));
    if (fresh.length) save({ ask: [...visit.ask, ...fresh.map((x) => ({ id: visitId(), text: x.slice(0, MAX_QUESTION) }))].slice(0, MAX_QUESTIONS) });
  };
  const submit = () => {
    add(text);
    setText('');
  };
  // It just took place and nothing is noted: saying so is an answer too.
  const waits = visitToday(useReminders((s) => s.reminders), visits, now);
  const asked = waits?.state === 'past' && waits.reminder.id === visit.reminderId;
  const left = leftOver(visits, visit);
  const past = before(visits, visit);
  const ideas = tvi.ideas.filter((x) => !visit.ask.some((q) => q.text === x));
  const stored = visits.some((x) => x.id === visit!.id);
  return (
    <Screen>
      <PageHeader title={tvi.title} onClose={close} />
      <View>
        <H2>{visit.title}</H2>
        <Muted>{[visit.who, visitDate(visit)].filter(Boolean).join(' · ')}</Muted>
      </View>
      <Muted style={{ fontSize: 13 }}>{tvi.private}</Muted>

      <Card testID="visit-ask" style={{ gap: space.sm }}>
        <Eyebrow>{tvi.ask}</Eyebrow>
        {visit.ask.map((q) => (
          <Row key={q.id} style={{ gap: space.sm }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={tvi.asked(q.text)}
              aria-checked={!!q.done}
              onPress={() => save({ ask: visit.ask.map((x) => (x.id === q.id ? { id: x.id, text: x.text, ...(x.done ? {} : { done: true }) } : x)) })}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
              <Icon name={q.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={q.done ? c.accent : c.muted} />
              <Body style={{ flex: 1, color: q.done ? c.muted : c.ink }}>{q.text}</Body>
            </Pressable>
            <IconButton
              icon="close"
              label={tvi.drop(q.text)}
              onPress={() => {
                save({ ask: visit.ask.filter((x) => x.id !== q.id) });
                undoable(tun.question, () => {
                  const now = useVisits.getState().visits?.find((v) => v.id === visit.id);
                  if (now) useVisits.getState().save({ ...now, ask: putBack(now.ask, [q]) });
                });
              }}
            />
          </Row>
        ))}
        {visit.ask.length < MAX_QUESTIONS ? (
          <>
            <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
              <Field label={tvi.add} value={text} onChangeText={setText} onSubmitEditing={submit} maxLength={MAX_QUESTION} returnKeyType="done" />
              <Button compact variant="soft" icon="add" label={tvi.addBtn} disabled={!text.trim()} onPress={submit} />
            </Row>
            {left.length ? <Button compact variant="soft" icon="refresh" label={tvi.left(left.length)} onPress={() => add(...left.map((q) => q.text))} /> : null}
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {ideas.map((x) => (
                <Chip key={x} label={x} onPress={() => add(x)} />
              ))}
            </Row>
          </>
        ) : null}
      </Card>

      <Changed since={past[0]?.at} now={now} />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {diabetes ? <Button compact variant="soft" icon="pulse-outline" label={tagp.open} onPress={() => router.push('/glucose-report' as Href)} /> : null}
        <Button compact variant="soft" icon="document-text-outline" label={tca.report} onPress={() => router.push('/report' as Href)} />
      </Row>

      <Card style={{ gap: space.sm }}>
        <Row>
          <Field label={tvi.after} value={visit.after ?? ''} onChangeText={(after) => save({ after })} placeholder={tvi.afterPh} multiline maxLength={MAX_AFTER} />
        </Row>
        {asked ? (
          <Button
            compact
            variant="ghost"
            label={tvi.quiet}
            onPress={() => {
              save({ quiet: true });
              close();
            }}
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </Card>

      {past.length ? (
        <View testID="visit-past" style={{ gap: space.sm }}>
          <Eyebrow>{tvi.past}</Eyebrow>
          {past.map((x) => (
            <VisitRow key={x.id} visit={x} />
          ))}
        </View>
      ) : null}
      {stored ? (
        <Button
          variant="danger"
          icon="trash-outline"
          label={confirm ? `${tvi.remove} ?` : tvi.remove}
          onPress={() =>
            press(() => {
              onDelete?.();
            })
          }
        />
      ) : null}
    </Screen>
  );
}

/** What remeed knows that is new since the last visit: facts only. */
function Changed({ since, now }: { since?: string; now: number }) {
  const items = useStore((s) => s.items);
  const care = useCare((s) => s.care) ?? EMPTY_CARE;
  const checks = useChecks();
  const rx = useRx((s) => s.list) ?? [];
  const from = since ? Date.parse(since) : now - 90 * DAY;
  const days = Math.min(90, Math.max(7, Math.round((now - from) / DAY)));
  const lines = [
    ...items.filter((i) => ['medication', 'insulin'].includes(typeOf(i)) && (i.createdAt ?? 0) >= from).map((i) => tvi.newItem(tName(i.name))),
    ...care.measures.flatMap((id) => {
      const a = averageOf(id, checks, days, now, care.custom);
      return a?.change && a.change !== tca.steady ? [`${measureName(id, care.custom)} : ${a.text}, ${a.change}`] : [];
    }),
    ...rx.flatMap((r) => (r.done >= r.fills ? [tvi.rxOver(r.name)] : r.done + 1 === r.fills ? [tvi.rxLast(r.name)] : [])),
  ];
  return (
    <Card testID="visit-changed" style={{ gap: space.sm }}>
      <Eyebrow>{tvi.changed}</Eyebrow>
      <Muted>{since ? tvi.since(dayLabel(dayKey(new Date(since)))) : tvi.recent}</Muted>
      {lines.length ? lines.map((l) => <Body key={l}>{l}</Body>) : <Muted>{tvi.nothing}</Muted>}
    </Card>
  );
}
