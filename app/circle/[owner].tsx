import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { DateField } from '@/components/Reminders';
import { Body, Button, Card, Eyebrow, Field, Mono, Muted, Row, Screen, Stepper, Title, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { canWrite, type Share, threadKey, threadPath } from '@/lib/circle';
import { myShareIn, names, ownerRecords, type Rec, useMe, watchOwner, writeRecord } from '@/lib/circleApi';
import { withReadings, type Reading } from '@/lib/cgm';
import { DEFAULT_SETTINGS, dayKey, type Entry, formatGlucose, latest, type Settings } from '@/lib/diabetes';
import { dateLocale, num, tcircle, tName, ts } from '@/lib/i18n';
import { type Item, status } from '@/lib/predict';
import { type Reminder, resolveAll } from '@/lib/reminders';

const back = () => (router.canGoBack() ? router.back() : router.replace('/circle' as Href));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clock = (at: string | number) => new Date(at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });

/** Someone's shared space, read online (never copied into this phone's own stores). */
export default function OwnerSpace() {
  const { owner } = useLocalSearchParams<{ owner: string }>();
  const me = useMe();
  return (
    <Screen>
      {me === null ? (
        <>
          <Button variant="soft" icon="chevron-back" accessibilityLabel={ts.back} onPress={back} />
          <Muted>{tcircle.signInFirst}</Muted>
        </>
      ) : me ? (
        <Space owner={owner} me={me.id} />
      ) : null}
    </Screen>
  );
}

type Data = { share: Share | null; name: string; recs: Rec[] };

function Space({ owner, me }: { owner: string; me: string }) {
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
        ...(share.scopes.includes('stock') ? ['item'] : []),
        ...(share.scopes.includes('lists') ? ['list', 'listItem'] : []),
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
    return () => {
      stop();
      clearTimeout(timer.current);
    };
  }, [owner, load]);

  const write = (store: string, id: string, value: Record<string, unknown>) =>
    writeRecord(owner, store, id, value).then(load, () => setError(tcircle.error));

  const share = data?.share;
  const name = data?.name || tcircle.someone;
  const of = <T,>(store: string) => (data?.recs ?? []).filter((r) => r.store === store).map((r) => r.data as T);

  return (
    <>
      <Row>
        <Button variant="soft" icon="chevron-back" accessibilityLabel={ts.back} onPress={back} />
        <Title numberOfLines={1} style={{ flex: 1 }}>
          {data ? name : ''}
        </Title>
      </Row>
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      {data && !share && <Body>{tcircle.noAccess}</Body>}
      {share?.scopes.includes('diabetes') && <Today entries={of<Entry>('entry')} readings={of<Reading>('cgm')} settings={data!.recs.find((r) => r.store === 'settings' && r.id === 'diabetes')?.data as Partial<Settings> | undefined} />}
      {share?.scopes.includes('reminders') && <Reminders owner={owner} share={share} reminders={of<Reminder>('reminder')} items={of<Item>('item')} entries={of<Entry>('entry')} write={write} />}
      {share?.scopes.includes('stock') && <Stock owner={owner} share={share} items={of<Item>('item')} write={write} />}
      {share?.scopes.includes('lists') && <Lists owner={owner} share={share} lists={of<Record<string, unknown>>('list')} entries={of<Record<string, unknown>>('listItem')} write={write} />}
    </>
  );
}

type Write = (store: string, id: string, value: Record<string, unknown>) => Promise<void>;

function Discuss({ owner, thread, title }: { owner: string; thread: string; title: string }) {
  return <Button compact variant="ghost" icon="chatbubbles-outline" accessibilityLabel={`${tcircle.discussion} · ${title}`} onPress={() => router.push(threadPath(owner, thread, title) as Href)} />;
}

function Today({ entries, readings, settings }: { entries: Entry[]; readings: Reading[]; settings?: Partial<Settings> }) {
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
      <Muted>{tcircle.basalToday}</Muted>
      <Body>{basalToday ? tcircle.basalDone(clock(basalToday.at)) : tcircle.basalNot}</Body>
    </Card>
  );
}

