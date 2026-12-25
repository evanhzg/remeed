import { useSyncExternalStore } from 'react';
import { Modal, Platform, View } from 'react-native';
import { Title, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { turnUpright } from '@/lib/i18n';
import { isStandalone } from '@/lib/remindersExport';

// The manifest and app.json keep phones upright where the platform allows it. The installed
// iPhone app ignores them: on its side, it asks to be turned back. Browser tabs are left alone.

/** A phone on its side: landscape, short, touched with a finger. No tablet or desktop is all three. */
const SIDEWAYS = '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
const subscribe = (changed: () => void) => {
  if (!web) return () => undefined;
  const query = window.matchMedia(SIDEWAYS);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};
const sideways = () => web && isStandalone() && window.matchMedia(SIDEWAYS).matches;

export function TurnUpright() {
  const p = usePalette();
  if (!useSyncExternalStore(subscribe, sideways, () => false)) return null;
  // A modal of its own: over any sheet already open, and nothing under it is unmounted.
  return (
    <Modal visible transparent animationType="none">
      <View testID="turn-upright" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: p.bg }}>
        <Title>{turnUpright}</Title>
      </View>
    </Modal>
  );
}
