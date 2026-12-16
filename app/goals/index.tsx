import { type Href, Redirect, useLocalSearchParams } from 'expo-router';

/** `/goals?add=1` (quick add) opens Plan → Objectifs with a new goal ready to type; `/goals` shows them all. */
export default function Goals() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  return <Redirect href={(add === '1' ? '/plan?tab=goals&add=1' : '/plan?tab=goals') as Href} />;
}
