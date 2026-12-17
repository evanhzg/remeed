import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { tcs, tl, tName } from '@/lib/i18n';
import { typeOf } from '@/lib/itemTypes';
import { listKindFor, pendingFor, sortLists } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import type { Item } from '@/lib/predict';

/** On a stock item running low: put it on the list its type belongs to (pharmacy or groceries), or go to it. */
export function ListSendButton({ item }: { item: Item }) {
  const [other, setOther] = useState(false);
  const lists = useLists((s) => s.lists);
  const kind = listKindFor(typeOf(item));
  const pending = useLists((s) => pendingFor(s.entries, s.lists.filter((l) => l.kind === 'groceries' || l.kind === 'pharmacy').map((l) => l.id), item.id));
  if (pending) return <Button compact variant="ghost" icon="checkmark" label={tl.onList} onPress={() => router.push(`/lists/${pending.listId}`)} />;
  const target = sortLists(lists).find((l) => l.kind === kind);
  const targetName = target?.name ?? (kind === 'pharmacy' ? tcs.pharmacy : tl.kinds.groceries);
  const others = sortLists(lists).filter((l) => l.id !== target?.id && (l.kind === 'groceries' || l.kind === 'pharmacy' || l.kind === 'custom'));
  return (
    <>
      <Row style={{ gap: space.xs }}>
        <Button compact variant="outline" icon={kind === 'pharmacy' ? 'medkit-outline' : 'cart-outline'} label={tcs.toListNamed(targetName)} onPress={() => useLists.getState().addStockItem(item.id, tName(item.name))} />
        {others.length > 0 && <Button compact variant="ghost" icon="chevron-down" accessibilityLabel={tcs.otherList} onPress={() => setOther(!other)} />}
      </Row>
      {other && (
        <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
          {others.map((l) => (
            <Button key={l.id} compact variant="soft" label={l.name} onPress={() => useLists.getState().addStockItem(item.id, tName(item.name), l.id)} />
          ))}
        </Row>
      )}
    </>
  );
}
