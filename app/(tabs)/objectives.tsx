import { useLocalSearchParams } from 'expo-router';
import { GoalsPanel } from '@/components/GoalsPanel';
import { Screen, TopBar } from '@/components/ui';
import { tg } from '@/lib/i18n';

/** Goals as a tab of their own, for people who pin them to the bar. */
export default function Objectives() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  return (
    <Screen>
      <TopBar title={tg.goals} />
      <GoalsPanel key={add ?? ''} adding={add === '1'} />
    </Screen>
  );
}
