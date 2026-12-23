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
import { BLOCK_SIZES, type BlockSize, drawnLayout, PRESET_SIZES, type Preset, presetOf, PRESETS, setSizes, sizeOf, TODAY_BLOCKS, type TodayBlock, toggleBlock } from '@/lib/todayLayout';
import { saveTodayLayout, useTodayLayout } from '@/lib/todayStore';
import { tto } from '@/lib/todayText';

/** Réglages → Page Aujourd'hui: which blocks it shows; with "remeed design", their order and size too. */
export function TodaySettings() {
  const c = usePalette();
  const chosen = useTodayLayout();
  const design = useDesign();
  const layout = drawnLayout(chosen, design);
  const diabetes = useHasDiabetes();
  const set = saveTodayLayout;
  const preset = presetOf(layout);
  const blocks = layout.order.filter((b) => b !== 'glucose' || diabetes);
  const row = (b: TodayBlock, i: number) => {
    const on = !layout.hidden.includes(b);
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
          <View style={{ flexDirection: 'row', borderRadius: radius.md, backgroundColor: c.bgMuted, padding: 2 }}>
            {BLOCK_SIZES.map((s) => {
              const own = sizeOf(layout, b) === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityLabel={tto.as(ttoday.blocks[b], s)}
                  {...pressedState(own)}
                  onPress={() => set(setSizes(chosen, { [b]: s }))}
                  style={{ width: 40, height: size.icon - 4, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md - 2, backgroundColor: own ? c.surface : 'transparent' }}>
                  <Glyph size={s} color={own ? c.accentText : c.muted} />
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };
  return (
    <View testID="today-settings" style={{ gap: space.lg }}>
      {design ? (
        <Card testID="today-presets" style={{ gap: space.md }}>
          <Eyebrow>{tto.layout}</Eyebrow>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {PRESETS.map((p) => (
              <PresetPick key={p} preset={p} on={p === preset} onPress={() => set(setSizes(chosen, PRESET_SIZES[p]))} />
            ))}
          </View>
          <Muted style={{ fontSize: 14 }}>{preset ? tto.about[preset] : tto.own}</Muted>
        </Card>
      ) : (
        <DesignLink text={tto.locked} />
      )}
      <View style={{ gap: space.md }}>
        <Muted>{ttoday.intro}</Muted>
        <Card style={{ padding: 0, overflow: 'hidden' }}>{blocks.map(row)}</Card>
        {diabetes ? <Button compact variant="ghost" icon="pulse-outline" label={tto.graph} onPress={() => router.push('/diabetes-settings' as Href)} style={{ alignSelf: 'flex-start' }} /> : null}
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
      ) : null}
      <Button variant="ghost" icon="sunny-outline" label={ttoday.see} onPress={() => router.navigate('/' as Href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

/** A size, drawn: a full card, four tiles, three lines. */
function Glyph({ size: s, color }: { size: BlockSize; color: string }) {
  const bar = (key: number, style: object) => <View key={key} style={{ borderRadius: 2, backgroundColor: color, ...style }} />;
  return (
    <View aria-hidden style={{ width: 18, height: 16, flexDirection: s === 'tile' ? 'row' : 'column', flexWrap: s === 'tile' ? 'wrap' : 'nowrap', gap: s === 'card' ? 0 : 2, justifyContent: 'space-between' }}>
      {s === 'card' ? bar(0, { width: 18, height: 16, borderRadius: 4 }) : s === 'tile' ? [0, 1, 2, 3].map((i) => bar(i, { width: 8, height: 7 })) : [0, 1, 2].map((i) => bar(i, { width: 18, height: 4 }))}
    </View>
  );
}

const DRAWN: Record<BlockSize, number> = { card: 15, tile: 9, line: 4 };
/** A ready-made layout, drawn small: the page as it will look. */
function PresetPick({ preset, on, onPress }: { preset: Preset; on: boolean; onPress: () => void }) {
  const c = usePalette();
  const ink = on ? c.accent : c.lineStrong;
  const drawn: { size: BlockSize; wide: boolean }[] = TODAY_BLOCKS.map((b) => ({ size: PRESET_SIZES[preset][b], wide: b === 'glucose' || PRESET_SIZES[preset][b] !== 'tile' }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tto.presets[preset]} {...pressedState(on)} onPress={onPress} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 6 }}>
      <View aria-hidden style={{ alignSelf: 'stretch', height: 76, overflow: 'hidden', padding: 6, borderRadius: radius.md, borderWidth: 2, borderColor: on ? c.accentText : c.line, backgroundColor: c.bg, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', gap: 3 }}>
        {drawn.map((d, i) => (
          <View key={i} style={{ height: DRAWN[d.size], flexGrow: 1, flexBasis: d.wide ? '100%' : '40%', borderRadius: 2, backgroundColor: ink, opacity: i ? 0.45 : 1 }} />
        ))}
      </View>
      <Body numberOfLines={1} style={{ fontSize: 13, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink2 }}>{tto.presets[preset]}</Body>
    </Pressable>
  );
}
