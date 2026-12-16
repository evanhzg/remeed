import { useEffect } from 'react';
import { useMe, watchOwner } from './circleApi';
import { syncNow, syncSoon } from './sync';

/**
 * While a screen is open, pull as soon as my records change online (a member of
 * my circle adds or ticks something), without waiting for the sync timer.
 */
export function useLiveSync() {
  const me = useMe();
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    void syncNow();
    // A channel per screen: a shared name would be handed back already subscribed.
    return watchOwner(id, () => syncSoon(800), `live:${id}:${Math.random().toString(36).slice(2)}`);
  }, [id]);
}
