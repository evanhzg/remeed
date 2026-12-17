import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Body, Button, Card, Icon, Muted, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { ttoday } from '@/lib/i18n';
import { type TodayBlock, toggleBlock } from '@/lib/todayLayout';
import { useTodayLayout, useTodayStore } from '@/lib/todayStore';

/** Réglages → Page Aujourd'hui: which blocks it shows. */
export function TodaySettings() {
  const c = usePalette();
  const layout = useTodayLayout();
  const diabetes = useHasDiabetes();
  const row = (b: TodayBlock, i: number) => {
    const on = !layout.hidden.includes(b);
    return (
      <Pressable
        key={b}
        accessibilityRole="switch"
        aria-checked={on}
        accessibilityLabel={ttoday.blocks[b]}
        onPress={() => useTodayStore.getState().set(toggleBlock(layout, b))}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 6, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.accentSoft : 'transparent' })}>
        <View style={{ flex: 1, paddingVertical: space.sm }}>
          <Body style={{ fontFamily: font.textMedium, color: on ? c.ink : c.muted }}>{ttoday.blocks[b]}</Body>
          <Muted style={{ fontSize: 13 }}>{ttoday.hints[b]}</Muted>
        </View>
        <Icon name={on ? 'eye-outline' : 'eye-off-outline'} size={22} color={on ? c.accentText : c.muted} />
      </Pressable>
    );
  };
  return (
    <View testID="today-settings" style={{ gap: space.md }}>
      <Muted>{ttoday.intro}</Muted>
      <Card style={{ padding: 0, overflow: 'hidden' }}>{layout.order.filter((b) => b !== 'glucose' || diabetes).map(row)}</Card>
      <Button variant="ghost" icon="sunny-outline" label={ttoday.see} onPress={() => router.navigate('/' as Href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}
