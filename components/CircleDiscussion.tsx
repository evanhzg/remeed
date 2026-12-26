import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, usePalette } from '@/components/ui';
import { radius } from '@/constants/theme';
import { threadKey, type ThreadKind, threadPath } from '@/lib/circle';
import { isFollowing, useMe } from '@/lib/circleApi';
import { tcircle, th } from '@/lib/i18n';

/** The discussion, as a round icon at the top of an element's screen, with a dot while its notifications are on. Hidden signed out (chat needs the account). */
export function DiscussionButton({ kind, id, title, owner }: { kind: ThreadKind; id: string; title: string; /** Whose space it is in: mine when left out. */ owner?: string }) {
  const c = usePalette();
  const me = useMe();
  const [following, setFollowing] = useState(false);
  const meId = me?.id;
  const thread = threadKey(kind, id);
  useFocusEffect(
    useCallback(() => {
      if (meId) isFollowing(meId, owner ?? meId, thread).then(setFollowing, () => undefined);
    }, [meId, owner, thread]),
  );
  if (!me) return null;
  return (
    <View>
      <Button
        variant="ghost"
        icon="chatbubbles-outline"
        accessibilityLabel={following ? `${tcircle.discussion}, ${th.notifyOn}` : tcircle.discussion}
        onPress={() => router.push(threadPath(owner ?? me.id, thread, title) as Href)}
      />
      {following && <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: radius.pill, backgroundColor: c.accent, borderWidth: 1.5, borderColor: c.bg }} />}
    </View>
  );
}
