import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Icon, type IconName, Muted, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tfl } from '@/lib/flowText';

// The pieces that keep a page short: its parts as tabs, a list cut to its first lines, and rows that lead somewhere.

/** The parts of a page, one shown at a time. */
export function PageTabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  const c = usePalette();
  return (
    <View style={{ flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
      {tabs.map(({ key, label }) => {
        const on = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            aria-pressed={on}
            onPress={() => onChange(key)}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.bg : 'transparent' }}>
            <Body numberOfLines={1} style={{ color: on ? c.ink : c.muted }}>{label}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The first `first` of a list, then a button for the others. One left over is shown rather than hidden behind a tap. */
export function Fold<T>({ items, first, children }: { items: T[]; first: number; children: (item: T, index: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const cut = items.length > first + 1;
  return (
    <>
      {(cut && !all ? items.slice(0, first) : items).map(children)}
      {cut ? <Button compact variant="ghost" icon={all ? 'chevron-up' : 'chevron-down'} label={all ? tfl.less : tfl.others(items.length - first)} aria-expanded={all} onPress={() => setAll(!all)} style={{ alignSelf: 'center' }} /> : null}
    </>
  );
}

export type LinkRow = { key: string; icon: IconName; label: string; hint?: string; onPress: () => void };

/** Rows that each open something, under one title. Nothing when there are none. */
export function LinkGroup({ title, rows }: { title: string; rows: LinkRow[] }) {
  const c = usePalette();
  if (!rows.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Eyebrow>{title}</Eyebrow>
      <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
        {rows.map((r, i) => (
          <Pressable
            key={r.key}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={r.onPress}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, paddingHorizontal: space.md, paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.accentSoft : 'transparent' })}>
            <Icon name={r.icon} size={20} color={c.accentText} />
            <View style={{ flex: 1 }}>
              <Body style={{ fontFamily: font.textMedium, fontSize: 15 }}>{r.label}</Body>
              {r.hint ? <Muted style={{ fontSize: 13 }}>{r.hint}</Muted> : null}
            </View>
            <Icon name="chevron-forward" size={16} color={c.muted} />
          </Pressable>
        ))}
      </Card>
    </View>
  );
}
