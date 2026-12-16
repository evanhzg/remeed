import { router, useLocalSearchParams } from 'expo-router';
import { Thread } from '@/components/Thread';
import { Body, Button, Row, Screen, Title } from '@/components/ui';
import { parseThread } from '@/lib/circle';
import { tcircle, ts } from '@/lib/i18n';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The discussion of one element: /thread/<kind:id>?owner=<owner id>&title=<element title>. */
export default function ThreadScreen() {
  const { key, owner, title } = useLocalSearchParams<{ key: string; owner?: string; title?: string }>();
  const thread = decodeURIComponent(key ?? '');
  const ok = !!parseThread(thread) && /^[0-9a-f-]{36}$/i.test(owner ?? '');
  return (
    <Screen>
      <Row>
        <Button variant="soft" icon="chevron-back" accessibilityLabel={ts.back} onPress={back} />
        <Title numberOfLines={2} style={{ flex: 1, fontSize: 26, lineHeight: 30 }}>
          {title || tcircle.discussion}
        </Title>
      </Row>
      {ok ? <Thread owner={owner!} thread={thread} /> : <Body>{tcircle.loadFailed}</Body>}
    </Screen>
  );
}
