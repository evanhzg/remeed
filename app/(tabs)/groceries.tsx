import { ListsPanel } from '@/components/ListsPanel';
import { Screen, TopBar } from '@/components/ui';
import { tsu } from '@/lib/i18n';

/** The lists as a tab of their own, for people who pin them to the bar. */
export default function Groceries() {
  return (
    <Screen>
      <TopBar title={tsu.sections.groceries} />
      <ListsPanel />
    </Screen>
  );
}
