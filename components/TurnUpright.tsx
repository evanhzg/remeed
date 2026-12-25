import { Modal, View } from 'react-native';
import { Title, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { turnUpright } from '@/lib/i18n';
import { useSideways } from '@/lib/useSideways';

// The manifest and app.json keep phones upright where the platform allows it. The installed
// iPhone app ignores them: on its side, it asks to be turned back. Browser tabs are left alone.

export function TurnUpright() {
  const p = usePalette();
  if (!useSideways()) return null;
  // A modal of its own: over any sheet already open, and nothing under it is unmounted.
  return (
    <Modal visible transparent animationType="none" aria-label={turnUpright}>
      <View testID="turn-upright" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: p.bg }}>
        <Title>{turnUpright}</Title>
      </View>
    </Modal>
  );
}
