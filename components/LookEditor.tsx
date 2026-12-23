import { useEffect, useState } from 'react';
import { Platform, Pressable, Switch, Text, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Segments } from '@/components/GoalsBits';
import { useColorScheme } from '@/components/useColorScheme';
import { Body, Button, Card, Eyebrow, Icon, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { font, LAUNCH_LOOK, paletteOf, PALETTES, RADII, radius, size, space, TITLE_FONTS } from '@/constants/theme';
import { HUES, rgba } from '@/lib/accent';
import { useHasDiabetes } from '@/lib/careStore';
import { saveExtra, saveLook, setPreview, useDesign, useDesignStore, useLook } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { accentHue, COLORS, CORNERS, DEFAULT_LOOK, type Extra, GROUNDS, isUnlocked, type Look, paintOf, rangeTintOn, seasonChoice, SEASONS, seasonOn, TITLES, wearsPiece } from '@/lib/look';
import { tlooks } from '@/lib/looksText';
import { pieceOf } from '@/lib/pieces';
import { tpi } from '@/lib/piecesText';
import { restart as restartApp } from '@/lib/device';

/** Picks the look. With the plan, or colours opened with meeds, each choice is kept; otherwise the colours are tried on the whole app until the page is left. */
export function LookEditor() {
  const active = useDesign();
  const drawn = useLook();
  const saved = useDesignStore();
  const follows = useHasDiabetes();
  const [look, setLook] = useState<Look>(drawn);
  // Without the plan, seasons, accent and tint are only ever tried: the draft starts bare.
  const [extra, setExtra] = useState<Extra>(() => (active ? (saved.extra ?? {}) : {}));
  useEffect(() => () => setPreview(null), []);
  const open = (colors: Look['colors']) => isUnlocked(saved, colors, Date.now());
  // While colours opened with meeds are in use, going back to Ink is kept too.
  const keeps = (colors: Look['colors'], x: Extra) =>
    active || (seasonChoice(x) === null && accentHue(x) === null && !rangeTintOn(x) && (open(colors) || (colors === 'encre' && !!saved.look && open(saved.look.colors))));
  const season = seasonChoice(extra);
  const hue = accentHue(extra);
  const motif = pieceOf('motif', extra.motif);

  const pick = (patch: Partial<Look>, more?: Extra) => {
    const next = { ...look, ...patch };
    const nextExtra = { ...extra, ...more };
    setLook(next);
    setExtra(nextExtra);
    if (keeps(next.colors, nextExtra)) {
      setPreview(null);
      void saveLook(next);
      // Onto what is stored, so what another version wrote stays.
      if (active && more) void saveExtra({ ...useDesignStore.getState().extra, ...more });
    } else setPreview({ look: next, extra: nextExtra });
  };
  // Style sheets hold the titles and corners of the launch.
  const restart = keeps(look.colors, extra) && Platform.OS === 'web' && (look.titles !== LAUNCH_LOOK.titles || look.corners !== LAUNCH_LOOK.corners);
  const c = usePalette();
  const names = <K extends string>(list: readonly K[], of: Record<K, string>) => list.map((key) => ({ key, label: of[key] }));

  return (
    <Card testID="look-editor" style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.look}</Eyebrow>
        {keeps(look.colors, extra) ? null : <Muted>{tde.trying}</Muted>}
        <Sample look={look} extra={extra} />
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{tde.colors}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {COLORS.map((k) => (
            <Swatch key={k} colors={k} on={!season && look.colors === k} onPress={() => pick({ colors: k }, season ? { season: null } : undefined)} />
          ))}
        </Row>
      </View>
      <View testID="look-seasons" style={{ gap: space.sm }}>
        <Eyebrow>{tlooks.seasons}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {(['auto', ...SEASONS] as const).map((k) => (
            <Chip key={k} label={tlooks.seasonNames[k]} on={season === k} onPress={() => pick({}, { season: season === k ? null : k })} />
          ))}
        </Row>
        <Muted style={{ fontSize: 13 }}>{season === 'auto' ? tlooks.seasonNow(seasonOn(new Date())) : tlooks.seasonHint}</Muted>
      </View>
      <View testID="look-accent" style={{ gap: space.sm }}>
        <Eyebrow>{tlooks.accent}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {[null, ...HUES].map((h) => (
            <HueSwatch key={h ?? 'own'} hue={h} base={paintOf(saved, Date.now(), { look, extra: { ...extra, accent: null } })} on={hue === h} onPress={() => pick({}, { accent: h })} />
          ))}
        </Row>
        <Muted style={{ fontSize: 13 }}>{tlooks.accentHint}</Muted>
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
        <Segments options={names(GROUNDS, tde.groundNames)} value={look.ground} onChange={(ground) => pick({ ground }, motif ? { motif: null } : undefined)} />
        {motif ? <Muted style={{ fontSize: 13 }}>{tpi.worn(tpi.names[motif])}</Muted> : null}
      </View>
      {follows ? (
        <Pressable
          accessibilityRole="switch"
          aria-checked={rangeTintOn(extra)}
          accessibilityLabel={tlooks.tint}
          onPress={() => pick({}, { rangeTint: !rangeTintOn(extra) })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: font.textMedium }}>{tlooks.tint}</Body>
            <Muted style={{ fontSize: 13 }}>{tlooks.tintHint}</Muted>
          </View>
          <View pointerEvents="none" aria-hidden>
            <Switch value={rangeTintOn(extra)} trackColor={{ true: c.accent, false: c.lineDefault }} thumbColor={c.surface} {...({ activeThumbColor: c.surface, tabIndex: -1 } as object)} />
          </View>
        </Pressable>
      ) : null}
      {restart ? (
        <View style={{ gap: space.xs }}>
          <Button icon="refresh-outline" label={tde.apply} onPress={() => void saveLook(look).then(() => restartApp())} />
          <Muted style={{ fontSize: 13 }}>{tde.applyHint}</Muted>
        </View>
      ) : null}
      {JSON.stringify(look) !== JSON.stringify(DEFAULT_LOOK) || season || hue !== null || wearsPiece(extra) ? <Button compact variant="ghost" icon="arrow-undo-outline" label={tde.reset} onPress={() => pick(DEFAULT_LOOK, { ...(season || hue !== null ? { season: null, accent: null } : {}), ...(wearsPiece(extra) ? { motif: null, halo: null, mark: null } : {}) })} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

/** A small card drawn in the chosen look, titles and corners included. */
function Sample({ look, extra }: { look: Look; extra: Extra }) {
  const saved = useDesignStore();
  const p = paletteOf(paintOf(saved, Date.now(), { look, extra }), useColorScheme());
  const r = RADII[look.corners];
  return (
    <View aria-hidden testID="look-sample" style={{ padding: space.md, borderRadius: r.lg, backgroundColor: p.bg, borderWidth: 1, borderColor: p.line }}>
      {/* The tint as it looks on a reading in range. */}
      {rangeTintOn(extra) ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: r.lg, backgroundColor: rgba(p.success, 0.1) }} /> : null}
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

/** One hue for the accent; null: the colours' own. */
function HueSwatch({ hue, base, on, onPress }: { hue: number | null; base: string; on: boolean; onPress: () => void }) {
  const c = usePalette();
  const p = paletteOf(hue === null ? base : `${base}:${hue}`, useColorScheme());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hue === null ? tlooks.ownAccent : tlooks.hueNames[hue]}
      {...pressedState(on)}
      onPress={onPress}
      style={{ width: size.tap, height: size.tap, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 2, borderColor: on ? c.accentText : 'transparent' }}>
      <View style={{ width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: p.accent, borderWidth: 1, borderColor: c.lineDefault }}>
        {hue === null ? <Icon name="arrow-undo" size={18} color={p.onAccent} /> : on ? <Icon name="checkmark" size={18} color={p.onAccent} /> : null}
      </View>
    </Pressable>
  );
}
