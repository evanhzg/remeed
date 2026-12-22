import { useState } from 'react';
import { Button, IconButton, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tpk } from '@/lib/i18n';
import { boxWord } from '@/lib/packs';
import type { Item } from '@/lib/predict';
import { useStore } from '@/lib/store';

const MAX_BOXES = 99;

/** "+1 box (30)" with a −/+ to add several at once (`simple`: one box per tap). Nothing for an item without a box. `onAdd`: into someone else's stock instead of this phone's. */
export function BoxRestock({ item, simple, onAdd }: { item: Item; simple?: boolean; onAdd?: (delta: number, boxes: number) => void }) {
  const [n, setN] = useState(1);
  const size = item.box?.size;
  if (!size) return null;
  return (
    <Row style={{ gap: space.xs, flexShrink: 1 }}>
      {n > 1 ? <IconButton icon="remove" label={tpk.fewer} onPress={() => setN(n - 1)} /> : null}
      <Button
        compact
        variant="soft"
        style={{ flexShrink: 1 }}
        label={`+${n} ${boxWord(item.box?.label, n, tpk.words)} (${n * size})`}
        onPress={() => {
          if (onAdd) onAdd(n * size, n);
          else useStore.getState().restock([{ itemId: item.id, delta: n * size, boxes: n }]);
          setN(1);
        }}
      />
      {simple ? null : <IconButton icon="add" label={tpk.more} onPress={() => setN(Math.min(MAX_BOXES, n + 1))} />}
    </Row>
  );
}
