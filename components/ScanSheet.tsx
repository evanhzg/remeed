import { CameraView, useCameraPermissions } from 'expo-camera';
import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Card, Field, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { fetchProduct, itemByCode, normalizeCode, withCode } from '@/lib/barcodes';
import { useCodes } from '@/lib/codesStore';
import { isFr, tName, tpk } from '@/lib/i18n';
import { useLists } from '@/lib/listsStore';
import { tscan } from '@/lib/scanText';
import { useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';

const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'datamatrix', 'code128'] as const;

/**
 * Without a built-in detector (iPhone), the reader is a WebAssembly file served
 * by remeed itself, never fetched from elsewhere. Set once, before the first scan.
 */
let decoder: Promise<void> | undefined;
function prepareDecoder(): Promise<void> {
  if (Platform.OS !== 'web' || 'BarcodeDetector' in globalThis) return Promise.resolve();
  decoder ??= import('barcode-detector')
    .then((m) => {
      m.prepareZXingModule({ overrides: { locateFile: (file: string, prefix: string) => (file.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + file) } });
    })
    .catch(() => undefined);
  return decoder;
}

/** Where the scan was started: the stock, or one list. */
export type ScanFor = { kind: 'stock' } | { kind: 'list'; listId: string };

/** Scan (or type) a code, then: restock, open, link or add the item (stock), or put it on the list. */
export function ScanSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: ScanFor }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!open) setCode(null);
  }, [open]);
  return (
    <Sheet open={open} title={tscan.scanCode} onClose={onClose} testID="scan-sheet">
      {open && (code ? <Result code={code} target={target} onAgain={() => setCode(null)} onClose={onClose} /> : <Scanner onCode={setCode} />)}
    </Sheet>
  );
}

function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const c = usePalette();
  const [perm, ask] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [camera, setCamera] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  const done = useRef(false);
  useEffect(() => {
    void prepareDecoder().then(() => setReady(true));
    if (Platform.OS === 'web') setCamera(!!navigator.mediaDevices?.getUserMedia);
    else setCamera(true);
  }, []);
  const found = (data: string) => {
    if (done.current) return;
    const code = normalizeCode(data);
    if (!code) return;
    done.current = true;
    onCode(code);
  };
  const granted = !!perm?.granted;
  return (
    <View style={{ gap: space.md }}>
      {camera === false ? (
        <Muted>{tscan.noCamera}</Muted>
      ) : granted && ready ? (
        <View testID="scan-camera" style={{ height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: [...TYPES] }} onBarcodeScanned={(r) => found(r.data)} />
          <View pointerEvents="none" style={{ position: 'absolute', left: '12%', right: '12%', top: '42%', height: 2, backgroundColor: c.accent, opacity: 0.8 }} />
        </View>
      ) : perm && !perm.granted && !perm.canAskAgain ? (
        <Muted>{tscan.denied}</Muted>
      ) : (
        <Button icon="camera-outline" label={tscan.allow} onPress={() => void ask()} style={{ alignSelf: 'flex-start' }} />
      )}
      {granted && ready && <Muted style={{ fontSize: 13 }}>{tscan.aim}</Muted>}
      <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
        <Field label={tscan.typeCode} value={typed} onChangeText={(v) => setTyped(v.replace(/[^\d]/g, '').slice(0, 14))} inputMode="numeric" keyboardType="number-pad" onSubmitEditing={() => typed.length >= 8 && found(typed)} />
        <Button icon="arrow-forward" accessibilityLabel={tscan.useCode} disabled={typed.length < 8} onPress={() => found(typed)} />
      </Row>
    </View>
  );
}

