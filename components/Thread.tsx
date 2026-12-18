import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, PanResponder, Platform, Pressable, Text, View } from 'react-native';
import { Sheet } from '@/components/GoalsBits';
import { popStyle, usePop } from '@/components/Pop';
import { DateField, TimeField } from '@/components/Reminders';
import { Body, Button, Card, Field, Icon, IconButton, type IconName, Muted, PageHeader, Row, SaveBar, Screen, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { type Added, addSuggestion } from '@/lib/chatAdd';
import { pieces } from '@/lib/chatSuggest';
import type { Message } from '@/lib/circle';
import {
  clearMark, deleteMessage, editMessage, flagMessage, isFollowing, loadMarks, loadMessages, loadPhoto, type Mark, names, sendMessage, sendPhoto, setFollow, setMark, setReminder, useMe, watchThread,
} from '@/lib/circleApi';
import { dayKey } from '@/lib/diabetes';
import { dateLocale, num, tcircle, t, th, tl } from '@/lib/i18n';
import { tic } from '@/lib/iconsText';
import { type Photo, photoUri, pickImage, shrinkPhoto } from '@/lib/photo';
import { parseTime } from '@/lib/reminders';

const when = (iso: string) => new Date(iso).toLocaleString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** A local date and time → ISO, or null when incomplete. */
function toIso(day: string, time: string): string | null {
  const hm = parseTime(time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !hm) return null;
  const d = new Date(`${day}T${String(hm[0]).padStart(2, '0')}:${String(hm[1]).padStart(2, '0')}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function RemindPicker({ onSave, onCancel, onClear }: { onSave: (iso: string) => void; onCancel: () => void; onClear?: () => void }) {
  const [day, setDay] = useState(dayKey(new Date()));
  const [time, setTime] = useState('');
  const iso = toIso(day, time);
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ flexWrap: 'wrap', gap: space.md }}>
        <DateField label={t.date} value={day} onChange={setDay} />
        <TimeField label={t.timeLabel} value={time} onChange={setTime} />
      </Row>
      <Row style={{ gap: space.sm }}>
        <Button compact icon="alarm-outline" label={tcircle.remindMe} disabled={!iso || Date.parse(iso!) <= Date.now()} onPress={() => iso && onSave(iso)} />
        {onClear && <Button compact variant="ghost" icon="alarm-outline" label={tcircle.clearReminder} onPress={onClear} />}
        <Button compact variant="ghost" icon="close" accessibilityLabel={t.close} onPress={onCancel} />
      </Row>
    </View>
  );
}

/** A message's photo, loaded on its own; a tap shows it whole. */
function MessagePhoto({ id, onOpen }: { id: string; onOpen: (p: Photo) => void }) {
  const c = usePalette();
  const [photo, setPhoto] = useState<Photo | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    loadPhoto(id).then(
      (p) => alive && setPhoto(p),
      () => alive && setPhoto(null),
    );
    return () => {
      alive = false;
    };
  }, [id]);
  const box = { width: 240, maxWidth: '100%' as const, borderRadius: radius.md, backgroundColor: c.lineDefault };
  if (photo === undefined) return <View style={{ ...box, height: 160 }} />;
  if (photo === null) return <Muted style={{ fontSize: 13 }}>📷 {tcircle.photoGone}</Muted>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tcircle.openPhoto} testID="message-photo" onPress={() => onOpen(photo)}>
      <Image source={{ uri: photoUri(photo) }} style={{ ...box, aspectRatio: photo.width / photo.height }} resizeMode="cover" />
    </Pressable>
  );
}

/** A photo over the whole screen. */
function PhotoViewer({ photo, onClose }: { photo: Photo | null; onClose: () => void }) {
  return (
    <Modal visible={!!photo} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.md }}>
        {photo ? <Image testID="photo-full" source={{ uri: photoUri(photo) }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
      </Pressable>
      <View style={{ position: 'absolute', top: space.lg, right: space.lg }}>
        <Button compact variant="soft" icon="close" accessibilityLabel={t.close} onPress={onClose} />
      </View>
    </Modal>
  );
}

type Chip = { id: string; tag: string };
const markKey = (id: string, tag: string) => `${id}|${tag}`;

/** A message's words, its "/" suggestions shown as chips: to decide, added (✓) or refused (struck). */
function MessageText({ m, marks, open, onChip }: { m: Message; marks: Record<string, Mark>; open: Chip | null; onChip: (c: Chip) => void }) {
  const c = usePalette();
  return (
    <Body>
      {pieces(m.body).map((p, i) => {
        if (!('tag' in p)) return p.text;
        const mark = marks[markKey(m.id, p.tag)];
        const isOpen = open?.id === m.id && open.tag === p.tag;
        const look = mark?.state === 'added'
          ? { backgroundColor: c.accentSoft, color: c.accentText }
          : mark?.state === 'refused'
            ? { color: c.muted, textDecorationLine: 'line-through' as const }
            : { backgroundColor: isOpen ? c.accent : c.accentSoft, color: isOpen ? c.onAccent : c.accentText };
        return (
          <Text
            key={i}
            testID="suggestion"
            accessibilityRole={mark ? undefined : 'button'}
            accessibilityLabel={mark ? `${p.tag}, ${mark.state === 'added' ? tcircle.suggestAdded : tcircle.suggestRefused}` : tcircle.suggestOpen(p.tag)}
            onPress={mark ? undefined : () => onChip({ id: m.id, tag: p.tag })}
            style={[{ fontFamily: font.textMedium, borderRadius: radius.pill, paddingHorizontal: 6 }, look, !mark && ({ cursor: 'pointer' } as object)]}>
            {mark?.state === 'added' ? '✓ ' : mark ? '' : '+ '}
            {p.tag}
          </Text>
        );
      })}
    </Body>
  );
}

type Bubble = { key: string; icon: IconName; label: string; onPress: () => void; tone?: 'main' | 'danger' };
const MAX_BUBBLES = 4;

/** A few choices that pop out like the + menu's, and shrink away when closed (keeping their words meanwhile). */
function Bubbles({ open, items, busy, testID }: { open: boolean; items: Bubble[]; busy?: boolean; testID: string }) {
  const c = usePalette();
  const { values, shown } = usePop(MAX_BUBBLES, open);
  const kept = useRef(items);
  if (open) kept.current = items;
  if (!shown) return null;
  return (
    <Row testID={testID} style={{ gap: space.sm, flexWrap: 'wrap' }}>
      {kept.current.slice(0, MAX_BUBBLES).map((b, i) => {
        const tint = b.tone === 'main' ? c.accentText : b.tone === 'danger' ? c.danger : c.ink2;
        return (
          <Animated.View key={b.key} style={popStyle(values[i], 24)}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={b.label}
              disabled={busy}
              onPress={b.onPress}
              style={({ pressed }) => [
                { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40, paddingLeft: 4, paddingRight: space.md, borderRadius: radius.pill, borderWidth: 1, backgroundColor: c.bar, borderColor: c.line, boxShadow: c.shadowRaised },
                pressed && { transform: [{ scale: 0.95 }], backgroundColor: c.accentSoft },
              ]}>
              <View style={{ width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: b.tone === 'main' ? c.accentSoft : c.bgMuted }}>
                <Icon name={b.icon} size={18} color={tint} />
              </View>
              <Text numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 14, color: b.tone === 'danger' ? c.danger : c.ink }}>
                {b.label}
              </Text>
            </Pressable>
          </Animated.View>
        );
      })}
    </Row>
  );
}

const SWIPE_OPEN = -96;

/** Own messages: swiped left, a delete button shows behind; a tap on it deletes. */
function SwipeRow({ enabled, onDelete, children }: { enabled: boolean; onDelete: () => void; children: React.ReactNode }) {
  const c = usePalette();
  const x = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const [openState, setOpen] = useState(false);
  const settle = (to: number) => {
    at.current = to;
    setOpen(to !== 0);
    Animated.spring(x, { toValue: to, useNativeDriver: Platform.OS !== 'web', stiffness: 300, damping: 30, mass: 0.9 }).start();
  };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => x.setValue(Math.max(SWIPE_OPEN - 30, Math.min(0, at.current + g.dx))),
      onPanResponderRelease: (_, g) => settle(at.current + g.dx < SWIPE_OPEN / 2 ? SWIPE_OPEN : 0),
      onPanResponderTerminate: () => settle(at.current),
    }),
  ).current;
  if (!enabled) return <>{children}</>;
  return (
    <View>
      {/* As tall as the card, with its corners, in the room the swipe opens. */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: -SWIPE_OPEN, flexDirection: 'row', alignItems: 'stretch', justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tcircle.deleteMsg}
          accessibilityElementsHidden={!openState}
          aria-hidden={!openState}
          onPress={onDelete}
          testID="swipe-delete"
          style={({ pressed }) => ({ width: -SWIPE_OPEN - space.sm, height: '100%', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: pressed ? c.warm : c.danger })}>
          <Icon name="trash-outline" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontFamily: font.textMedium, fontSize: 12 }}>{t.delete}</Text>
        </Pressable>
      </View>
      <Animated.View {...pan.panHandlers} style={[{ transform: [{ translateX: x }] }, Platform.OS === 'web' && ({ touchAction: 'pan-y' } as object)]}>
        {children}
      </Animated.View>
    </View>
  );
}

/** What a "/" suggestion became, in a bubble: a tap changes the entry, "Annuler" takes it back. */
type Done = { key: number; text: string; added?: Added; undo?: () => void };

function DoneBubble({ done, onEdit, onUndo }: { done: Done | null; onEdit: (a: Added) => void; onUndo: () => void }) {
  const c = usePalette();
  const { values, shown } = usePop(1, !!done);
  const kept = useRef(done);
  if (done) kept.current = done;
  const d = kept.current;
  if (!shown || !d) return null;
  return (
    <Animated.View testID="done-bubble" style={[popStyle(values[0], 24), { alignSelf: 'center' }]}>
      <Row style={{ gap: space.xs, paddingLeft: space.md, paddingRight: 4, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, backgroundColor: c.bar, borderColor: c.line, boxShadow: c.shadowRaised }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={d.added ? `${d.text}. ${tcircle.editAdded}` : d.text}
          disabled={!d.added}
          onPress={() => d.added && onEdit(d.added)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1, minHeight: 44 }}>
          <Text numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 14, color: c.ink, flexShrink: 1 }}>
            {d.text}
          </Text>
          {d.added ? <Icon name="create-outline" size={16} color={c.accentText} /> : null}
        </Pressable>
        {d.undo ? <Button compact variant="ghost" label={tcircle.undo} onPress={onUndo} /> : null}
      </Row>
    </Animated.View>
  );
}

/** Change what a suggestion added: its words, quantity, brand, type, note. */
function EditAdded({ added, onClose, onSaved }: { added: Added | null; onClose: () => void; onSaved: () => void }) {
  const e = added?.entry;
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    if (e) setF({ text: e.text, qty: e.qty === undefined ? '' : num(e.qty), unit: e.unit ?? '', brand: e.brand ?? '', variant: e.variant ?? '', note: e.note ?? '' });
  }, [e]);
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    if (!added || !f.text?.trim()) return;
    const n = parseFloat((f.qty ?? '').replace(',', '.'));
    await added.save({
      text: f.text.trim(),
      qty: n > 0 ? n : undefined,
      unit: f.unit?.trim() || undefined,
      brand: f.brand?.trim() || undefined,
      variant: f.variant?.trim() || undefined,
      note: f.note?.trim() || undefined,
    });
    onSaved();
  };
  return (
    <Sheet open={!!added} title={e?.text ?? ''} onClose={onClose} testID="edit-added">
      <Field label={tl.text} value={f.text} onChangeText={set('text')} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Field label={tl.qty} value={f.qty} onChangeText={set('qty')} inputMode="decimal" />
        <Field label={tl.unit} value={f.unit} onChangeText={set('unit')} />
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Field label={tic.brand} value={f.brand} onChangeText={set('brand')} maxLength={60} />
        <Field label={tic.variant} value={f.variant} onChangeText={set('variant')} placeholder={tic.variantHint} maxLength={60} />
      </Row>
      <Field label={tl.note} value={f.note} onChangeText={set('note')} />
      <SaveBar inline icon="checkmark" onSave={() => void save()} disabled={!f.text?.trim()} />
    </Sheet>
  );
}

/** Brings a message into view (a pinned one, from the list). */
function showMessage(id: string) {
  if (Platform.OS !== 'web') return;
  document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/** The chat on one element of `owner`'s space, as a whole screen: messages above, the field pinned below. */
export function Thread({ owner, thread, title, onBack }: { owner: string; thread: string; title: string; onBack: () => void }) {
  const me = useMe();
  if (me) return <Signed me={me.id} owner={owner} thread={thread} title={title} onBack={onBack} />;
  return (
    <Screen>
      <PageHeader back title={title} onClose={onBack} />
      {me === null ? <Muted>{tcircle.chatSignIn}</Muted> : null}
    </Screen>
  );
}

function Signed({ me, owner, thread, title, onBack }: { me: string; owner: string; thread: string; title: string; onBack: () => void }) {
  const c = usePalette();
  const [messages, setMessages] = useState<Message[]>([]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [who, setWho] = useState<Record<string, string>>({});
  /** null until loaded, so the switch never shows a wrong state. */
  const [following, setFollowing] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [viewing, setViewing] = useState<Photo | null>(null);
  const [remind, setRemind] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null); // message id, or 'new'
  const [chip, setChip] = useState<Chip | null>(null);
  const [menu, setMenu] = useState<string | null>(null); // message id whose menu is open
  const [editing, setEditing] = useState<Message | null>(null);
  const [pins, setPins] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [changing, setChanging] = useState<Added | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // The owner starts following when someone else first writes, so read it again each time.
    isFollowing(me, owner, thread).then(setFollowing, () => undefined);
    try {
      const list = await loadMessages(owner, thread);
      setMessages(list);
      const withTags = list.filter((m) => m.body.includes('/')).map((m) => m.id);
      const got = await loadMarks(withTags).catch(() => [] as Mark[]);
      setMarks(Object.fromEntries(got.map((k) => [markKey(k.message_id, k.tag), k])));
      setWho(await names([...list.map((m) => m.author_id), me]));
      setError('');
    } catch {
      setError(tcircle.loadFailed);
    }
  }, [owner, thread, me]);

  useEffect(() => {
    void load();
    return watchThread(owner, thread, () => void load());
  }, [me, owner, thread, load]);

  // The confirmation shrinks away by itself, unless its entry is being changed.
  useEffect(() => {
    if (!done || changing) return;
    const timer = setTimeout(() => setDone((d) => (d?.key === done.key ? null : d)), 7000);
    return () => clearTimeout(timer);
  }, [done, changing]);

  const act = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      const why = String((e as { message?: unknown })?.message ?? '');
      setError(why.includes('photo_limit') ? tcircle.photoLimit : why === 'no_access' || why === 'no_list' ? tcircle.suggestNoAccess : tcircle.error);
    } finally {
      setBusy(false);
    }
  };

  const decide = (state: Mark['state']) =>
    act(async () => {
      const it = chip;
      if (!it) return;
      const added = state === 'added' ? await addSuggestion(me, owner, thread, it.tag) : undefined;
      await setMark(me, owner, it.id, it.tag, state);
      setChip(null);
      const back = () => {
        added?.undo?.();
        setDone(null);
        void clearMark(it.id, it.tag).then(load, load);
      };
      // A member can't take an entry back out of the owner's list: only the refusal is undone.
      setDone({ key: Date.now(), text: added ? tcircle.suggestDone(it.tag, added.listName) : tcircle.suggestNo(it.tag), added, undo: added && !added.undo ? undefined : back });
    });

  const menuFor = (m: Message, mine: boolean): Bubble[] => {
    const close = (fn: () => Promise<void>) => () => {
      setMenu(null);
      void act(fn)();
    };
    return [
      ...(mine && m.body
        ? [{ key: 'edit', icon: 'create-outline' as const, label: tcircle.editMsg, onPress: () => {
            setMenu(null);
            setPhoto(null);
            setEditing(m);
            setText(m.body);
          } }]
        : []),
      { key: 'pin', icon: m.pinned ? ('pin' as const) : ('pin-outline' as const), label: m.pinned ? tcircle.unpin : tcircle.pin, onPress: close(() => flagMessage(m.id, { pinned: !m.pinned })) },
      { key: 'important', icon: m.important ? ('star' as const) : ('star-outline' as const), label: m.important ? tcircle.notImportant : tcircle.important, onPress: close(() => flagMessage(m.id, { important: !m.important })) },
      ...(mine ? [{ key: 'delete', icon: 'trash-outline' as const, label: t.delete, tone: 'danger' as const, onPress: close(() => deleteMessage(m.id)) }] : []),
    ];
  };

  const pinned = messages.filter((m) => m.pinned);
  const send = act(async () => {
    if (editing) {
      await editMessage(editing.id, text);
      setEditing(null);
      setText('');
      return;
    }
    if (photo) await sendPhoto(me, owner, thread, text, photo, remind);
    else await sendMessage(me, owner, thread, text, remind);
    setPhoto(null);
    setText('');
    setRemind(null);
    setFollowing(true);
  });

  const dock = (
    <View testID="chat-dock" style={{ gap: space.sm }}>
      <DoneBubble done={done} onEdit={setChanging} onUndo={() => done?.undo?.()} />
      {picking === 'new' && (
        <RemindPicker
          onCancel={() => setPicking(null)}
          onSave={(iso) => {
            setRemind(iso);
            setPicking(null);
          }}
        />
      )}
      {photo ? (
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Image testID="photo-preview" source={{ uri: photoUri(photo) }} style={{ width: 72, height: 72, borderRadius: radius.md }} resizeMode="cover" />
          <View style={{ flex: 1, gap: space.xs }}>
            <Button compact variant="ghost" icon="close" label={tcircle.removePhoto} onPress={() => setPhoto(null)} style={{ alignSelf: 'flex-start' }} />
            <Muted style={{ fontSize: 12 }}>{tcircle.photoHint}</Muted>
          </View>
        </Row>
      ) : null}
      {editing ? (
        <Row testID="editing" style={{ gap: space.sm }}>
          <Icon name="create-outline" size={18} color={c.accentText} />
          <Muted style={{ flex: 1, color: c.accentText }}>{tcircle.editing}</Muted>
          <IconButton
            icon="close"
            label={tcircle.cancelEdit}
            onPress={() => {
              setEditing(null);
              setText('');
            }}
          />
        </Row>
      ) : (
        // What goes with the next message, as icons just above the field.
        <Row style={{ gap: space.sm }}>
          {following !== null && (
            <IconButton
              testID="follow"
              icon={following ? 'notifications' : 'notifications-off-outline'}
              label={following ? th.notifyOn : th.notifyOff}
              on={following}
              disabled={busy}
              onPress={act(async () => {
                await setFollow(me, owner, thread, !following);
                setFollowing(!following);
              })}
            />
          )}
          <IconButton
            testID="remind-next"
            icon="alarm-outline"
            label={remind ? tcircle.remindAt(when(remind)) : tcircle.remindMe}
            on={!!remind || picking === 'new'}
            onPress={() => (remind ? setRemind(null) : setPicking(picking === 'new' ? null : 'new'))}
          />
          <IconButton
            icon="image-outline"
            label={tcircle.addPhoto}
            disabled={busy}
            onPress={() => {
              // Opened in the tap itself: browsers refuse a picker opened later.
              void pickImage().then(async (file) => {
                if (!file) return;
                try {
                  setPhoto(await shrinkPhoto(file));
                  setError('');
                } catch {
                  setError(tcircle.photoFailed);
                }
              });
            }}
          />
          {remind ? (
            <Muted numberOfLines={1} style={{ flex: 1, fontSize: 13, color: c.accentText }}>
              {tcircle.remindAt(when(remind))}
            </Muted>
          ) : null}
        </Row>
      )}
      {/* The button stays level with the last line as the message grows. */}
      <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
        <Field bare label={tcircle.message} value={text} onChangeText={setText} multiline maxLength={2000} />
        <Button
          icon={editing ? 'checkmark' : 'send'}
          accessibilityLabel={editing ? tcircle.saveEdit : tcircle.send}
          disabled={busy || (editing ? !text.trim() && !editing.photo : !text.trim() && !photo)}
          onPress={send}
        />
      </Row>
      {error ? <Muted style={{ color: c.danger, fontSize: 13 }}>{error}</Muted> : null}
    </View>
  );

  return (
    <Screen footer={dock} stickToEnd>
      <PageHeader
        back
        title={title}
        onClose={onBack}
        right={
          pinned.length ? (
            <View>
              <Button variant="ghost" icon="pin-outline" accessibilityLabel={tcircle.pinnedCount(pinned.length)} onPress={() => setPins(true)} />
              <View pointerEvents="none" style={{ position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: radius.pill, paddingHorizontal: 4, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: c.onAccent, fontSize: 11, fontFamily: font.textMedium }}>{pinned.length}</Text>
              </View>
            </View>
          ) : undefined
        }
      />
      {messages.length === 0 && <Muted testID="thread-empty">{tcircle.empty}</Muted>}
      {messages.map((m) => {
        const mine = m.author_id === me;
        const open = chip?.id === m.id ? chip : null;
        const author = mine ? tcircle.you : who[m.author_id] || tcircle.someone;
        const remindIcon = mine ? (
          <Pressable
            testID="message-remind"
            accessibilityRole="button"
            accessibilityLabel={m.remind_at ? tcircle.remindAt(when(m.remind_at)) : tcircle.remindMe}
            onPress={() => setPicking(picking === m.id ? null : m.id)}
            hitSlop={8}
            style={({ pressed }) => ({ width: 32, height: 32, marginTop: -6, marginRight: -6, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
            <Icon name={m.remind_at ? 'alarm' : 'alarm-outline'} size={18} color={m.remind_at ? c.accent : c.muted} />
          </Pressable>
        ) : m.remind_at ? (
          <View accessible role="img" aria-label={tcircle.remindAt(when(m.remind_at))}>
            <Icon name="alarm" size={18} color={c.accent} />
          </View>
        ) : null;
        return (
          <View key={m.id} nativeID={`msg-${m.id}`} style={{ gap: space.xs, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '92%' }}>
            <SwipeRow enabled={mine} onDelete={act(() => deleteMessage(m.id))}>
              <Pressable
                accessibilityHint={tcircle.holdHint}
                accessibilityActions={[{ name: 'longpress', label: tcircle.actions }]}
                onAccessibilityAction={() => setMenu(m.id)}
                onLongPress={() => setMenu(menu === m.id ? null : m.id)}
                delayLongPress={400}
                onPress={() => menu === m.id && setMenu(null)}>
                <Card
                  testID="message"
                  style={{
                    gap: space.xs,
                    borderRadius: radius.lg,
                    backgroundColor: m.important ? c.warmSoft : mine ? c.accentSoft : c.bg,
                    ...(m.important ? { borderColor: `${c.warm}66` } : {}),
                  }}>
                  <Row style={{ gap: space.xs, alignItems: 'flex-start' }}>
                    <Muted style={{ fontSize: 12, flexShrink: 1 }}>
                      {author} · {when(m.created_at)}
                    </Muted>
                    {m.edited_at ? (
                      <View testID="edited" accessible role="img" aria-label={tcircle.edited}>
                        <Icon name="create-outline" size={13} color={c.muted} />
                      </View>
                    ) : null}
                    {m.pinned ? (
                      <View testID="pinned" accessible role="img" aria-label={tcircle.pinnedOne}>
                        <Icon name="pin" size={13} color={c.muted} />
                      </View>
                    ) : null}
                    <View style={{ flex: 1, minWidth: space.md }} />
                    {remindIcon}
                  </Row>
                  {m.photo ? <MessagePhoto id={m.id} onOpen={setViewing} /> : null}
                  {m.body ? <MessageText m={m} marks={marks} open={chip} onChip={(k) => setChip(chip?.id === k.id && chip.tag === k.tag ? null : k)} /> : null}
                </Card>
              </Pressable>
            </SwipeRow>
            <Bubbles
              testID="suggest-bubbles"
              open={!!open}
              busy={busy}
              items={[
                { key: 'add', icon: 'add', label: tcircle.suggestAdd(open?.tag ?? ''), tone: 'main', onPress: decide('added') },
                { key: 'refuse', icon: 'close', label: tcircle.suggestRefuse, onPress: decide('refused') },
              ]}
            />
            <Bubbles testID="message-menu" open={menu === m.id} busy={busy} items={menuFor(m, mine)} />
            {mine && picking === m.id && (
              <RemindPicker
                onCancel={() => setPicking(null)}
                onClear={m.remind_at ? () => void act(async () => { await setReminder(m.id, null); setPicking(null); })() : undefined}
                onSave={(iso) => void act(async () => { await setReminder(m.id, iso); setPicking(null); })()}
              />
            )}
          </View>
        );
      })}
      <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />
      <Sheet open={pins} title={tcircle.pinnedTitle} onClose={() => setPins(false)} testID="pinned-list">
        {pinned.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => {
              setPins(false);
              setTimeout(() => showMessage(m.id), 250);
            }}
            style={({ pressed }) => ({ gap: 2, padding: space.sm, borderRadius: radius.md, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
            <Muted style={{ fontSize: 12 }}>
              {m.author_id === me ? tcircle.you : who[m.author_id] || tcircle.someone} · {when(m.created_at)}
            </Muted>
            <Body numberOfLines={3}>{m.body || `📷 ${tcircle.photo}`}</Body>
          </Pressable>
        ))}
      </Sheet>
      <EditAdded
        added={changing}
        onClose={() => setChanging(null)}
        onSaved={() => {
          setChanging(null);
          setDone(null);
        }}
      />
    </Screen>
  );
}
