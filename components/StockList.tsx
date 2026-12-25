import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChipBar } from '@/components/Flow';
import { ItemIcon } from '@/components/ItemIcon';
import { cardInfo, PrivateMark } from '@/components/ItemCard';
import { Body, Eyebrow, Icon, levelColors, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { tit, tName, tsv } from '@/lib/i18n';
import { seeing, typeOf } from '@/lib/itemTypes';
import { type Item, type StockMove } from '@/lib/predict';
import { useStore } from '@/lib/store';
import { groupStock, STOCK_SORTS, type StockGroup, type StockSort } from '@/lib/stockView';

export const groupTitle = (g: StockGroup, sort: StockSort): string => {
  if (sort === 'type') return tit.types[g.key] ?? g.key;
  if (sort === 'category') return g.key || tsv.groups.none;
  if (sort === 'diabetes') return tsv.groups[g.key];
  return '';
};

/** The sort choices, one tap each. */
export function SortChips({ value, onChange }: { value: StockSort; onChange: (s: StockSort) => void }) {
  const c = usePalette();
  return (
    <ChipBar label={tsv.sortBy}>
      {STOCK_SORTS.map((k) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            accessibilityRole="button"
            aria-pressed={on}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(k)}
            style={{ minHeight: size.tap - 4, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.accent : c.bgMuted }}>
            <Body style={{ fontFamily: on ? font.textMedium : font.text, fontSize: 15, color: on ? c.onAccent : c.ink2 }}>{tsv.sorts[k]}</Body>
          </Pressable>
        );
      })}
    </ChipBar>
  );
}

/** Everything in plain rows: a colour dot, the name, how much is left. No cards, no buttons. `hrefOf`: someone else's stock, opened there. */
export function StockList({ items, sort, hrefOf, moves: theirs }: { items: Item[]; sort: StockSort; hrefOf?: (id: string) => string; moves?: StockMove[] }) {
  const c = usePalette();
  const log = useDiabetes((s) => s.entries);
  const entries = hrefOf ? [] : log;
  const [now] = useState(() => Date.now());
  const mine = useStore((s) => s.moves);
  const moves = theirs ?? mine;
  const groups = groupStock(items, sort, now, seeing(entries, moves, now));
  return (
    <View style={{ gap: space.lg }}>
      {groups.map((g) => (
        <View key={g.key || '_'} testID="stock-group">
          {sort !== 'urgency' && sort !== 'low' && sort !== 'new' ? (
            <Row style={{ justifyContent: 'space-between', paddingBottom: space.xs }}>
              <Eyebrow>{groupTitle(g, sort)}</Eyebrow>
              <Mono style={{ color: c.muted, fontSize: 13 }}>{g.items.length}</Mono>
            </Row>
          ) : null}
          {g.items.map((i) => {
            const info = cardInfo(i, entries, moves, now);
            const { fg } = levelColors(c, info.level);
            const meta = [[i.brand, i.variant].filter(Boolean).join(' '), sort !== 'type' ? tit.types[typeOf(i)] : '', sort !== 'category' ? i.category : '', info.sub].filter(Boolean).join(' · ');
            return (
              <Pressable
                key={i.id}
                testID="stock-row"
                accessibilityRole="link"
                accessibilityLabel={tsv.open(tName(i.name))}
                onPress={() => router.push((hrefOf?.(i.id) ?? `/item/${i.id}`) as Href)}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' }]}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: fg }} />
                <ItemIcon name={i.icon} size={20} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ gap: space.xs }}>
                    <Body numberOfLines={1} style={{ fontSize: 17, flexShrink: 1 }}>{tName(i.name)}</Body>
                    {i.private ? <PrivateMark /> : null}
                  </Row>
                  {meta ? <Mono numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{meta}</Mono> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Mono style={{ fontSize: 15, color: c.ink }}>{`${i.qty} ${i.unit}`}</Mono>
                  <Mono numberOfLines={1} style={{ fontSize: 12, color: info.level === 'ok' ? c.muted : fg }}>{info.pill}</Mono>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Cards or list, side by side like the tabs of Plan. */
export function ViewToggle({ list, onChange }: { list: boolean; onChange: (list: boolean) => void }) {
  const c = usePalette();
  return (
    <View accessibilityLabel={tsv.view} style={{ flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
      {([false, true] as const).map((v) => {
        const on = v === list;
        return (
          <Pressable
            key={String(v)}
            accessibilityRole="button"
            accessibilityLabel={v ? tsv.list : tsv.cards}
            aria-pressed={on}
            onPress={() => onChange(v)}
            style={{ width: 52, height: size.tap - 4, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent', boxShadow: on ? c.shadowCard : undefined }}>
            <Icon name={v ? 'list-outline' : 'albums-outline'} size={20} color={on ? c.accentText : c.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}
