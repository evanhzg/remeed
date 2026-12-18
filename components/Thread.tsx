import { useCallback, useEffect, useState } from 'react';
import { Animated, Image, Modal, Pressable, Text, View } from 'react-native';
import { popStyle, usePop } from '@/components/Pop';
import { DateField, TimeField } from '@/components/Reminders';
import { Body, Button, Card, Field, Icon, IconButton, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { addSuggestion } from '@/lib/chatAdd';
import { pieces } from '@/lib/chatSuggest';
import type { Message } from '@/lib/circle';
import {
  clearMark, deleteMessage, isFollowing, loadMarks, loadMessages, loadPhoto, type Mark, names, sendMessage, sendPhoto, setFollow, setMark, setReminder, useMe, watchThread,
} from '@/lib/circleApi';
import { dayKey } from '@/lib/diabetes';
import { dateLocale, tcircle, t, th } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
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

function RemindPicker({ onSave, onCancel }: { onSave: (iso: string) => void; onCancel: () => void }) {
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

/** Add or refuse a suggestion: two bubbles that pop out like the +'s. */
function SuggestBubbles({ tag, open, busy, onAdd, onRefuse }: { tag: string; open: boolean; busy: boolean; onAdd: () => void; onRefuse: () => void }) {
  const c = usePalette();
  const { values, shown } = usePop(2, open);
  // Keeps its words while it shrinks away.
  const [kept, setKept] = useState(tag);
  useEffect(() => {
    if (tag) setKept(tag);
  }, [tag]);
  tag = tag || kept;
  if (!shown) return null;
  const bubble = (i: number, icon: 'add' | 'close', label: string, onPress: () => void, main: boolean) => (
    <Animated.View key={icon} style={popStyle(values[i], 24)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={busy}
        onPress={onPress}
        style={({ pressed }) => [
          { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 40, paddingLeft: 4, paddingRight: space.md, borderRadius: radius.pill, borderWidth: 1, backgroundColor: c.bar, borderColor: c.line, boxShadow: c.shadowRaised },
          pressed && { transform: [{ scale: 0.95 }], backgroundColor: c.accentSoft },
        ]}>
        <View style={{ width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? c.accentSoft : c.bgMuted }}>
          <Icon name={icon} size={18} color={main ? c.accentText : c.ink2} />
        </View>
        <Text numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 14, color: c.ink }}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
  return (
    <Row testID="suggest-bubbles" style={{ gap: space.sm, flexWrap: 'wrap' }}>
      {bubble(0, 'add', tcircle.suggestAdd(tag), onAdd, true)}
      {bubble(1, 'close', tcircle.suggestRefuse, onRefuse, false)}
    </Row>
  );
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
  // Without an undo (a member's entry in the owner's list), the toast only closes.
  const toast = (text: string, onUndo?: () => void) =>
    useToast.getState().show(onUndo ? { text, action: tcircle.undo, onUndo } : { text, action: t.close, onUndo: () => undefined });

  const decide = (state: Mark['state']) =>
    act(async () => {
      const it = chip;
      if (!it) return;
      let undo: (() => void) | undefined;
      let listName = '';
      if (state === 'added') ({ undo, listName } = await addSuggestion(me, owner, thread, it.tag));
      await setMark(me, owner, it.id, it.tag, state);
      setChip(null);
      const back = () => {
        undo?.();
        void clearMark(it.id, it.tag).then(load, load);
      };
      // A member can't take an entry back out of the owner's list: only the refusal is undone.
      toast(state === 'added' ? tcircle.suggestDone(it.tag, listName) : tcircle.suggestNo(it.tag), state === 'added' && !undo ? undefined : back);
    });

  const remindRow = picking === 'new' && (
    <RemindPicker
      onCancel={() => setPicking(null)}
      onSave={(iso) => {
        setRemind(iso);
        setPicking(null);
      }}
    />
  );

  const dock = (
    <View testID="chat-dock" style={{ gap: space.sm }}>
      {remindRow}
      {photo ? (
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Image testID="photo-preview" source={{ uri: photoUri(photo) }} style={{ width: 72, height: 72, borderRadius: radius.md }} resizeMode="cover" />
          <View style={{ flex: 1, gap: space.xs }}>
            <Button compact variant="ghost" icon="close" label={tcircle.removePhoto} onPress={() => setPhoto(null)} style={{ alignSelf: 'flex-start' }} />
            <Muted style={{ fontSize: 12 }}>{tcircle.photoHint}</Muted>
          </View>
        </Row>
      ) : null}
      {/* What goes with the next message, as icons just above the field. */}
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
      {/* The button stays level with the last line as the message grows. */}
      <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
        <Field bare label={tcircle.message} value={text} onChangeText={setText} multiline maxLength={2000} />
        <Button
          icon="send"
          accessibilityLabel={tcircle.send}
          disabled={busy || (!text.trim() && !photo)}
          onPress={act(async () => {
            if (photo) await sendPhoto(me, owner, thread, text, photo, remind);
            else await sendMessage(me, owner, thread, text, remind);
            setPhoto(null);
            setText('');
            setRemind(null);
            setFollowing(true);
          })}
        />
      </Row>
      {error ? <Muted style={{ color: c.danger, fontSize: 13 }}>{error}</Muted> : null}
    </View>
  );

  return (
    <Screen footer={dock} stickToEnd>
      <PageHeader back title={title} onClose={onBack} />
      {messages.length === 0 && <Muted testID="thread-empty">{tcircle.empty}</Muted>}
      {messages.map((m) => {
        const mine = m.author_id === me;
        const open = chip?.id === m.id ? chip : null;
        return (
          <Card key={m.id} testID="message" style={{ gap: space.xs, borderRadius: radius.lg, backgroundColor: mine ? c.accentSoft : c.bg, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '92%' }}>
            <Muted style={{ fontSize: 12 }}>
              {mine ? tcircle.you : who[m.author_id] || tcircle.someone} · {when(m.created_at)}
            </Muted>
            {m.photo ? <MessagePhoto id={m.id} onOpen={setViewing} /> : null}
            {m.body ? <MessageText m={m} marks={marks} open={chip} onChip={(k) => setChip(chip?.id === k.id && chip.tag === k.tag ? null : k)} /> : null}
            <SuggestBubbles tag={open?.tag ?? ''} open={!!open} busy={busy} onAdd={decide('added')} onRefuse={decide('refused')} />
            {m.remind_at ? (
              <Muted style={{ fontSize: 13, color: c.accent }}>
                ⏰ {tcircle.remindAt(when(m.remind_at))}
              </Muted>
            ) : null}
            {mine && picking === m.id && (
              <RemindPicker onCancel={() => setPicking(null)} onSave={(iso) => void act(async () => { await setReminder(m.id, iso); setPicking(null); })()} />
            )}
            {mine && picking !== m.id && (
              <Row style={{ gap: space.xs, flexWrap: 'wrap' }}>
                {m.remind_at ? (
                  <Button compact variant="ghost" icon="alarm-outline" label={tcircle.clearReminder} disabled={busy} onPress={act(() => setReminder(m.id, null))} />
                ) : (
                  <Button compact variant="ghost" icon="alarm-outline" label={tcircle.remindMe} onPress={() => setPicking(m.id)} />
                )}
                <Button compact variant="ghost" icon="trash-outline" accessibilityLabel={tcircle.deleteMsg} disabled={busy} onPress={act(() => deleteMessage(m.id))} />
              </Row>
            )}
          </Card>
        );
      })}
      <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />
    </Screen>
  );
}
