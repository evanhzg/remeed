import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSharedListsReady } from '@/components/SharedLists';
import { useMe } from '@/lib/circleApi';
import { useLists, useListsReady } from '@/lib/listsStore';
import { ownersFor, quickGroceries, useSharedLists } from '@/lib/sharedLists';

/**
 * `/lists?add=1` (quick add) opens the groceries list, ready to type; `/lists` shows them all.
 * With no groceries list of my own in use and one shared with me, that one.
 */
export default function Lists() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const ready = useListsReady();
  const sharedReady = useSharedListsReady();
  const me = useMe();
  const [href, setHref] = useState<string>();
  useEffect(() => {
    if (!ready || !sharedReady || me === undefined || add !== '1') return;
    const { lists, entries } = useLists.getState();
    const theirs = quickGroceries(lists, entries, ownersFor(useSharedLists.getState(), me?.id));
    setHref(theirs ? `/lists/${theirs.id}?owner=${theirs.owner}&add=1` : `/lists/${useLists.getState().groceriesId()}?add=1`);
  }, [ready, sharedReady, me, add]);
  if (add !== '1') return <Redirect href="/plan?tab=lists" />;
  return href ? <Redirect href={href as '/plan'} /> : null;
}
