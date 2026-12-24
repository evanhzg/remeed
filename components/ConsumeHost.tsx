import { useEffect } from 'react';
import { useListsReady, useLists } from '@/lib/listsStore';
import { useStore } from '@/lib/store';
import { ToastHost } from '@/components/ToastHost';

/** Mounted once at the root: the shared undo toast, and the Pharmacie list once there is something to buy there. */
export function ConsumeHost() {
  const ready = useListsReady();
  const kinds = useStore((s) => s.items.map((i) => i.type ?? i.icon).join(','));
  useEffect(() => {
    if (ready) useLists.getState().ensurePharmacy();
  }, [ready, kinds]);
  return <ToastHost />;
}
