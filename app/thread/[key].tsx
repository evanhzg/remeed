import { useLocalSearchParams } from 'expo-router';
import { Thread } from '@/components/Thread';
import { Body, goBack, PageHeader, Screen } from '@/components/ui';
import { parseThread } from '@/lib/circle';
import { tcircle } from '@/lib/i18n';
import { sectionOf } from '@/lib/nav';

/** The discussion of one element: /thread/<kind:id>?owner=<owner id>&title=<element title>. */
export default function ThreadScreen() {
  const { key, owner, title } = useLocalSearchParams<{ key: string; owner?: string; title?: string }>();
  const thread = decodeURIComponent(key ?? '');
  const ok = !!parseThread(thread) && /^[0-9a-f-]{36}$/i.test(owner ?? '');
  const back = () => goBack(sectionOf(`/thread/${thread}`));
  if (ok) return <Thread owner={owner!} thread={thread} title={title || tcircle.discussion} onBack={back} />;
  return (
    <Screen>
      <PageHeader back title={title || tcircle.discussion} onClose={back} />
      <Body>{tcircle.loadFailed}</Body>
    </Screen>
  );
}
