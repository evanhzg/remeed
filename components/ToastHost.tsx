import { StyleSheet, View } from 'react-native';
import { UndoToast } from '@/components/UndoToast';
import { useToast } from '@/lib/toast';

/** The shared undo toast: at the root, and in each sheet, which would hide the root's (`inSheet`). */
export function ToastHost({ inSheet }: { inSheet?: boolean }) {
  const toast = useToast((s) => s.toast);
  const hide = useToast((s) => s.hide);
  const covered = useToast((s) => !inSheet && s.sheets > 0);
  if (!toast || covered) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <UndoToast key={toast.key} text={toast.text} action={toast.action} onUndo={toast.onUndo} extra={toast.extra} icon={toast.icon} ms={toast.ms ?? 5000} onDone={hide} />
    </View>
  );
}
