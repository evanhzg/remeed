import { Pressable, View } from 'react-native';
import { Body, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, paletteOf, radius, space } from '@/constants/theme';
import { usePaint } from '@/lib/designStore';
import { tmenu, ts } from '@/lib/i18n';
import { type ThemePref, usePrefs } from '@/lib/prefs';

const OPTIONS: { key: ThemePref; label: string }[] = [
  { key: 'light', label: ts.light },
  { key: 'dark', label: ts.dark },
  { key: 'auto', label: ts.auto },
];

/** Light, dark or like the phone: three small screens to pick from, applied at once. */
export function ThemePicker() {
  const c = usePalette();
  const { theme, setTheme } = usePrefs();
  const paint = usePaint();
  const [light, dark] = [paletteOf(paint, 'light'), paletteOf(paint, 'dark')];
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ gap: space.sm }}>
        {OPTIONS.map(({ key, label }) => {
          const on = key === theme;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label}
              {...pressedState(on)}
              onPress={() => setTheme(key)}
              style={{ flex: 1, gap: space.xs, alignItems: 'center', padding: space.xs, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? c.accent : 'transparent', backgroundColor: on ? c.accentSoft : 'transparent' }}>
              <View aria-hidden style={{ flexDirection: 'row', width: '100%', height: 84, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: c.lineDefault }}>
                {(key === 'auto' ? [light, dark] : [key === 'dark' ? dark : light]).map((p) => (
                  <View key={p.bg} style={{ flex: 1, backgroundColor: p.bg, padding: space.sm, gap: 6 }}>
                    <View style={{ height: 8, width: '60%', borderRadius: 4, backgroundColor: p.ink }} />
                    <View style={{ flex: 1, borderRadius: 8, borderWidth: 1, borderColor: p.line, backgroundColor: p.surface, padding: 6, gap: 5 }}>
                      <View style={{ height: 5, borderRadius: 3, backgroundColor: p.lineDefault }} />
                      <View style={{ height: 5, width: '55%', borderRadius: 3, backgroundColor: p.accent }} />
                    </View>
                  </View>
                ))}
              </View>
              <Body style={{ fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink }}>{label}</Body>
            </Pressable>
          );
        })}
      </Row>
      <Muted style={{ fontSize: 13 }}>{tmenu.themeHint}</Muted>
    </View>
  );
}
