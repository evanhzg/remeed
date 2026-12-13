import { Empty, Screen, Title } from '@/components/ui';
import { t } from '@/lib/i18n';

export default function Plan() {
  return (
    <Screen>
      <Title>{t.plan}</Title>
      <Empty icon="calendar-clear-outline" title={t.soonTitle} hint={t.planSoon} />
    </Screen>
  );
}
