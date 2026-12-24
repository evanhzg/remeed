import { Platform, StyleSheet, View } from 'react-native';
import { UndoToast } from '@/components/UndoToast';
import { useToast } from '@/lib/toast';

/**
 * The shared undo toast: at the root, and in each sheet, which would hide the root's (`inSheet`).
 * The live region stays mounted and only its content changes: one that arrives with its text is not read.
 * On the web only: a phone is told by `announce` (UndoToast), and Android would read it twice.
 */
export function ToastHost({ inSheet }: { inSheet?: boolean }) {
  const toast = useToast((s) => s.toast);
  const hide = useToast((s) => s.hide);
  const covered = useToast((s) => !inSheet && s.sheets > 0);
  const shown = covered ? null : toast;
  return (
    // In a sheet it takes its own room under the content; at the root it floats over the screen.
    <View testID="toast-live" role="status" aria-live={Platform.OS === 'web' ? 'polite' : undefined} pointerEvents="box-none" style={inSheet ? (shown ? null : st.none) : StyleSheet.absoluteFill}>
      {shown ? <UndoToast key={shown.key} inline={inSheet} text={shown.text} action={shown.action} onUndo={shown.onUndo} extra={shown.extra} icon={shown.icon} ms={shown.ms ?? 5000} onDone={hide} /> : null}
    </View>
  );
}

const st = StyleSheet.create({ none: { position: 'absolute', width: 0, height: 0 } });
