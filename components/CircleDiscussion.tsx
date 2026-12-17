import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, Icon, Row, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { threadKey, type ThreadKind, threadPath } from '@/lib/circle';
import { isFollowing, useMe } from '@/lib/circleApi';
import { tcircle, th } from '@/lib/i18n';

/** "Discussion" on one of my own elements, with a bell when I follow it; hidden when signed out (chat needs the account). */
export function DiscussionRow({ kind, id, title }: { kind: ThreadKind; id: string; title: string }) {
  const c = usePalette();
  const me = useMe();
  const [following, setFollowing] = useState(false);
  const meId = me?.id;
  const thread = threadKey(kind, id);
  // Read again when coming back from the thread.
  useFocusEffect(
    useCallback(() => {
      if (meId) isFollowing(meId, meId, thread).then(setFollowing, () => undefined);
    }, [meId, thread]),
  );
  if (!me) return null;
  return (
    <Row style={{ gap: space.sm }}>
      <Button
        variant="soft"
        icon="chatbubbles-outline"
        label={tcircle.discussion}
        onPress={() => router.push(threadPath(me.id, thread, title) as Href)}
        style={{ flex: 1 }}
      />
      {following && (
        <View
          accessible
          role="img"
          aria-label={th.notifyOn}
          style={{ width: size.icon, height: size.icon, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="notifications" size={18} color={c.accentText} />
        </View>
      )}
    </Row>
  );
}

/** The discussion as a round icon beside a title, with a dot while its notifications are on. */
export function DiscussionButton({ kind, id, title }: { kind: ThreadKind; id: string; title: string }) {
  const c = usePalette();
  const me = useMe();
  const [following, setFollowing] = useState(false);
  const meId = me?.id;
  const thread = threadKey(kind, id);
  useFocusEffect(
    useCallback(() => {
      if (meId) isFollowing(meId, meId, thread).then(setFollowing, () => undefined);
    }, [meId, thread]),
  );
  if (!me) return null;
  return (
    <View>
      <Button
        variant="ghost"
        icon="chatbubbles-outline"
        accessibilityLabel={following ? `${tcircle.discussion}, ${th.notifyOn}` : tcircle.discussion}
        onPress={() => router.push(threadPath(me.id, thread, title) as Href)}
      />
      {following && <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: radius.pill, backgroundColor: c.accent, borderWidth: 1.5, borderColor: c.bg }} />}
    </View>
  );
}
