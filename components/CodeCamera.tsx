import { type BarcodeType, CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button, Muted, usePalette } from '@/components/ui';
import { radius } from '@/constants/theme';
import { prepareReader } from '@/lib/barcodeReader';
import { tscan } from '@/lib/scanText';

/** The camera, once allowed, reading codes of these kinds; or what to do without it. `square`: aimed at a QR code. */
export function CodeCamera({ types, onData, aim, noCamera = tscan.noCamera, square }: { types: readonly BarcodeType[]; onData: (data: string) => void; aim: string; noCamera?: string; square?: boolean }) {
  const c = usePalette();
  const [perm, ask] = useCameraPermissions();
  const [ready, setReady] = useState<boolean | null>(null);
  const [camera, setCamera] = useState<boolean | null>(null);
  useEffect(() => {
    const read = () => void prepareReader().then(setReady);
    read();
    if (Platform.OS === 'web') setCamera(!!navigator.mediaDevices?.getUserMedia);
    else setCamera(true);
    if (Platform.OS !== 'web') return;
    window.addEventListener('online', read);
    return () => window.removeEventListener('online', read);
  }, []);
  const granted = !!perm?.granted;
  return (
    <>
      {camera === false ? (
        <Muted>{noCamera}</Muted>
      ) : ready === false ? (
        <Muted role="status">{tscan.readerOffline}</Muted>
      ) : granted && ready ? (
        <View testID="scan-camera" style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: [...types] }} onBarcodeScanned={(r) => onData(r.data)} />
          {square ? (
            <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: 40, width: 180, height: 180, borderRadius: radius.lg, borderWidth: 2, borderColor: c.accent, opacity: 0.8 }} />
          ) : (
            <View pointerEvents="none" style={{ position: 'absolute', left: '12%', right: '12%', top: '42%', height: 2, backgroundColor: c.accent, opacity: 0.8 }} />
          )}
        </View>
      ) : perm && !perm.granted && !perm.canAskAgain ? (
        <Muted>{tscan.denied}</Muted>
      ) : (
        <Button icon="camera-outline" label={tscan.allow} onPress={() => void ask()} style={{ alignSelf: 'flex-start' }} />
      )}
      {granted && ready && <Muted style={{ fontSize: 13 }}>{aim}</Muted>}
    </>
  );
}
