import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardInset, useKeyboardOpen } from '@/components/useKeyboardInset';
import { Chip } from '@/components/diabetes';
import { Body, Button, Field, H2, IconButton, Mono, Muted, Row, SaveBar, useDirty, useIsDesktop, useLeaveGuard, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { tName, tnav, tpk } from '@/lib/i18n';
import { boxWord, lineUnits, type Pack, type PackLine, packRestocks, resolvePack, type ResolvedLine } from '@/lib/packs';
import type { Item } from '@/lib/predict';
import { useStore } from '@/lib/store';

type View_ = { at: 'list' } | { at: 'edit'; pack?: Pack } | { at: 'apply'; pack: Pack };

const count = (s: string) => Math.max(0, parseInt(s, 10) || 0);

/** The packs sheet: the list, one pack's editor, and the confirmation before adding it. */
export function PacksSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (name: string, moveIds: string[]) => void }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<View_>({ at: 'list' });
  const keyboard = useKeyboardInset();
  // The safe area grows with the keyboard on Android: already counted above.
  const typing = useKeyboardOpen();
  const foot = typing ? space.lg : Math.max(insets.bottom, space.lg);
  // The open editor reports unsaved changes, so leaving the sheet asks first.
  const [dirty, setDirty] = useState(false);
  const { leave, dialog } = useLeaveGuard(dirty);
  useEffect(() => {
    if (!open) setView({ at: 'list' });
  }, [open]);
  if (!open) return null;
  const back = () => setView({ at: 'list' });
  const close = () => leave(onClose);

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: desk ? 'center' : 'flex-end', paddingBottom: Platform.OS === 'web' ? 0 : keyboard }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tnav.close} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={tpk.title}
          testID="packs"
          style={[st.sheet, desk ? st.desk : st.phone, { backgroundColor: c.surface, borderColor: c.line, boxShadow: c.shadowRaised }]}>
          <Row style={st.head}>
            {view.at === 'list' ? null : <IconButton icon="chevron-back" label={tpk.back} onPress={() => leave(back)} tone="ghost" />}
            <H2 accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
              {view.at === 'apply' ? view.pack.name : tpk.title}
            </H2>
            <IconButton icon="close" label={tnav.close} onPress={close} tone="ghost" />
          </Row>
          {view.at === 'edit' ? (
            // Its own scroll area, with Save pinned under it.
            <PackEditor pack={view.pack} onDone={back} onDirty={setDirty} bottom={foot} />
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, padding: space.lg, paddingBottom: foot }}>
              {view.at === 'list' ? (
                <PackList onApply={(pack) => setView({ at: 'apply', pack })} onEdit={(pack) => setView({ at: 'edit', pack })} />
              ) : (
                <PackConfirm
                  pack={view.pack}
                  onAdded={(ids) => {
                    onAdded(view.pack.name, ids);
                    onClose();
                  }}
                />
              )}
            </ScrollView>
          )}
        </View>
      </View>
      {dialog}
    </Modal>
  );
}

function PackList({ onApply, onEdit }: { onApply: (p: Pack) => void; onEdit: (p?: Pack) => void }) {
  const c = usePalette();
  const packs = useStore((s) => s.packs) ?? [];
  const items = useStore((s) => s.items);
  const summary = (p: Pack) =>
    resolvePack(p.lines, items)
      .map(({ line, item }) => `${line.qty} × ${tName(item?.name ?? line.name)}`)
      .join(' · ');
  return (
    <>
      {packs.length === 0 ? <Muted>{tpk.hint}</Muted> : null}
      {packs.map((p) => (
        <View key={p.id} testID="pack" style={[st.block, { borderColor: c.line }]}>
          <Row>
            <Body style={{ flex: 1, fontSize: 17 }}>{p.name}</Body>
            <IconButton icon="create-outline" label={tpk.edit(p.name)} onPress={() => onEdit(p)} />
          </Row>
          <Mono style={{ color: c.muted, fontSize: 12 }}>{summary(p)}</Mono>
          <Button compact variant="soft" icon="add" label={tpk.apply} onPress={() => onApply(p)} />
        </View>
      ))}
      {items.length === 0 ? <Muted>{tpk.noItems}</Muted> : <Button icon="add" label={tpk.create} onPress={() => onEdit()} />}
    </>
  );
}

/** A line with its quantity still as typed. */
type Draft = Omit<PackLine, 'qty'> & { qty: string };
const toDraft = (l: PackLine): Draft => ({ ...l, qty: String(l.qty) });
const toLine = (d: Draft): PackLine => ({ ...d, qty: count(d.qty) });

const unitWord = (line: PackLine | Draft, item: Item | undefined) =>
  line.unit === 'box' ? boxWord(item?.box?.label, 2, tpk.words) : (item?.unit ?? tpk.units);

function Skipped({ row }: { row: ResolvedLine }) {
  const name = tName(row.item?.name ?? row.line.name);
  return <Muted style={{ opacity: 0.6 }}>{row.problem === 'deleted' ? tpk.deleted(name) : tpk.noBox(name)}</Muted>;
}

