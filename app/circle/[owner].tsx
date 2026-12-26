import { AmountField } from '@/components/AmountField';
import { tlx } from '@/lib/listsText';
import { amountOf, anyInvalid, RULES } from '@/lib/input';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { CheckinInSpace } from '@/components/Checkin';
import { CircleHint } from '@/components/CircleHint';
import { useNoteSeen } from '@/components/CircleSeen';
import { SharedGoals } from '@/components/GoalsShared';
import { DateField } from '@/components/DateField';
import { SwapText, useSwapTint } from '@/components/ListSwap';
import { Body, Button, Card, Eyebrow, Field, goBack, Mono, Muted, PageHeader, pressedState, Row, Screen, Stepper, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { canWrite, type Share, threadKey, threadPath } from '@/lib/circle';
import { tcw } from '@/lib/circleWelcomeText';
import { myShareIn, names, ownerRecords, type Rec, useMe, watchOwner, writeRecord } from '@/lib/circleApi';
import { withReadings, type Reading } from '@/lib/cgm';
import { DEFAULT_SETTINGS, dayKey, type Entry, formatGlucose, latest, type Settings } from '@/lib/diabetes';
import type { Goal, Step } from '@/lib/goals';
import { basalWords, colon, dateLocale, num, t, tcircle, th, tk, tName, tpk, ts, two, HM, unitFor } from '@/lib/i18n';
import { usesPump } from '@/lib/pump';
import { tseen } from '@/lib/seenText';
import { euros } from '@/lib/costsText';
import { current } from '@/lib/chores';
import { linePrice, type List, type ListItem, nextOrder, pastPrice, PUT_BACK, qtyLabel, sortLists, splitEntries, swapOf, takenPatch, isShopList, readEntry } from '@/lib/lists';
import { numberOf } from '@/lib/outline';
import { boxWord } from '@/lib/packs';
import { type Item, status } from '@/lib/predict';
import { seeing } from '@/lib/itemTypes';
import { listDate } from '@/lib/dates';
import { estimateLine } from '@/lib/estimateText';
import { consumes, doneOn, type Reminder, resolveAll } from '@/lib/reminders';
import { occurrenceKey, occurrenceOf, planUse } from '@/lib/consume';
import type { Move } from '@/lib/store';
import { changed } from '@/lib/household';
import { type Change, stockChange } from '@/lib/householdApi';
import { thh } from '@/lib/householdText';
import { blocksOf, exerciseOf, exercisesOf, sessionsOf } from '@/lib/workout';
import { dayText, exerciseText } from '@/lib/workoutText';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clock = (at: string | number) => new Date(at).toLocaleTimeString(dateLocale, HM);

/** Someone's shared space, read online (never copied into this phone's own stores). With `goal`, that shared goal alone. */
export default function OwnerSpace() {
  const { owner, goal } = useLocalSearchParams<{ owner: string; goal?: string }>();
  const me = useMe();
  const back = () => goBack((goal ? '/plan?tab=goals' : '/circle') as Href);
  if (me) return <Space key={owner} owner={owner} me={me.id} goal={goal} back={back} />;
  return (
    <Screen>
      <PageHeader back onClose={back} />
      {me === null ? <Muted>{tcircle.signInFirst}</Muted> : null}
    </Screen>
  );
}

type Data = { share: Share | null; name: string; recs: Rec[] };

function Space({ owner, me, goal, back }: { owner: string; me: string; goal?: string; back: () => void }) {
  const c = usePalette();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const share = await myShareIn(owner, me);
      if (!share) return setData({ share: null, name: '', recs: [] });
      const stores = [
        ...(share.scopes.includes('diabetes') ? ['entry', 'cgm', 'settings'] : []),
        ...(share.scopes.includes('reminders') ? ['reminder'] : []),
        ...(share.scopes.includes('stock') ? ['item', 'move'] : []),
        ...(share.scopes.includes('lists') ? ['list', 'listItem'] : []),
        ...(share.scopes.includes('goals') ? ['goal', 'step'] : []),
      ];
      const [who, recs] = await Promise.all([names([owner]), ownerRecords(owner, stores)]);
      setData({ share, name: who[owner] ?? '', recs });
      setError('');
    } catch {
      setError(tcircle.loadFailed);
    }
  }, [owner, me]);

  useEffect(() => {
    void load();
    const stop = watchOwner(owner, () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 800);
    });
    // Realtime says nothing about a goal that stops being shared: read again on coming back.
    const seen = () => document.visibilityState === 'visible' && void load();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', seen);
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', seen);
      stop();
      clearTimeout(timer.current);
    };
  }, [owner, load]);

  const write = (store: string, id: string, value: Record<string, unknown>) => {
    // Shown at once, so a second tap counts from the new value.
    setData((d) => d && { ...d, recs: d.recs.some((r) => r.store === store && r.id === id) ? d.recs.map((r) => (r.store === store && r.id === id ? { ...r, data: value } : r)) : [...d.recs, { store, id, data: value }] });
    return writeRecord(owner, store, id, value).then(load, async () => {
      await load();
      setError(tcircle.error);
    });
  };

  // A quantity is counted by the server, so two people at once never lose one.
  const count: Count = (itemId, delta, change) => {
    setData((d) => d && { ...d, recs: d.recs.map((r) => (r.store === 'item' && r.id === itemId ? { ...r, data: changed(r.data as unknown as Item, delta) } : r)) });
    void stockChange(owner, itemId, delta, change).then(load, async () => {
      await load();
      setError(tcircle.error);
    });
  };

  const share = data?.share;
  const name = data?.name || tcircle.someone;
  // The sections on screen (with `goal`, the goals alone): their opening is noted, and said here.
  const told = useNoteSeen(owner, me, share ? share.scopes.filter((s) => !goal || s === 'goals') : [], data);
  const of = <T,>(store: string) => (data?.recs ?? []).filter((r) => r.store === store).map((r) => r.data as T);

  const setting = (id: string) => data?.recs.find((r) => r.store === 'settings' && r.id === id)?.data;
  const pump = usesPump({ settings: setting('diabetes') as Partial<Settings> | undefined, entries: of<Entry>('entry'), items: of<Item>('item'), carelink: setting('carelink') as { provider?: string } | undefined });

  return (
    <Screen>
      <PageHeader back title={data ? name : ''} onClose={back} />
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      {data && !share && <Body>{tcircle.noAccess}</Body>}
      {share && told ? <Muted style={{ fontSize: 13 }}>{tseen.told(name)}</Muted> : null}
      {!goal && share ? <CheckinInSpace me={me} owner={owner} name={name} /> : null}
      {!goal && share && <CircleHint owner={owner} name={name} share={share} />}
      {!goal && share?.scopes.includes('diabetes') && <Today pump={pump} entries={of<Entry>('entry')} readings={of<Reading>('cgm')} settings={data!.recs.find((r) => r.store === 'settings' && r.id === 'diabetes')?.data as Partial<Settings> | undefined} />}
      {!goal && share?.scopes.includes('reminders') && <Reminders pump={pump} name={name} owner={owner} share={share} reminders={of<Reminder>('reminder')} items={of<Item>('item')} moves={of<Move>('move')} entries={of<Entry>('entry')} write={write} count={count} />}
      {!goal && share?.scopes.includes('stock') && <Stock name={name} owner={owner} share={share} items={of<Item>('item')} moves={of<Move>('move')} write={write} count={count} />}
      {!goal && share?.scopes.includes('lists') && <Lists name={name} owner={owner} me={me} share={share} lists={of<List>('list')} entries={of<ListItem>('listItem')} write={write} />}
      {share?.scopes.includes('goals') && <SharedGoals owner={owner} me={me} share={share} goals={of<Goal>('goal').filter((g) => !goal || g.id === goal)} steps={of<Step>('step')} write={write} />}
    </Screen>
  );
}

