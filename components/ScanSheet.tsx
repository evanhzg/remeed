import { AmountField } from '@/components/AmountField';
import { newTag } from '@/lib/showForStore';
import { amountOf, RULES } from '@/lib/input';
import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { CodeCamera } from '@/components/CodeCamera';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Card, Field, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { expiryAfter, expiryOf, fetchProduct, isFrenchMedicine, itemByCode, normalizeCode, type Product, withCode } from '@/lib/barcodes';
import { longDay } from '@/lib/careFormat';
import { useCodes } from '@/lib/codesStore';
import { sharedItemPath } from '@/lib/household';
import type { SharedStock } from '@/lib/householdApi';
import { thh } from '@/lib/householdText';
import { isFr, tName, tpk, unitFor } from '@/lib/i18n';
import { defaultIcon } from '@/lib/icons';
import { type InsulinFormat, sameUnit } from '@/lib/itemTypes';
import { useLists } from '@/lib/listsStore';
import { tscan } from '@/lib/scanText';
import type { Item } from '@/lib/predict';
import { makeItem, TEMPLATES, useStore } from '@/lib/store';
import { useToast } from '@/lib/toast';

const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'datamatrix', 'code128'] as const;

/** Where the scan was started: the stock, one list, or the stock of someone who lets me add to it. */
export type ScanFor = { kind: 'stock' } | { kind: 'list'; listId: string } | { kind: 'shared'; owner: string; name: string; stock: SharedStock };

type Scan = { code: string; expiresAt?: number };

/** Scan (or type) a code, then: restock, open, link or add the item (stock), or put it on the list. */
export function ScanSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: ScanFor }) {
  const [scan, setScan] = useState<Scan | null>(null);
  /** What the last scan did, when there is no toast to say it. */
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) (setScan(null), setNote(''));
  }, [open]);
  return (
    <Sheet open={open} title={tscan.scanCode} onClose={onClose} testID="scan-sheet">
      {open && (scan ? <Result {...scan} target={target} onAgain={(said = '') => (setScan(null), setNote(said))} onClose={onClose} /> : <Scanner onCode={setScan} />)}
      {open && !scan && note ? <Body role="status" testID="scan-note">{note}</Body> : null}
    </Sheet>
  );
}

function Scanner({ onCode }: { onCode: (scan: Scan) => void }) {
  const [typed, setTyped] = useState('');
  const done = useRef(false);
  const found = (data: string) => {
    if (done.current) return;
    const code = normalizeCode(data);
    if (!code) return;
    done.current = true;
    onCode({ code, expiresAt: expiryOf(data) });
  };
  return (
    <View style={{ gap: space.md }}>
      <CodeCamera types={TYPES} onData={found} aim={tscan.aim} />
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

function Result({ code, expiresAt, target, onAgain, onClose }: Scan & { target: ScanFor; onAgain: (said?: string) => void; onClose: () => void }) {
  const own = useStore((s) => s.items);
  const shared = target.kind === 'shared' ? target : null;
  const items = shared ? shared.stock.items : own;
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

  /** Someone else's stock: done once their database says so. */
  const [busy, setBusy] = useState(false);
  const online = (done: Promise<boolean>, said: string) => {
    setBusy(true);
    void done.then((ok) => onAgain(ok ? said : thh.notDone));
  };
  const toast = (text: string, onUndo: () => void) => useToast.getState().show({ text, action: tpk.undo, onUndo });
  const addTo = (listId: string) => {
    const text = name.trim();
    if (!text) return;
    if (!item) useCodes.getState().remember(code, text);
    const id = useLists.getState().add(listId, text, item ? { itemId: item.id } : undefined);
    toast(tscan.added(text), () => id && useLists.getState().removeEntry(id));
  };

  const count = amountOf(qty, RULES.stock) ?? 0;
  const unit = product?.pack ? tscan.units[product.pack.unit] : product && product.from !== 'open' ? tscan.boxes : undefined;
  const addNow = () => {
    const text = name.trim();
    if (!text || !count) return;
    const { key, extra } = itemFor(product, text, code, expiresAt);
    if (shared) {
      return online(shared.stock.add(makeItem(TEMPLATES.find((x) => x.key === key)!, text, count, extra)), thh.addedTo(text, shared.name));
    }
    // For the person shown on Stock, as from the add form.
    const forTag = newTag();
    const id = useStore.getState().add(TEMPLATES.find((x) => x.key === key)!, text, count, forTag ? { ...extra, for: forTag } : extra);
    toast(tscan.restocked(text), () => useStore.getState().remove(id));
    onAgain();
  };

  return (
    <View testID="scan-result" style={{ gap: space.md }}>
      <Muted style={{ fontSize: 13 }}>{code}</Muted>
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
          {target.kind !== 'list' && <Row>
              <AmountField label={unit ? `${tscan.qty} (${unit})` : tscan.qty} value={qty} onChangeText={setQty} rule={RULES.stock} style={{ maxWidth: 220 }} />
            </Row>}
        </View>
      )}
      {expiresAt && target.kind !== 'list' ? <Muted style={{ fontSize: 13 }}>{tscan.expires(longDay(expiresAt))}</Muted> : null}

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
            label={tscan.restock(`${item.box?.size ?? 1} ${unitFor(item.box?.size ?? 1, item.unit)}`)}
            disabled={busy}
            onPress={() => {
              const n = item.box?.size ?? 1;
              if (shared) {
                const until = expiresAt ? expiryAfter(item, expiresAt, Date.now()) : undefined;
                const added = shared.stock.change(item.id, n, item.box ? { boxes: 1 } : {});
                return online(until && until !== item.expiresAt ? added.then((ok) => ok && shared.stock.edit(item.id, { expiresAt: until })) : added, thh.changedBy(tName(item.name), n, item.unit));
              }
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
          <Button variant="soft" icon="open-outline" label={tscan.open} onPress={() => (onClose(), router.push((shared ? sharedItemPath(shared.owner, item.id) : `/item/${item.id}`) as Href))} />
          {shared ? null : <Button variant="soft" icon="cart-outline" label={tscan.toList} onPress={() => addTo(useLists.getState().listIdOf('groceries'))} />}
        </Row>
      ) : (
        !looking && (
          <View style={{ gap: space.md }}>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button icon="cube-outline" label={tscan.addNow} disabled={!name.trim() || !count || busy} onPress={addNow} />
              {shared ? null : <Button variant="soft" icon="cart-outline" label={tscan.toList} disabled={!name.trim()} onPress={() => addTo(useLists.getState().listIdOf('groceries'))} />}
              <Button variant="ghost" icon="create-outline" label={tscan.newItem} disabled={!name.trim()} onPress={() => (onClose(), router.push(`/add?name=${encodeURIComponent(name.trim())}&code=${code}${expiresAt ? `&expires=${expiresAt}` : ''}${shared ? `&owner=${shared.owner}` : ''}` as Href))} />
            </Row>
            {items.length > 0 && !shared && (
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
      {!(target.kind === 'list') && <Button variant="ghost" icon="barcode-outline" label={tscan.again} onPress={() => onAgain()} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}
