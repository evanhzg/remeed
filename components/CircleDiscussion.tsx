import { type Href, router } from 'expo-router';
import { Button } from '@/components/ui';
import { threadKey, type ThreadKind, threadPath } from '@/lib/circle';
import { useMe } from '@/lib/circleApi';
import { tcircle } from '@/lib/i18n';

/** "Discussion" on one of my own elements; hidden when signed out (chat needs the account). */
export function DiscussionRow({ kind, id, title }: { kind: ThreadKind; id: string; title: string }) {
  const me = useMe();
  if (!me) return null;
  return (
    <Button
      variant="soft"
      icon="chatbubbles-outline"
      label={tcircle.discussion}
      onPress={() => router.push(threadPath(me.id, threadKey(kind, id), title) as Href)}
    />
  );
}
