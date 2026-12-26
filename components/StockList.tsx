import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChipBar } from '@/components/Flow';
import { ItemIcon } from '@/components/ItemIcon';
import { cardInfo, PrivateMark } from '@/components/ItemCard';
import { Body, Eyebrow, Field, Icon, LEVEL_ICON, levelColors, Mono, Row, Stepper, usePalette } from '@/components/ui';
import { font, NARROW_BREAKPOINT, radius, size, space } from '@/constants/theme';
import { useNarrow } from '@/lib/textScale';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, tit, tName, tsv, unitFor } from '@/lib/i18n';
import { seeing, typeOf } from '@/lib/itemTypes';
import { type Item, type StockMove } from '@/lib/predict';
import { useStore } from '@/lib/store';
import { recountStock, stepStock } from '@/lib/undo';
import { groupStock, STOCK_SORTS, type StockGroup, type StockSort } from '@/lib/stockView';

export const groupTitle = (g: StockGroup, sort: StockSort): string => {
  if (sort === 'type') return tit.types[g.key] ?? g.key;
  if (sort === 'category') return g.key || tsv.groups.none;
  if (sort === 'diabetes') return tsv.groups[g.key];
  return '';
};

/** Above a long stock. */
export function StockSearch({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  return (
    <Row>
      <Field bare label={tsv.search} value={value} onChangeText={onChange} autoCorrect={false} inputMode="search" enterKeyHint="search" />
    </Row>
  );
}

/** The sort choices, one tap each. Without `diabetes`, nothing is sorted by it. */
export function SortChips({ value, onChange, diabetes }: { value: StockSort; onChange: (s: StockSort) => void; diabetes: boolean }) {
  const c = usePalette();
  return (
    <ChipBar label={tsv.sortBy}>
      {STOCK_SORTS.filter((k) => diabetes || k !== 'diabetes').map((k) => {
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

/** Grouped sorts carry a title above each group. */
const GROUPED: StockSort[] = ['diabetes', 'type', 'category'];

/**
 * Everything in plain rows: a colour dot, the name, how much is left with −1/+1. `hrefOf`: someone
 * else's stock, opened there, and counted only with `change`.
 */
export function StockList({ items, sort, hrefOf, moves: theirs, change }: { items: Item[]; sort: StockSort; hrefOf?: (id: string) => string; moves?: StockMove[]; change?: (id: string, delta: number) => void }) {
  const c = usePalette();
  const log = useDiabetes((s) => s.entries);
  const entries = hrefOf ? [] : log;
  const [now] = useState(() => Date.now());
  const mine = useStore((s) => s.moves);
  const moves = theirs ?? mine;
  const groups = groupStock(items, sort, now, seeing(entries, moves, now));
  const narrow = useNarrow(NARROW_BREAKPOINT);
  return (
    <View style={{ gap: space.lg }}>
      {groups.map((g) => (
        <View key={g.key || '_'} testID="stock-group">
          {GROUPED.includes(sort) ? (
            <Row style={{ justifyContent: 'space-between', paddingBottom: space.xs }}>
              <Eyebrow>{groupTitle(g, sort)}</Eyebrow>
              <Mono style={{ color: c.muted, fontSize: 13 }}>{g.items.length}</Mono>
            </Row>
          ) : null}
          {g.items.map((i) => {
            const info = cardInfo(i, entries, moves, now);
            const { fg } = levelColors(c, info.level);
            const meta = [info.expiry, info.sub, [i.brand, i.variant].filter(Boolean).join(' '), sort !== 'type' ? tit.types[typeOf(i)] : '', sort !== 'category' ? i.category : ''].filter(Boolean).join(' · ');
            const step = change ?? (hrefOf ? undefined : stepStock);
            // The quantity is said once, on the right: the line under it only says something else.
            const state = info.pill !== `${num(i.qty)} ${unitFor(i.qty, i.unit)}` ? info.pill : null;
            return (
              <View key={i.id} testID="stock-row" style={{ flexDirection: narrow ? 'column' : 'row', alignItems: narrow ? 'stretch' : 'center', gap: narrow ? 0 : space.sm, paddingBottom: narrow ? space.sm : 0, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={tsv.open(tName(i.name))}
                  onPress={() => router.push((hrefOf?.(i.id) ?? `/item/${i.id}`) as Href)}
                  style={({ pressed }) => [{ flex: narrow ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: space.sm, backgroundColor: pressed ? c.bgMuted : 'transparent' }]}>
                  <View testID={`level-${info.level}`} style={{ width: 16, alignItems: 'center' }}>
                    <Icon name={LEVEL_ICON[info.level]} size={info.level === 'ok' ? 10 : 16} color={fg} />
                  </View>
                  <ItemIcon name={i.icon} size={20} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row style={{ gap: space.xs }}>
                      <Body style={{ fontSize: 16, flexShrink: 1 }}>{tName(i.name)}</Body>
                      {i.private ? <PrivateMark /> : null}
                    </Row>
                    {state ? <Mono style={{ fontSize: 13, color: info.level === 'ok' ? c.muted : fg }}>{state}</Mono> : null}
                    {info.estimate ? <Mono testID="estimate" style={{ color: c.muted, fontSize: 13 }}>{info.estimate}</Mono> : null}
                    {meta ? <Mono style={{ color: c.muted, fontSize: 13 }}>{meta}</Mono> : null}
                  </View>
                </Pressable>
                <View style={narrow ? { alignSelf: 'flex-end' } : undefined}>
                {step ? (
                  <Stepper name={tName(i.name)} value={i.qty} unit={i.unit} onMinus={() => step(i.id, -1)} onPlus={() => step(i.id, 1)} onSet={hrefOf ? undefined : (n) => recountStock(i.id, n)} lastCount={!!info.estimate} />
                ) : (
                  <Mono style={{ fontSize: 15, color: c.ink }}>{`${num(i.qty)} ${unitFor(i.qty, i.unit)}`}</Mono>
                )}
                </View>
              </View>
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
    <View accessibilityLabel={tsv.view} style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 4, borderRadius: 26, backgroundColor: c.bgMuted }}>
      {([false, true] as const).map((v) => {
        const on = v === list;
        return (
          <Pressable
            key={String(v)}
            accessibilityRole="button"
            accessibilityLabel={v ? tsv.list : tsv.cards}
            aria-pressed={on}
            onPress={() => onChange(v)}
            style={{ flexDirection: 'row', gap: 6, minHeight: size.tap - 4, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent', boxShadow: on ? c.shadowCard : undefined }}>
            <Icon name={v ? 'list-outline' : 'albums-outline'} size={18} color={on ? c.accentText : c.muted} />
            <Body style={{ fontSize: 14, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.muted }}>{v ? tsv.list : tsv.cards}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}
