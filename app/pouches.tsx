import type { Href } from 'expo-router';
import { dropped } from '@/components/Drop';
import { PouchesTab } from '@/components/Pouches';
import { goBack, PageHeader, Screen } from '@/components/ui';
import { tpo } from '@/lib/pouchesText';

/** Every pouch, opened from Today. The same list as in Stock. */
function PouchesPage() {
  return (
    <Screen>
      <PageHeader title={tpo.tab} onClose={() => goBack('/' as Href)} />
      <PouchesTab />
    </Screen>
  );
}
export default dropped(PouchesPage);