function PackEditor({ pack, onDone, onDirty, bottom }: { pack?: Pack; onDone: () => void; onDirty: (dirty: boolean) => void; bottom: number }) {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const { savePack, removePack } = useStore.getState();
  const [name, setName] = useState(pack?.name ?? '');
  const [lines, setLines] = useState<Draft[]>(() => (pack?.lines ?? []).map(toDraft));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rows = resolvePack(lines.map(toLine), items);
  const others = items.filter((i) => !lines.some((l) => l.itemId === i.id));
  const patch = (itemId: string, p: Partial<Draft>) => setLines((ls) => ls.map((l) => (l.itemId === itemId ? { ...l, ...p } : l)));
  const valid = !!name.trim() && lines.some((l) => count(l.qty) > 0);
  const [start] = useState(() => ({ name, lines }));
  const dirty = useDirty(start, { name, lines });
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  // A new pack: Save once it is valid. A saved one: once it changed too.
  const canSave = valid && (!pack || dirty);

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, padding: space.lg }}>
        <Field label={tpk.name} value={name} onChangeText={setName} placeholder={tpk.namePlaceholder} maxLength={60} />
        {rows.map((row, i) => {
          const draft = lines[i];
          const label = tName(row.item?.name ?? draft.name);
          return (
            <View key={draft.itemId} style={{ gap: space.sm }}>
              <Row style={{ alignItems: 'flex-end' }}>
                {row.problem ? (
                  <View style={{ flex: 1 }}>
                    <Skipped row={row} />
                  </View>
                ) : (
                  <Field label={tpk.qtyOf(label, unitWord(draft, row.item))} value={draft.qty} onChangeText={(qty) => patch(draft.itemId, { qty })} keyboardType="number-pad" inputMode="numeric" />
                )}
                <IconButton icon="trash-outline" label={tpk.removeLine(label)} onPress={() => setLines(lines.filter((l) => l.itemId !== draft.itemId))} />
              </Row>
              {row.item?.box ? (
                <Row style={{ gap: space.sm }}>
                  <Chip label={tpk.inBoxes} on={draft.unit === 'box'} onPress={() => patch(draft.itemId, { unit: 'box' })} />
                  <Chip label={tpk.inUnits} on={draft.unit === 'unit'} onPress={() => patch(draft.itemId, { unit: 'unit' })} />
                </Row>
              ) : null}
            </View>
          );
        })}
        {others.length > 0 ? (
          <View style={{ gap: space.sm }}>
            <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{tpk.addLine}</Mono>
            <View style={st.chips}>
              {others.map((i) => (
                <Chip key={i.id} label={tName(i.name)} on={false} onPress={() => setLines([...lines, { itemId: i.id, name: i.name, qty: '1', unit: i.box ? 'box' : 'unit' }])} />
              ))}
            </View>
          </View>
        ) : null}
        {pack ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirmDelete ? tpk.removeConfirm : tpk.remove}
            onPress={() => {
              if (!confirmDelete) return setConfirmDelete(true);
              removePack(pack.id);
              onDone();
            }}
          />
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: bottom }}>
        <SaveBar
          inline
          icon="checkmark"
          label={tpk.save}
          disabled={!canSave}
          onSave={() => {
            savePack({ id: pack?.id, name: name.trim(), lines: lines.map(toLine).filter((l) => l.qty > 0) });
            onDone();
          }}
        />
      </View>
    </>
  );
}

function PackConfirm({ pack, onAdded }: { pack: Pack; onAdded: (moveIds: string[]) => void }) {
  const items = useStore((s) => s.items);
  const [lines, setLines] = useState<Draft[]>(() => pack.lines.map(toDraft));
  const rows = resolvePack(lines.map(toLine), items);
  const restocks = packRestocks(lines.map(toLine), items);
  return (
    <>
      {rows.map((row, i) => {
        const { line, item, problem } = row;
        if (!item || problem) return <Skipped key={line.itemId} row={row} />;
        return (
          <Row key={line.itemId} style={{ alignItems: 'flex-end' }}>
            <Field
              label={tpk.qtyOf(tName(item.name), unitWord(line, item))}
              value={lines[i].qty}
              onChangeText={(qty) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, qty } : l)))}
              keyboardType="number-pad"
              inputMode="numeric"
            />
            <Mono style={{ minWidth: 84, paddingBottom: space.md }}>{tpk.total(lineUnits(line.qty, line.unit, item), item.unit)}</Mono>
          </Row>
        );
      })}
      <Button icon="checkmark" label={tpk.confirm(restocks.length)} disabled={!restocks.length} onPress={() => onAdded(useStore.getState().restock(restocks.map((r) => ({ ...r, pack: true }))))} />
      <Button variant="ghost" label={tpk.cancel} onPress={() => onAdded([])} />
    </>
  );
}

const st = StyleSheet.create({
  sheet: { borderWidth: 1, maxHeight: '88%', overflow: 'hidden' },
  phone: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomWidth: 0 },
  desk: { borderRadius: radius.xl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  head: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  block: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
