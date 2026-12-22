import { Image, Modal, Pressable, View } from 'react-native';
import { Button } from '@/components/ui';
import { space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { type Photo, photoUri } from '@/lib/photo';

/** A photo on the whole screen; a tap anywhere or × closes it. */
export function PhotoViewer({ photo, onClose }: { photo: Photo | null; onClose: () => void }) {
  return (
    <Modal visible={!!photo} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.md }}>
        {photo ? <Image testID="photo-full" source={{ uri: photoUri(photo) }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
      </Pressable>
      <View style={{ position: 'absolute', top: space.lg, right: space.lg }}>
        <Button compact variant="soft" icon="close" accessibilityLabel={t.close} onPress={onClose} />
      </View>
    </Modal>
  );
}
