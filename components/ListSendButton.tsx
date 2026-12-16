import { router } from 'expo-router';
import { Button } from '@/components/ui';
import { tl, tName } from '@/lib/i18n';
import { pendingFor } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import type { Item } from '@/lib/predict';

/** On a stock item running low: put it on the groceries list, or go to it. */
export function ListSendButton({ item }: { item: Item }) {
  const pending = useLists((s) => pendingFor(s.entries, s.lists.filter((l) => l.kind === 'groceries').map((l) => l.id), item.id));
  return pending ? (
    <Button compact variant="ghost" icon="checkmark" label={tl.onList} onPress={() => router.push(`/lists/${pending.listId}`)} />
  ) : (
    <Button compact variant="outline" icon="cart-outline" label={tl.toGroceries} onPress={() => useLists.getState().addStockItem(item.id, tName(item.name))} />
  );
}
