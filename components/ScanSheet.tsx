import { CameraView, useCameraPermissions } from 'expo-camera';
import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Card, Field, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { expiryAfter, expiryOf, fetchProduct, isFrenchMedicine, itemByCode, normalizeCode, type Product, withCode } from '@/lib/barcodes';
import { longDay } from '@/lib/careFormat';
import { useCodes } from '@/lib/codesStore';
import { isFr, tName, tpk } from '@/lib/i18n';
import { defaultIcon } from '@/lib/icons';
import { type InsulinFormat, sameUnit } from '@/lib/itemTypes';
import { useLists } from '@/lib/listsStore';
import { tscan } from '@/lib/scanText';
import type { Item } from '@/lib/predict';
import { TEMPLATES, useStore } from '@/lib/store';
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

type Scan = { code: string; expiresAt?: number };

/** Scan (or type) a code, then: restock, open, link or add the item (stock), or put it on the list. */
export function ScanSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: ScanFor }) {
  const [scan, setScan] = useState<Scan | null>(null);
  useEffect(() => {
    if (!open) setScan(null);
  }, [open]);
  return (
    <Sheet open={open} title={tscan.scanCode} onClose={onClose} testID="scan-sheet">
      {open && (scan ? <Result {...scan} target={target} onAgain={() => setScan(null)} onClose={onClose} /> : <Scanner onCode={setScan} />)}
    </Sheet>
  );
}

function Scanner({ onCode }: { onCode: (scan: Scan) => void }) {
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
    onCode({ code, expiresAt: expiryOf(data) });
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

/** What goes in the stock for a box just scanned: its kind, unit and pack size when they are known. */
function itemFor(product: Product | null, name: string, code: string, expiresAt?: number): { key: string; extra: Partial<Item> } {
  const extra: Partial<Item> = { codes: [code], ...(expiresAt ? { expiresAt } : {}) };
  const pack = product?.pack;
  if (pack) Object.assign(extra, { unit: tscan.units[pack.unit], ...(pack.n > 1 ? { box: { size: pack.n } } : {}) });
  if (product?.insulin && pack) {
    const { kind, units } = product.insulin;
    // usagePerDay comes from the logged doses.
    return { key: 'pen', extra: { ...extra, type: 'insulin', usagePerDay: undefined, details: { brand: name, kind, format: pack.unit as InsulinFormat, unitsPerContainer: units } } };
  }
  // No dose yet: nothing to predict from until the person gives one on the item's page.
  if (product && product.from !== 'open') return { key: 'pill', extra: { ...extra, type: 'medication', usagePerDay: undefined, minQty: pack && pack.n >= 14 ? 7 : 1, details: {}, ...(pack ? {} : { unit: tscan.boxes }) } };
  const drawn = defaultIcon(name);
  return { key: 'custom', extra: { ...extra, type: 'other', ...(drawn ? { icon: drawn } : {}), ...(product?.brand ? { brand: product.brand } : {}), ...(product?.quantity ? { variant: product.quantity } : {}) } };
}

function Result({ code, expiresAt, target, onAgain, onClose }: Scan & { target: ScanFor; onAgain: () => void; onClose: () => void }) {
  const items = useStore((s) => s.items);
  const item = itemByCode(items, code);
  const known = useCodes((s) => s.names[code]);
  const [name, setName] = useState(item ? tName(item.name) : (known ?? ''));
  // A name given by hand wins, but a medicine's pack size is still worth reading.
  const look = !item && (!known || isFrenchMedicine(code));
  const [looking, setLooking] = useState(look);
  const [product, setProduct] = useState<Product | null>(null);
  const [qty, setQty] = useState('1');
  useEffect(() => {
    if (!look) return;
    let live = true;
    void fetchProduct(code, isFr).then((p) => {
      if (!live) return;
      setLooking(false);
      if (p) {
        setName((n) => n || p.name);
        setProduct(p);
        if (p.pack) setQty(String(p.pack.n));
      }
    });
    return () => {
      live = false;
    };
    // Once per code: linking or adding it must not look it up again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const toast = (text: string, onUndo: () => void) => useToast.getState().show({ text, action: tpk.undo, onUndo });
  const addTo = (listId: string) => {
    const text = name.trim();
    if (!text) return;
    if (!item) useCodes.getState().remember(code, text);
    const id = useLists.getState().add(listId, text, item ? { itemId: item.id } : undefined);
    toast(tscan.added(text), () => id && useLists.getState().removeEntry(id));
  };

  const count = parseInt(qty, 10) || 0;
  const unit = product?.pack ? tscan.units[product.pack.unit] : product && product.from !== 'open' ? tscan.boxes : undefined;
  const addNow = () => {
    const text = name.trim();
    if (!text || !count) return;
    const { key, extra } = itemFor(product, text, code, expiresAt);
    const id = useStore.getState().add(TEMPLATES.find((x) => x.key === key)!, text, count, extra);
    toast(tscan.restocked(text), () => useStore.getState().remove(id));
    onAgain();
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
          <Muted style={{ fontSize: 13 }}>{product ? tscan.from[product.from] : tscan.unknown}</Muted>
          <Row>
            <Field label={tscan.name} value={name} onChangeText={setName} autoFocus={!name} />
          </Row>
          {target.kind === 'stock' && <Field label={unit ? `${tscan.qty} (${unit})` : tscan.qty} value={qty} onChangeText={(v) => setQty(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" inputMode="numeric" style={{ maxWidth: 220 }} />}
        </View>
      )}
      {expiresAt && target.kind === 'stock' ? <Muted style={{ fontSize: 13 }}>{tscan.expires(longDay(expiresAt))}</Muted> : null}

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
              const before = item.expiresAt;
              if (expiresAt) useStore.getState().update(item.id, { expiresAt: expiryAfter(item, expiresAt, Date.now()) });
              toast(tscan.restocked(tName(item.name)), () => {
                useStore.getState().undoMoves(moves);
                if (expiresAt) useStore.getState().update(item.id, { expiresAt: before });
              });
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
              <Button icon="cube-outline" label={tscan.addNow} disabled={!name.trim() || !count} onPress={addNow} />
              <Button variant="soft" icon="cart-outline" label={tscan.toList} disabled={!name.trim()} onPress={() => addTo(useLists.getState().listIdOf('groceries'))} />
              <Button variant="ghost" icon="create-outline" label={tscan.newItem} disabled={!name.trim()} onPress={() => (onClose(), router.push(`/add?name=${encodeURIComponent(name.trim())}&code=${code}${expiresAt ? `&expires=${expiresAt}` : ''}` as Href))} />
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
                          const before = { codes: i.codes, box: i.box };
                          const pack = product?.pack;
                          // The pack size counts only when the item is counted in the same unit.
                          const box = !i.box && pack && pack.n > 1 && sameUnit(tscan.units[pack.unit], i.unit) ? { size: pack.n } : i.box;
                          useStore.getState().update(i.id, { codes: withCode(i.codes, code), box });
                          toast(tscan.linked(tName(i.name)), () => useStore.getState().update(i.id, before));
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