function Result({ code, target, onAgain, onClose }: { code: string; target: ScanFor; onAgain: () => void; onClose: () => void }) {
  const items = useStore((s) => s.items);
  const item = itemByCode(items, code);
  const known = useCodes((s) => s.names[code]);
  const [name, setName] = useState(item ? tName(item.name) : (known ?? ''));
  const [looking, setLooking] = useState(!item && !known);
  const [fromOff, setFromOff] = useState(false);
  useEffect(() => {
    if (item || known) return;
    let live = true;
    void fetchProduct(code, isFr).then((p) => {
      if (!live) return;
      setLooking(false);
      if (p) {
        setName((n) => n || p.name);
        setFromOff(true);
      }
    });
    return () => {
      live = false;
    };
  }, [code, item, known]);

  const toast = (text: string, onUndo: () => void) => useToast.getState().show({ text, action: tpk.undo, onUndo });
  const addTo = (listId: string) => {
    const text = name.trim();
    if (!text) return;
    if (!item) useCodes.getState().remember(code, text);
    const id = useLists.getState().add(listId, text, item ? { itemId: item.id } : undefined);
    toast(tscan.added(text), () => id && useLists.getState().removeEntry(id));
  };

  return (
    <View testID="scan-result" style={{ gap: space.md }}>
      <Muted style={{ fontSize: 12 }}>{code}</Muted>
      {item ? (
        <Card style={{ gap: space.xs }}>
          <Body style={{ fontSize: 17 }}>{tName(item.name)}</Body>
          <Muted style={{ fontSize: 13 }}>{tscan.inStock(item.qty, item.unit)}</Muted>
        </Card>
      ) : looking ? (
        <Muted>{tscan.looking}</Muted>
      ) : (
        <View style={{ gap: space.xs }}>
          <Muted style={{ fontSize: 13 }}>{fromOff ? tscan.fromOff : tscan.unknown}</Muted>
          <Row>
            <Field label={tscan.name} value={name} onChangeText={setName} autoFocus={!name} />
          </Row>
        </View>
      )}

      {target.kind === 'list' ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button
            icon="add"
            label={tscan.toThisList}
            disabled={!name.trim()}
            onPress={() => {
              addTo(target.listId);
              onAgain();
            }}
          />
          <Button variant="soft" label={tscan.close} onPress={onClose} />
        </Row>
      ) : item ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button
            icon="add"
            label={tscan.restock(item.box ? `${item.box.size} ${item.unit}` : `1 ${item.unit}`)}
            onPress={() => {
              const n = item.box?.size ?? 1;
              const moves = useStore.getState().restock([{ itemId: item.id, delta: n, ...(item.box ? { boxes: 1 } : {}) }]);
              toast(tscan.restocked(tName(item.name)), () => useStore.getState().undoMoves(moves));
              onAgain();
            }}
          />
          <Button variant="soft" icon="open-outline" label={tscan.open} onPress={() => (onClose(), router.push(`/item/${item.id}` as Href))} />
          <Button variant="soft" icon="cart-outline" label={tscan.toList} onPress={() => addTo(useLists.getState().listIdOf('groceries'))} />
        </Row>
      ) : (
        !looking && (
          <View style={{ gap: space.md }}>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button icon="cube-outline" label={tscan.newItem} disabled={!name.trim()} onPress={() => (onClose(), router.push(`/add?name=${encodeURIComponent(name.trim())}&code=${code}` as Href))} />
              <Button variant="soft" icon="cart-outline" label={tscan.toList} disabled={!name.trim()} onPress={() => addTo(useLists.getState().listIdOf('groceries'))} />
            </Row>
            {items.length > 0 && (
              <View style={{ gap: space.xs }}>
                <Body style={{ fontSize: 15 }}>{tscan.link}</Body>
                <Muted style={{ fontSize: 13 }}>{tscan.linkHint}</Muted>
                <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                  {[...items]
                    .sort((a, b) => tName(a.name).localeCompare(tName(b.name)))
                    .slice(0, 24)
                    .map((i) => (
                      <Chip
                        key={i.id}
                        label={tName(i.name)}
                        onPress={() => {
                          const before = i.codes;
                          useStore.getState().update(i.id, { codes: withCode(i.codes, code) });
                          toast(tscan.linked(tName(i.name)), () => useStore.getState().update(i.id, { codes: before }));
                        }}
                      />
                    ))}
                </Row>
              </View>
            )}
          </View>
        )
      )}
      {!(target.kind === 'list') && <Button variant="ghost" icon="barcode-outline" label={tscan.again} onPress={onAgain} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}
