import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { useMe, watchOwner } from '@/lib/circleApi';
import { nameList, tlx } from '@/lib/listsText';
import { dropUnsent, listChange, loadShared, ownersFor, useSharedLists } from '@/lib/sharedLists';
import type { Waiting } from '@/lib/sharedQueue';

/* One Realtime channel per owner, however many screens show their lists (Plan → Lists and a list behind it). */
const watched = new Map<string, { users: number; stop: () => void }>();
let timer: ReturnType<typeof setTimeout> | undefined;

function watch(me: string, owner: string): () => void {
  const w = watched.get(owner);
  if (w) w.users++;
  else
    watched.set(owner, {
      users: 1,
      stop: watchOwner(
        owner,
        (c) => {
          // Their readings, meals or medicines change often: only lists matter here.
          if (!listChange(c)) return;
          clearTimeout(timer);
          timer = setTimeout(() => void loadShared(me), 800);
        },
        `shared-lists:${owner}`,
      ),
    });
  return () => {
    const x = watched.get(owner);
    if (!x) return;
    if (--x.users > 0) return;
    x.stop();
    watched.delete(owner);
  };
}

/**
 * Keeps the lists shared with me fresh while a screen shows them: on opening and on coming back to
 * it, back online, and as each owner changes them (Realtime). Offline, the copy stays as it was.
 */
export function useSharedListsLive(me: string | undefined) {
  const owners = useSharedLists((s) => ownersFor(s, me).map((o) => o.id).join(','));
  useFocusEffect(useCallback(() => void (me && loadShared(me)), [me]));
  useEffect(() => {
    if (!me || typeof document === 'undefined') return;
    // Realtime says nothing about a list that stops being shared: read again on coming back.
    const back = () => document.visibilityState === 'visible' && void loadShared(me);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [me]);
  useEffect(() => {
    if (!me || !owners) return;
    const stops = owners.split(',').map((o) => watch(me, o));
    return () => stops.forEach((stop) => stop());
  }, [me, owners]);
}

/** False until the copy kept on this phone is loaded. */
export function useSharedListsReady() {
  const [ready, setReady] = useState(() => useSharedLists.persist?.hasHydrated() ?? false);
  useEffect(() => {
    if (useSharedLists.persist.hasHydrated()) setReady(true);
    return useSharedLists.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}

/** Changes that could not go, with the reason and "Delete": nothing is dropped without my say. */
export function NotSent({ items }: { items: Waiting[] }) {
  const c = usePalette();
  const me = useMe()?.id;
  const refused = items.filter((w) => w.state === 'refused');
  if (!me || !refused.length) return null;
  const access = refused.every((w) => w.why === 'access');
  return (
    <View testID="not-sent" style={{ gap: space.xs, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: c.warn }}>
      <Body style={{ color: c.warn }}>{access ? tlx.notSentAccess : tlx.notSentOther}</Body>
      <Muted style={{ fontSize: 13 }}>{nameList(refused.map((w) => w.entry.text || '…'))}</Muted>
      <Row>
        <Button variant="ghost" icon="trash-outline" label={tlx.deleteUnsent} accessibilityLabel={tlx.deleteUnsentLabel(refused.length)} onPress={() => dropUnsent(me, refused.map((w) => w.key))} />
      </Row>
    </View>
  );
}
