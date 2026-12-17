import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { UndoToast } from '@/components/UndoToast';
import { useListsReady, useLists } from '@/lib/listsStore';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';

/** Mounted once at the root: the shared undo toast, and the Pharmacie list once there is something to buy there. */
export function ConsumeHost() {
  const toast = useToast((s) => s.toast);
  const hide = useToast((s) => s.hide);
  const ready = useListsReady();
  const kinds = useStore((s) => s.items.map((i) => i.type ?? i.icon).join(','));
  useEffect(() => {
    if (ready) useLists.getState().ensurePharmacy();
  }, [ready, kinds]);
  if (!toast) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <UndoToast key={toast.key} text={toast.text} action={toast.action} onUndo={toast.onUndo} extra={toast.extra} ms={5000} onDone={hide} />
    </View>
  );
}
