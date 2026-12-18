import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Segments } from '@/components/GoalsBits';
import { useColorScheme } from '@/components/useColorScheme';
import { Body, Button, Card, Eyebrow, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, LAUNCH_LOOK, PALETTES, RADII, radius, space, TITLE_FONTS } from '@/constants/theme';
import { saveLook, setPreview, useDesign, useDesignStore, useLook } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { COLORS, CORNERS, DEFAULT_LOOK, GROUNDS, isUnlocked, type Look, TITLES } from '@/lib/look';

/** Picks the look. With the plan, or colours opened with meeds, each choice is kept; otherwise the colours are tried on the whole app until the page is left. */
export function LookEditor() {
  const active = useDesign();
  const drawn = useLook();
  const [look, setLook] = useState<Look>(drawn);
  useEffect(() => () => setPreview(null), []);
  const saved = useDesignStore();
  const open = (colors: Look['colors']) => isUnlocked(saved, colors, Date.now());
  // While colours opened with meeds are in use, going back to Ink is kept too.
  const keeps = (colors: Look['colors']) => active || open(colors) || (colors === 'encre' && !!saved.look && open(saved.look.colors));

  const pick = (patch: Partial<Look>) => {
    const next = { ...look, ...patch };
    setLook(next);
    if (keeps(next.colors)) {
      setPreview(null);
      void saveLook(next);
    } else setPreview(next);
  };
  // Style sheets hold the titles and corners of the launch.
  const restart = keeps(look.colors) && Platform.OS === 'web' && (look.titles !== LAUNCH_LOOK.titles || look.corners !== LAUNCH_LOOK.corners);
  const names = <K extends string>(list: readonly K[], of: Record<K, string>) => list.map((key) => ({ key, label: of[key] }));

  return (
    <Card testID="look-editor" style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.look}</Eyebrow>
        {keeps(look.colors) ? null : <Muted>{tde.trying}</Muted>}
        <Sample look={look} />
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.colors}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {COLORS.map((k) => (
            <Swatch key={k} colors={k} on={look.colors === k} onPress={() => pick({ colors: k })} />
          ))}
        </Row>
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.titles}</Eyebrow>
        <Segments options={names(TITLES, tde.titleNames)} value={look.titles} onChange={(titles) => pick({ titles })} />
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.corners}</Eyebrow>
        <Segments options={names(CORNERS, tde.cornerNames)} value={look.corners} onChange={(corners) => pick({ corners })} />
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.ground}</Eyebrow>
        <Segments options={names(GROUNDS, tde.groundNames)} value={look.ground} onChange={(ground) => pick({ ground })} />
      </View>
      {restart ? (
        <View style={{ gap: space.xs }}>
          <Button icon="refresh-outline" label={tde.apply} onPress={() => void saveLook(look).then(() => window.location.reload())} />
          <Muted style={{ fontSize: 13 }}>{tde.applyHint}</Muted>
        </View>
      ) : null}
      {JSON.stringify(look) !== JSON.stringify(DEFAULT_LOOK) ? <Button compact variant="ghost" icon="arrow-undo-outline" label={tde.reset} onPress={() => pick(DEFAULT_LOOK)} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

/** A small card drawn in the chosen look, titles and corners included. */
function Sample({ look }: { look: Look }) {
  const p = PALETTES[look.colors][useColorScheme()];
  const r = RADII[look.corners];
  return (
    <View aria-hidden testID="look-sample" style={{ padding: space.md, borderRadius: r.lg, backgroundColor: p.bg, borderWidth: 1, borderColor: p.line }}>
      <View style={{ gap: space.sm, padding: space.md, borderRadius: r.lg, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line }}>
        <Text style={{ fontFamily: TITLE_FONTS[look.titles].display, fontSize: 19, letterSpacing: -0.5, color: p.ink }}>{tde.sample}</Text>
        <Text style={{ fontFamily: font.text, fontSize: 14, color: p.muted }}>{tde.sampleText}</Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ height: 30, width: 92, borderRadius: r.md, backgroundColor: p.accent }} />
          <View style={{ height: 30, width: 64, borderRadius: r.md, backgroundColor: p.accentSoft }} />
          <View style={{ height: 30, width: 46, borderRadius: r.md, backgroundColor: p.bgMuted }} />
        </View>
      </View>
    </View>
  );
}

function Swatch({ colors, on, onPress }: { colors: Look['colors']; on: boolean; onPress: () => void }) {
  const c = usePalette();
  const p = PALETTES[colors][useColorScheme()];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tde.colorNames[colors]} {...pressedState(on)} onPress={onPress} style={{ alignItems: 'center', gap: 4, width: 60 }}>
      <View style={{ padding: 3, borderRadius: radius.pill, borderWidth: 2, borderColor: on ? c.accentText : 'transparent' }}>
        <View style={{ width: 44, height: 44, borderRadius: radius.pill, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: c.lineDefault }}>
          <View style={{ flex: 1, backgroundColor: p.accent }} />
          <View style={{ flex: 1, backgroundColor: p.bg }} />
        </View>
      </View>
      <Body numberOfLines={1} style={{ fontSize: 13, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink2 }}>{tde.colorNames[colors]}</Body>
    </Pressable>
  );
}
