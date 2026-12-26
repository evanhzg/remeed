import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Button, Icon, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { tcs, tl, tName } from '@/lib/i18n';
import { typeOf } from '@/lib/itemTypes';
import { listKindFor, pendingFor, sortLists } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';
import type { Item } from '@/lib/predict';

/** On a stock item running low: put it on the list its type belongs to (pharmacy or groceries), or go to it. `short`: just the list's name, as wide as there is room for. */
export function ListSendButton({ item, short }: { item: Item; short?: boolean }) {
  const c = usePalette();
  const [other, setOther] = useState(false);
  const lists = useLists((s) => s.lists);
  const kind = listKindFor(typeOf(item), item.name);
  const pending = useLists((s) => pendingFor(s.entries, s.lists.filter((l) => l.kind === 'groceries' || l.kind === 'pharmacy').map((l) => l.id), item.id));
  if (pending) return <Button compact variant={short ? 'soft' : 'ghost'} icon="checkmark" label={tl.onList} style={short && { flexGrow: 1 }} onPress={() => router.push(`/lists/${pending.listId}`)} />;
  const target = sortLists(lists).find((l) => l.kind === kind);
  const targetName = target?.name ?? (kind === 'pharmacy' ? tcs.pharmacy : tl.kinds.groceries);
  const others = sortLists(lists).filter((l) => l.id !== target?.id && (l.kind === 'groceries' || l.kind === 'pharmacy' || l.kind === 'custom'));
  const label = tcs.toListNamed(targetName);
  return (
    <>
      <Row style={[{ gap: space.xs, flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%' }, short && { flexGrow: 1 }]}>
        <Button
          compact
          variant="outline"
          icon={short ? 'add' : kind === 'pharmacy' ? 'medkit-outline' : 'cart-outline'}
          label={short ? targetName : label}
          accessibilityLabel={`${label} · ${tName(item.name)}`}
          style={short && { flexGrow: 1, flexShrink: 1 }}
          onPress={() => useLists.getState().addStockItem(item.id, tName(item.name))}
        />
        {others.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${tcs.otherList} · ${tName(item.name)}`}
            aria-expanded={other}
            onPress={() => setOther(!other)}
            style={{ flexDirection: 'row', gap: 4, minWidth: size.tap, minHeight: size.tap, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center' }}>
            <Body style={{ fontSize: 14, color: c.ink2 }}>{tcs.otherList}</Body>
            <Icon name={other ? 'chevron-up' : 'chevron-down'} size={18} color={c.ink2} />
          </Pressable>
        )}
      </Row>
      {other && (
        <Row style={{ flexWrap: 'wrap', gap: space.xs, width: '100%' }}>
          {others.map((l) => (
            <Button key={l.id} compact variant="soft" label={l.name} onPress={() => useLists.getState().addStockItem(item.id, tName(item.name), l.id)} />
          ))}
        </Row>
      )}
    </>
  );
}
