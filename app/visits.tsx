import { type Href } from 'expo-router';
import { VisitRow } from '@/components/VisitRow';
import { Empty, goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { newestVisits } from '@/lib/visits';
import { useVisits } from '@/lib/visitsStore';
import { tvi } from '@/lib/visitText';

/** Every visit with questions or notes, also those whose appointment was deleted. */
export default function Visits() {
  const list = newestVisits((useVisits((s) => s.visits) ?? []).filter((v) => v.ask.length || v.after));
  return (
    <Screen>
      <PageHeader back title={tvi.all} onClose={() => goBack('/report' as Href)} />
      {list.length ? <Muted>{tvi.allHint}</Muted> : <Empty icon="medkit-outline" title={tvi.none} hint={tvi.noneHint} />}
      {list.map((v) => (
        <VisitRow key={v.id} visit={v} title />
      ))}
    </Screen>
  );
}
