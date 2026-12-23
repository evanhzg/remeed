import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Thread } from '@/components/Thread';
import { Body, goBack, PageHeader, Screen } from '@/components/ui';
import { parseThread } from '@/lib/circle';
import { useMe } from '@/lib/circleApi';
import { markRead } from '@/lib/circleDeviceStore';
import { tcircle } from '@/lib/i18n';
import { sectionOf } from '@/lib/nav';

/** The discussion of one element: /thread/<kind:id>?owner=<owner id>&title=<element title>. */
export default function ThreadScreen() {
  const { key, owner, title } = useLocalSearchParams<{ key: string; owner?: string; title?: string }>();
  const thread = decodeURIComponent(key ?? '');
  const ok = !!parseThread(thread) && /^[0-9a-f-]{36}$/i.test(owner ?? '');
  const back = () => goBack(sectionOf(`/thread/${thread}`));
  // Read, for the circle's "unread": on opening, and on leaving (what arrived meanwhile).
  const me = useMe()?.id;
  useEffect(() => {
    if (!ok || !me) return;
    markRead(me, owner!, thread);
    return () => markRead(me, owner!, thread);
  }, [ok, me, owner, thread]);
  if (ok) return <Thread owner={owner!} thread={thread} title={title || tcircle.discussion} onBack={back} />;
  return (
    <Screen>
      <PageHeader back title={title || tcircle.discussion} onClose={back} />
      <Body>{tcircle.loadFailed}</Body>
    </Screen>
  );
}