type Write = (store: string, id: string, value: Record<string, unknown>) => Promise<void>;
type Count = (itemId: string, delta: number, change?: Change) => void;

function Discuss({ owner, thread, title }: { owner: string; thread: string; title: string }) {
  return <Button compact variant="ghost" icon="chatbubbles-outline" accessibilityLabel={`${tcircle.discussion} · ${title}`} onPress={() => router.push(threadPath(owner, thread, title) as Href)} />;
}

function Today({ pump, entries, readings, settings }: { pump: boolean; entries: Entry[]; readings: Reading[]; settings?: Partial<Settings> }) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const now = Date.now();
  const all = withReadings(entries, readings);
  const g = latest(all, 'glucose');
  const basal = latest(entries, 'insulin', 'basal');
  const basalToday = basal && dayKey(basal.at) === dayKey(new Date(now)) ? basal : undefined;
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{tcircle.today}</Eyebrow>
      <Muted>{tcircle.lastGlucose}</Muted>
      {g ? (
        <Row style={{ alignItems: 'baseline' }}>
          <Mono style={{ fontSize: 28 }} testID="owner-glucose">
            {num(formatGlucose(g.value, s.unit))}
          </Mono>
          <Muted>
            {s.unit} · {tcircle.ago(Math.round((now - Date.parse(g.at)) / 60_000))}
          </Muted>
        </Row>
      ) : (
        <Body>{tcircle.noGlucose}</Body>
      )}
      <Muted>{basalWords(pump).ofToday}</Muted>
      <Body>{basalToday ? tcircle.basalDone(clock(basalToday.at)) : tcircle.basalNot}</Body>
    </Card>
  );
}

