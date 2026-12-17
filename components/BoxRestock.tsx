import { useState } from 'react';
import { Button, IconButton, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tpk } from '@/lib/i18n';
import { boxWord } from '@/lib/packs';
import type { Item } from '@/lib/predict';
import { useStore } from '@/lib/store';

const MAX_BOXES = 99;

/** "+1 box (30)" with a −/+ to add several at once. Nothing for an item without a box. */
export function BoxRestock({ item }: { item: Item }) {
  const [n, setN] = useState(1);
  const size = item.box?.size;
  if (!size) return null;
  return (
    <Row style={{ gap: space.xs }}>
      {n > 1 ? <IconButton icon="remove" label={tpk.fewer} onPress={() => setN(n - 1)} /> : null}
      <Button
        compact
        variant="soft"
        label={`+${n} ${boxWord(item.box?.label, n, tpk.words)} (${n * size})`}
        onPress={() => {
          useStore.getState().restock([{ itemId: item.id, delta: n * size, boxes: n }]);
          setN(1);
        }}
      />
      <IconButton icon="add" label={tpk.more} onPress={() => setN(Math.min(MAX_BOXES, n + 1))} />
    </Row>
  );
}
