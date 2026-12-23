import type { Href } from 'expo-router';
import { dropped } from '@/components/Drop';
import { EveningWrap, useEveningDue } from '@/components/DayWrap';
import { goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { tto } from '@/lib/todayText';

const close = () => goBack('/' as Href);

/** The end of the day: what was noted, then closing it. */
function Evening() {
  const due = useEveningDue();
  return (
    <Screen>
      <PageHeader title={tto.evening} onClose={close} />
      <EveningWrap onClosed={close} />
      {due ? null : <Muted>{tto.eveningNone}</Muted>}
    </Screen>
  );
}
export default dropped(Evening);
