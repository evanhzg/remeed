import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { DesignLink } from '@/components/DesignLink';
import { Reorder } from '@/components/Reorder';
import { Body, Button, Card, Eyebrow, Icon, Muted, pressedState, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { useDesign } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { ttoday } from '@/lib/i18n';
import { drawnLayout, type TodayBlock, type TodayLayout, toggleBlock, toggleTile } from '@/lib/todayLayout';
import { useTodayLayout, useTodayStore } from '@/lib/todayStore';

/** Réglages → Page Aujourd'hui: which blocks it shows; with "remeed design", their order and size too. */
export function TodaySettings() {
  const c = usePalette();
  const chosen = useTodayLayout();
  const design = useDesign();
  const layout = drawnLayout(chosen, design);
  const diabetes = useHasDiabetes();
  const set = (l: TodayLayout) => useTodayStore.getState().set(l);
  const blocks = layout.order.filter((b) => b !== 'glucose' || diabetes);
  const row = (b: TodayBlock, i: number) => {
    const on = !layout.hidden.includes(b);
    const tile = !!layout.tiles?.includes(b);
    return (
      <View key={b} style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: i ? 1 : 0, borderTopColor: c.line, paddingRight: space.md, gap: space.sm }}>
        <Pressable
          accessibilityRole="switch"
          aria-checked={on}
          accessibilityLabel={ttoday.blocks[b]}
          onPress={() => set(toggleBlock(chosen, b))}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 6, paddingLeft: space.md, backgroundColor: pressed ? c.accentSoft : 'transparent' })}>
          <Icon name={on ? 'eye-outline' : 'eye-off-outline'} size={22} color={on ? c.accentText : c.muted} />
          <View style={{ flex: 1, paddingVertical: space.sm }}>
            <Body style={{ fontFamily: font.textMedium, color: on ? c.ink : c.muted }}>{ttoday.blocks[b]}</Body>
            <Muted style={{ fontSize: 13 }}>{ttoday.hints[b]}</Muted>
          </View>
        </Pressable>
        {design && on ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tde.asTile(ttoday.blocks[b])}
            {...pressedState(tile)}
            onPress={() => set(toggleTile(chosen, b))}
            style={{ minHeight: size.icon, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: tile ? c.accent : c.lineDefault, backgroundColor: tile ? c.accentSoft : 'transparent' }}>
            <Body style={{ fontSize: 14, color: tile ? c.accentText : c.ink2 }}>{tde.tile}</Body>
          </Pressable>
        ) : null}
      </View>
    );
  };
  return (
    <View testID="today-settings" style={{ gap: space.lg }}>
      <View style={{ gap: space.md }}>
        <Muted>{ttoday.intro}</Muted>
        <Card style={{ padding: 0, overflow: 'hidden' }}>{blocks.map(row)}</Card>
      </View>
      {design ? (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{tde.todayTitle}</Eyebrow>
          <Reorder
            sections={[{ key: '', ids: blocks }]}
            label={(id) => (layout.hidden.includes(id as TodayBlock) ? tde.hiddenName(ttoday.blocks[id as TodayBlock]) : ttoday.blocks[id as TodayBlock])}
            noSection=""
            onChange={(next) => {
              const order = next.flatMap((s) => s.ids) as TodayBlock[];
              set({ ...chosen, order: [...order, ...chosen.order.filter((b) => !order.includes(b))] });
            }}
          />
        </Card>
      ) : (
        <DesignLink text={tde.todayLocked} />
      )}
      <Button variant="ghost" icon="sunny-outline" label={ttoday.see} onPress={() => router.navigate('/' as Href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}
