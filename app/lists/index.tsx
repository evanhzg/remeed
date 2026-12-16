import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useLists, useListsReady } from '@/lib/listsStore';

/** `/lists?add=1` (quick add) opens the groceries list, ready to type; `/lists` shows them all. */
export default function Lists() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const ready = useListsReady();
  const [id, setId] = useState<string>();
  useEffect(() => {
    if (ready && add === '1') setId(useLists.getState().groceriesId());
  }, [ready, add]);
  if (add !== '1') return <Redirect href="/plan?tab=lists" />;
  return id ? <Redirect href={`/lists/${id}?add=1`} /> : null;
}