function Reminders({ pump, name, owner, share, reminders, items, moves, entries, write, count }: { pump: boolean; name: string; owner: string; share: Share; reminders: Reminder[]; items: Item[]; moves: Move[]; entries: Entry[]; write: Write; count: Count }) {
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(dayKey(new Date()));
  const due = useMemo(
    () =>
      resolveAll(reminders.filter((r) => r.enabled !== false), { now: Date.now(), items, entries, pump })
        // Late or coming up, the next few first.
        .filter((r) => r.dueAt !== null && r.state !== 'done' && r.state !== 'unscheduled')
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
        .slice(0, 6),
    [reminders, items, entries, pump],
  );
  const editor = canWrite(share, 'reminder');
  const stockEditor = canWrite(share, 'item') && canWrite(share, 'move');
  // Done here, like on the owner's phone: the reminder, and its dose out of the owner's stock (once).
  const markDone = (id: string) => {
    const raw = reminders.find((x) => x.id === id);
    if (!raw) return;
    const now = Date.now();
    void write('reminder', id, { ...raw, ...doneOn(raw, now) });
    const at = consumes(raw) ? occurrenceOf(raw, now) : null;
    if (!stockEditor || at === null || !raw.itemId || !raw.uses) return;
    const plan = planUse(items, moves, { id: uid(), itemId: raw.itemId, uses: raw.uses, reminderId: raw.id, occurrence: occurrenceKey(at), at: now });
    if (plan) count(raw.itemId, plan.move.delta, { reason: 'use', reminderId: raw.id, occurrence: occurrenceKey(at) });
  };
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{tcircle.remindersDue}</Eyebrow>
      {due.length === 0 && <Muted>{reminders.length ? tcircle.nothingDue : tcw.noReminders(name)}</Muted>}
      {due.map((r) => (
        <Row key={r.id} style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Body>{r.title}</Body>
            {r.dueAt ? <Muted>{`${listDate(r.dueAt)}${r.at || r.time ? ` ${clock(r.dueAt)}` : ''}`}</Muted> : null}
          </View>
          {editor && r.kind !== 'basal' && r.kind !== 'check' && r.kind !== 'change' && (
            <Button compact variant="warm" icon="checkmark" label={t.markDone} accessibilityLabel={`${t.markDone} · ${r.title}`} onPress={() => markDone(r.id)} />
          )}
          <Discuss owner={owner} thread={threadKey('reminder', r.id)} title={r.title} />
        </Row>
      ))}
      {editor && (
        <View style={{ gap: space.sm }}>
          <Field label={tcircle.addReminder} value={title} onChangeText={setTitle} maxLength={120} />
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <DateField label={tcircle.date} value={day} onChange={setDay} />
            <Button
              icon="add"
              label={tcircle.add}
              disabled={!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(day)}
              onPress={() => {
                const id = uid();
                void write('reminder', id, { id, kind: 'custom', title: title.trim(), enabled: true, nextDue: day });
                setTitle('');
              }}
            />
          </Row>
        </View>
      )}
    </Card>
  );
}

