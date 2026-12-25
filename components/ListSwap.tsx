import { useState } from 'react';
import { View } from 'react-native';
import { Sheet } from '@/components/GoalsBits';
import { useColorScheme } from '@/components/useColorScheme';
import { Body, Button, Field, Mono, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { num, tk, unitFor } from '@/lib/i18n';
import { type ListItem, qtyLabel, type Swap, SWAP_KINDS, type SwapKind } from '@/lib/lists';

// Three calm tints, one per kind: plum, ochre, teal.
const TINTS = {
  light: { brand: { fg: '#7a4a73', bg: '#f2e6f0' }, qty: { fg: '#7a5c12', bg: '#f5ebd2' }, type: { fg: '#2c666c', bg: '#ddecee' } },
  dark: { brand: { fg: '#d2a6cb', bg: '#2c1d2b' }, qty: { fg: '#dcbc7a', bg: '#2b2413' }, type: { fg: '#8fcbd1', bg: '#10282d' } },
};

export function useSwapTint() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (kind: SwapKind) => TINTS[scheme][kind];
}

/** What was written, struck through, and under it what was taken (named, so colour isn't the only cue). */
export function SwapText({ swap, original }: { swap: Swap; original: string }) {
  const c = usePalette();
  const tint = useSwapTint()(swap.kind);
  return (
    <View testID={`swap-${swap.kind}`} style={{ gap: 2, paddingBottom: space.xs }}>
      <Body style={{ color: c.ink2, textDecorationLine: 'line-through' }}>{original}</Body>
      <Body>{swap.text}</Body>
      <Mono style={{ color: tint.fg, fontSize: 12 }}>{tk.kinds[swap.kind]}</Mono>
    </View>
  );
}

/** "Pris, mais…": pick what differs, say what was taken instead. */
export function SwapSheet({ entry, onClose, onTake }: { entry: ListItem; onClose: () => void; onTake: (swap?: Swap) => void }) {
  const [kind, setKind] = useState<SwapKind | null>(null);
  const [text, setText] = useState('');
  const pick = (k: SwapKind) => {
    setKind(k);
    setText(k === 'qty' ? qtyLabel(entry, num, unitFor) : entry.text);
  };
  const confirm = () => kind && text.trim() && onTake({ kind, text });
  return (
    <Sheet open title={tk.title} onClose={onClose} testID="swap-sheet">
      <Body>{entry.text}</Body>
      {kind === null ? (
        <View style={{ gap: space.sm }}>
          {SWAP_KINDS.map((k) => (
            <Button key={k} variant="soft" label={tk.kinds[k]} onPress={() => pick(k)} />
          ))}
          <Button variant="outline" icon="checkmark" label={tk.plain} onPress={() => onTake()} />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          <Row>
            <Field label={tk.prompts[kind]} value={text} onChangeText={setText} onSubmitEditing={confirm} autoFocus selectTextOnFocus maxLength={200} />
          </Row>
          <Button icon="checkmark" label={tk.confirm} disabled={!text.trim()} onPress={confirm} />
        </View>
      )}
    </Sheet>
  );
}