function Reminders({ owner, share, reminders, items, entries, write }: { owner: string; share: Share; reminders: Reminder[]; items: Item[]; entries: Entry[]; write: Write }) {
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(dayKey(new Date()));
  const due = useMemo(
    () =>
      resolveAll(reminders.filter((r) => r.enabled !== false), { now: Date.now(), items, entries })
        // Late or coming up, the next few first.
        .filter((r) => r.dueAt !== null && r.state !== 'done' && r.state !== 'unscheduled')
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
        .slice(0, 6),
    [reminders, items, entries],
  );
  const editor = canWrite(share, 'reminder');
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{tcircle.remindersDue}</Eyebrow>
      {due.length === 0 && <Muted>{tcircle.nothingDue}</Muted>}
      {due.map((r) => (
        <Row key={r.id} style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Body>{r.title}</Body>
            {r.dueAt ? <Muted>{new Date(r.dueAt).toLocaleString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short', ...(r.at || r.time ? { hour: '2-digit', minute: '2-digit' } : {}) })}</Muted> : null}
          </View>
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

function Stock({ owner, share, items, write }: { owner: string; share: Share; items: Item[]; write: Write }) {
  const [all, setAll] = useState(false);
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const now = Date.now();
  const low = items.filter((i) => status(i, now).level !== 'ok');
  const shown = all ? items : low;
  const editor = canWrite(share, 'item') && canWrite(share, 'move');
  const bump = (i: Item, delta: number) => {
    void write('item', i.id, { ...i, qty: Math.max(0, i.qty + delta) });
    const id = uid();
    void write('move', id, { id, itemId: i.id, delta, reason: delta < 0 ? 'use' : 'restock', at: Date.now() });
  };
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{all ? tcircle.allStock : tcircle.stockLow}</Eyebrow>
      {shown.length === 0 && <Muted>{tcircle.stockOk}</Muted>}
      {shown.map((i) => (
        <View key={i.id} style={{ gap: space.xs }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>{tName(i.name)}</Body>
            <Discuss owner={owner} thread={threadKey('item', i.id)} title={tName(i.name)} />
          </Row>
          {editor ? (
            <Stepper value={i.qty} unit={i.unit} onMinus={() => bump(i, -1)} onPlus={() => bump(i, 1)} />
          ) : (
            <Mono>
              {i.qty} {i.unit}
            </Mono>
          )}
        </View>
      ))}
      {items.length > low.length && <Button compact variant="ghost" label={all ? tcircle.stockLow : tcircle.allStock} onPress={() => setAll(!all)} />}
      {editor && (
        <View style={{ gap: space.sm }}>
          <Field label={tcircle.addItem} value={name} onChangeText={setName} maxLength={80} />
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label={tcircle.qty} value={qty} onChangeText={setQty} inputMode="numeric" style={{ minWidth: 80 }} />
            <Field label={tcircle.unit} value={unit} onChangeText={setUnit} maxLength={20} style={{ minWidth: 80 }} />
            <Button
              icon="add"
              label={tcircle.add}
              disabled={!name.trim()}
              onPress={() => {
                const id = uid();
                const item: Item = { id, name: name.trim(), icon: 'cube-outline', unit: unit.trim() || 'u', qty: Math.max(0, parseInt(qty, 10) || 0), minQty: 0, leadDays: 3, createdAt: Date.now() };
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

/** Lists, shown from their stored shape (name/title, entries with listId, text and done). */
function Lists({ owner, share, lists, entries, write }: { owner: string; share: Share; lists: Record<string, unknown>[]; entries: Record<string, unknown>[]; write: Write }) {
  const editor = canWrite(share, 'listItem');
  const [text, setText] = useState<Record<string, string>>({});
  const label = (x: Record<string, unknown>) => String(x.name ?? x.title ?? x.text ?? '');
  return (
    <Card style={{ gap: space.sm }}>
      <Eyebrow>{tcircle.lists}</Eyebrow>
      {lists.length === 0 && <Muted>{tcircle.noLists}</Muted>}
      {lists.map((l) => {
        const id = String(l.id);
        const mine = entries.filter((e) => e.listId === id);
        return (
          <View key={id} style={{ gap: space.xs }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Body style={{ flex: 1, fontSize: 17 }}>{label(l)}</Body>
              <Discuss owner={owner} thread={threadKey('list', id)} title={label(l)} />
            </Row>
            {mine.map((e) => (
              <Button
                key={String(e.id)}
                variant="ghost"
                compact
                icon={e.done ? 'checkbox' : 'square-outline'}
                label={label(e)}
                disabled={!editor}
                accessibilityState={{ checked: !!e.done }}
                onPress={() => void write('listItem', String(e.id), { ...e, done: !e.done })}
                style={{ justifyContent: 'flex-start' }}
              />
            ))}
            {editor && (
              <Row style={{ alignItems: 'flex-end' }}>
                <Field label={tcircle.addEntry} value={text[id] ?? ''} onChangeText={(v) => setText({ ...text, [id]: v })} maxLength={200} />
                <Button
                  icon="add"
                  accessibilityLabel={tcircle.add}
                  disabled={!(text[id] ?? '').trim()}
                  onPress={() => {
                    const eid = uid();
                    void write('listItem', eid, { id: eid, listId: id, text: (text[id] ?? '').trim(), done: false, createdAt: Date.now() });
                    setText({ ...text, [id]: '' });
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