function Stock({ name: who, owner, share, items, moves, write, count }: { name: string; owner: string; share: Share; items: Item[]; moves: Move[]; write: Write; count: Count }) {
  const [all, setAll] = useState(false);
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const now = Date.now();
  // Their log is not mine to read for this: what is left comes from their counts and moves alone.
  const see = seeing([], moves, now);
  const low = items.filter((i) => status(see(i), now).level !== 'ok');
  const shown = all ? items : low;
  const editor = canWrite(share, 'item') && canWrite(share, 'move');
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{all ? tcircle.allStock : tcircle.stockLow}</Eyebrow>
      {shown.length === 0 && <Muted>{items.length ? tcircle.stockOk : tcw.noStock(who)}</Muted>}
      {shown.map((i) => (
        <View key={i.id} style={{ gap: space.xs }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>{tName(i.name)}</Body>
            <Discuss owner={owner} thread={threadKey('item', i.id)} title={tName(i.name)} />
          </Row>
          {estimateLine(see(i), now) ? <Muted testID="estimate" style={{ fontSize: 13 }}>{estimateLine(see(i), now)}</Muted> : null}
          {i.box ? <Muted>{tpk.boxOf(boxWord(i.box.label, 1, tpk.words), i.box.size, i.unit)}</Muted> : null}
          {editor ? (
            <Stepper name={tName(i.name)} value={i.qty} unit={i.unit} onMinus={() => count(i.id, -1)} onPlus={() => count(i.id, 1)} onSet={(n) => n !== i.qty && count(i.id, Math.round((n - i.qty) * 1000) / 1000, { reason: 'correct' })} lastCount={!!estimateLine(see(i), now)} />
          ) : (
            <Mono>
              {num(i.qty)} {unitFor(i.qty, i.unit)}
            </Mono>
          )}
        </View>
      ))}
      <Button compact variant="soft" icon="cube-outline" label={thh.open} onPress={() => router.push(`/stock?chez=${owner}` as Href)} style={{ alignSelf: 'flex-start' }} />
      {items.length > low.length && <Button compact variant="ghost" label={all ? tcircle.stockLow : tcircle.allStock} onPress={() => setAll(!all)} />}
      {editor && (
        <View style={{ gap: space.sm }}>
          <Field label={tcircle.addItem} value={name} onChangeText={setName} maxLength={80} />
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <AmountField label={tcircle.qty} value={qty} onChangeText={setQty} rule={RULES.stock} style={{ minWidth: 80 }} />
            <Field label={tcircle.unit} value={unit} onChangeText={setUnit} maxLength={20} style={{ minWidth: 80 }} />
            <Button
              icon="add"
              label={tcircle.add}
              disabled={!name.trim() || anyInvalid([qty, RULES.stock])}
              onPress={() => {
                const id = uid();
                const item: Item = { id, name: name.trim(), icon: 'cube-outline', unit: unit.trim() || 'u', qty: amountOf(qty) ?? 0, minQty: 0, leadDays: 3, createdAt: Date.now() };
                void write('item', id, item as unknown as Record<string, unknown>);
                setName('');
                setQty('');
              }}
            />
          </Row>
        </View>
      )}
    </Card>
  );
}

