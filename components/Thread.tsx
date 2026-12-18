import { useCallback, useEffect, useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { DateField, TimeField } from '@/components/Reminders';
import { Body, Button, Card, Field, Icon, Muted, Row, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import type { Message } from '@/lib/circle';
import { deleteMessage, isFollowing, loadMessages, loadPhoto, names, sendMessage, sendPhoto, setFollow, setReminder, useMe, watchThread } from '@/lib/circleApi';
import { dayKey } from '@/lib/diabetes';
import { dateLocale, tcircle, t, th } from '@/lib/i18n';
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

/** Following or not, told by icon, words and tint together. */
function FollowSwitch({ on, disabled, onPress }: { on: boolean; disabled: boolean; onPress: () => void }) {
  const c = usePalette();
  const fg = on ? c.accentText : c.ink2;
  const label = on ? th.notifyOn : th.notifyOff;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      aria-checked={on}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: space.sm,
        minHeight: size.tap,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? c.accentText : c.lineDefault,
        backgroundColor: on ? c.accentSoft : 'transparent',
      }}>
      <Icon name={on ? 'notifications' : 'notifications-off-outline'} size={20} color={fg} />
      <Body style={{ color: fg, fontSize: 14 }}>{label}</Body>
      {on ? <Icon name="checkmark" size={18} color={fg} /> : null}
    </Pressable>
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

/** The chat on one element of `owner`'s space. Signed out it only says to sign in. */
export function Thread({ owner, thread }: { owner: string; thread: string }) {
  const me = useMe();
  if (me === undefined) return null;
  if (me === null) return <Muted>{tcircle.chatSignIn}</Muted>;
  return <Signed me={me.id} owner={owner} thread={thread} />;
}

function Signed({ me, owner, thread }: { me: string; owner: string; thread: string }) {
  const c = usePalette();
  const [messages, setMessages] = useState<Message[]>([]);
  const [who, setWho] = useState<Record<string, string>>({});
  /** null until loaded, so the switch never shows a wrong state. */
  const [following, setFollowing] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [viewing, setViewing] = useState<Photo | null>(null);
  const [remind, setRemind] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null); // message id, or 'new'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // The owner starts following when someone else first writes, so read it again each time.
    isFollowing(me, owner, thread).then(setFollowing, () => undefined);
    try {
      const list = await loadMessages(owner, thread);
      setMessages(list);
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
      setError(String((e as { message?: unknown })?.message ?? '').includes('photo_limit') ? tcircle.photoLimit : tcircle.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      {following !== null && (
        <FollowSwitch
          on={following}
          disabled={busy}
          onPress={act(async () => {
            await setFollow(me, owner, thread, !following);
            setFollowing(!following);
          })}
        />
      )}
      <Muted style={{ fontSize: 13 }}>{tcircle.followHint}</Muted>

      {messages.length === 0 && <Muted testID="thread-empty">{tcircle.empty}</Muted>}
      {messages.map((m) => {
        const mine = m.author_id === me;
        return (
          <Card key={m.id} testID="message" style={{ gap: space.xs, borderRadius: radius.lg, backgroundColor: mine ? c.accentSoft : c.bg, alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '92%' }}>
            <Muted style={{ fontSize: 12 }}>
              {mine ? tcircle.you : who[m.author_id] || tcircle.someone} · {when(m.created_at)}
            </Muted>
            {m.photo ? <MessagePhoto id={m.id} onOpen={setViewing} /> : null}
            {m.body ? <Body selectable>{m.body}</Body> : null}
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

      {photo ? (
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Image testID="photo-preview" source={{ uri: photoUri(photo) }} style={{ width: 96, height: 96, borderRadius: radius.md }} resizeMode="cover" />
          <View style={{ flex: 1, gap: space.xs }}>
            <Button compact variant="ghost" icon="close" label={tcircle.removePhoto} onPress={() => setPhoto(null)} style={{ alignSelf: 'flex-start' }} />
            <Muted style={{ fontSize: 13 }}>{tcircle.photoHint}</Muted>
          </View>
        </Row>
      ) : null}
      {/* The buttons stay level with the last line as the message grows. */}
      <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
        <Button
          variant="soft"
          icon="image-outline"
          accessibilityLabel={tcircle.addPhoto}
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
        <Field label={tcircle.message} value={text} onChangeText={setText} multiline maxLength={2000} />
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
      {remind && picking !== 'new' ? (
        <Row>
          <Muted style={{ flex: 1, color: c.accent }}>⏰ {tcircle.remindAt(when(remind))}</Muted>
          <Button compact variant="ghost" icon="close" accessibilityLabel={tcircle.clearReminder} onPress={() => setRemind(null)} />
        </Row>
      ) : null}
      {picking === 'new' && (
        <RemindPicker
          onCancel={() => setPicking(null)}
          onSave={(iso) => {
            setRemind(iso);
            setPicking(null);
          }}
        />
      )}
      {!remind && picking !== 'new' && <Button variant="soft" icon="alarm-outline" label={tcircle.remindMe} onPress={() => setPicking('new')} style={{ alignSelf: 'flex-start' }} />}
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}
