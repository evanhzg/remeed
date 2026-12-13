import { Empty, Screen, Title } from '@/components/ui';
import { t } from '@/lib/i18n';

export default function Talk() {
  return (
    <Screen>
      <Title>{t.talk}</Title>
      <Empty icon="chatbubbles-outline" title={t.soonTitle} hint={t.talkSoon} />
    </Screen>
  );
}