function SharedRoutine({ owner, list, entries }: { owner: string; list: List; entries: ListItem[] }) {
  const c = usePalette();
  const last = sessionsOf(entries, list.id)[0];
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body style={{ flex: 1, fontSize: 17 }}>{list.name}</Body>
        <Discuss owner={owner} thread={threadKey('list', list.id)} title={list.name} />
      </Row>
      {last ? <Mono style={{ color: c.muted, fontSize: 13 }}>{two.lastDone(dayText(last.session.startedAt))}</Mono> : null}
      {blocksOf(list.chapters, exercisesOf(entries, list.id)).map((b, bi) => (
        <View key={b.name || '_'}>
          {b.name ? <Body style={{ fontFamily: font.textMedium }}>{`${bi + 1}  ${b.name}${b.rounds > 1 ? ` · ${two.roundsOf(b.rounds)}` : ''}`}</Body> : null}
          {b.exercises.map((e, i) => (
            <Row key={e.id} testID="owner-entry" style={{ minHeight: 36, gap: space.sm }}>
              <Mono style={{ color: c.muted, fontSize: 13 }}>{numberOf(b.name ? bi : undefined, i)}</Mono>
              <Body style={{ flex: 1 }}>{e.text}</Body>
              <Mono style={{ color: c.muted, fontSize: 13 }}>{exerciseText(exerciseOf(e))}</Mono>
            </Row>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Lists (lib/lists.ts): open entries first; editors tick and add, like on the owner's phone. */
function Lists({ name, owner, me, share, lists, entries, write }: { name: string; owner: string; me: string; share: Share; lists: List[]; entries: ListItem[]; write: Write }) {
  const c = usePalette();
  const editor = canWrite(share, 'listItem');
  const tint = useSwapTint();
  const [text, setText] = useState<Record<string, string>>({});
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{tcircle.lists}</Eyebrow>
      {lists.length === 0 && <Muted>{tcw.noLists(name)}</Muted>}
      {sortLists(lists).map((l) => {
        // A workout is read here, done by its owner.
        if (l.kind === 'workout') return <SharedRoutine key={l.id} owner={owner} list={l} entries={entries} />;
        // A list that starts over: what was ticked before this period is to do again, as on the list screen.
        const { open, home, done } = splitEntries(current(l, entries, Date.now()), l.id);
        const typed = text[l.id] ?? '';
        return (
          <View key={l.id} style={{ gap: space.xs }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Body style={{ flex: 1, fontSize: 17 }}>{l.name}</Body>
              <Button compact variant="ghost" icon="open-outline" accessibilityLabel={`${tlx.openInMine} · ${l.name}`} onPress={() => router.push(`/lists/${l.id}?owner=${owner}` as Href)} />
              <Discuss owner={owner} thread={threadKey('list', l.id)} title={l.name} />
            </Row>
            {[...open, ...home, ...done].map((e) => {
              const qty = qtyLabel(e, num, unitFor);
              const price = linePrice(e);
              const text = [e.text, qty, price === undefined ? '' : euros(price)].filter(Boolean).join(' · ');
              // A task is never "at home".
              const atHome = l.kind !== 'todo' && !!e.home && !e.done;
              const swap = swapOf(e);
              return (
                <View key={e.id} testID="owner-entry" style={[atHome && { backgroundColor: c.homeSoft, borderRadius: radius.md }, swap && { backgroundColor: tint(swap.kind).bg, borderRadius: radius.md }]}>
                <Row style={{ gap: space.xs }}>
                  <Button
                    variant="ghost"
                    compact
                    icon={e.done ? 'checkbox' : atHome ? 'home' : 'square-outline'}
                    // A replaced entry shows its two lines beside the box instead.
                    label={swap ? undefined : text}
                    accessibilityLabel={atHome ? `${text}, ${th.label}` : swap ? `${text}, ${tk.kinds[swap.kind]}${colon} ${swap.text}` : text}
                    disabled={!editor}
                    accessibilityState={{ checked: e.done }}
                    onPress={() => {
                      const now = Date.now();
                      void write('listItem', e.id, { ...e, ...(e.done ? PUT_BACK : takenPatch(now, undefined, me)), home: e.home, updatedAt: now });
                    }}
                    style={swap ? undefined : { flex: 1, justifyContent: 'flex-start' }}
                  />
                  {swap && (
                    <View style={{ flex: 1, paddingTop: space.sm }}>
                      <SwapText swap={swap} original={text} />
                    </View>
                  )}
                  {editor && !e.done && l.kind !== 'todo' && (
                    <Button
                      variant="ghost"
                      compact
                      icon={e.home ? 'home' : 'home-outline'}
                      accessibilityLabel={`${th.toggle} · ${e.text}`}
                      {...pressedState(!!e.home)}
                      onPress={() => void write('listItem', e.id, { ...e, home: !e.home, updatedAt: Date.now() })}
                    />
                  )}
                </Row>
                </View>
              );
            })}
            {editor && (
              <Row style={{ alignItems: 'flex-end' }}>
                <Field label={l.kind === 'todo' ? tlx.addTask : tcircle.addEntry} value={typed} onChangeText={(v) => setText({ ...text, [l.id]: v })} maxLength={200} />
                <Button
                  icon="add"
                  accessibilityLabel={tcircle.add}
                  disabled={!typed.trim()}
                  onPress={() => {
                    const now = Date.now();
                    const id = uid();
                    const parsed = readEntry(l.kind, typed);
                    const price = isShopList(l.kind) ? (parsed.price ?? pastPrice(entries, l.id, parsed)) : undefined;
                    const entry: ListItem = { id, listId: l.id, ...parsed, ...(price !== undefined ? { price } : {}), done: false, addedBy: me, createdAt: now, updatedAt: now, order: nextOrder([...open, ...home]) };
                    void write('listItem', id, entry as unknown as Record<string, unknown>);
                    setText({ ...text, [l.id]: '' });
                  }}
                />
              </Row>
            )}
          </View>
        );
      })}
    </Card>
  );
}
