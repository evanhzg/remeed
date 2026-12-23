import { type Href, router } from 'expo-router';
import { Platform, View } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import { DesignLink } from '@/components/DesignLink';
import { MeedMark } from '@/components/MeedMark';
import { MeedsCollection } from '@/components/MeedsCollection';
import { Body, Button, Card, Display, Eyebrow, goBack, Muted, PageHeader, Screen, Title, usePalette } from '@/components/ui';
import { font, LAUNCH_LOOK, PALETTES, radius, space } from '@/constants/theme';
import { useDesign, useDesignStore, useLook } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { dateLocale, t } from '@/lib/i18n';
import { isUnlocked } from '@/lib/look';
import { byDay, COST, KINDS, type Color, type Kind, UNLOCK_DAYS, UNLOCKABLE, unlockedUntil } from '@/lib/meeds';
import { openLook, putOn, useBalance, useMeeds } from '@/lib/meedsStore';
import { tpi } from '@/lib/piecesText';

const RECENT = 7;
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });

/** Meeds: how many, how they come, and what they open: a colour set for 30 days, or with remeed design, pieces to keep. */
export default function MeedsPage() {
  const meeds = useMeeds((s) => s.meeds);
  const plan = useDesign();
  const pieces = useMeeds((s) => s.pieces.length);
  const n = useBalance();
  const days = byDay(meeds).slice(0, RECENT);
  return (
    <Screen>
      <PageHeader back scrollTitle={t.meeds.name} onClose={() => goBack('/settings')} />
      <View testID="meeds-balance" style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <MeedMark size={56} />
        <Title style={{ flex: 1, fontSize: 32, lineHeight: 38 }}>{t.meeds.count(n)}</Title>
      </View>
      <Muted>{t.meeds.intro}</Muted>

      {plan ? (
        <MeedsCollection />
      ) : (
        <>
          <Card testID="meeds-looks" style={{ gap: space.md }}>
            <Eyebrow>{t.meeds.looks}</Eyebrow>
            <Muted style={{ fontSize: 14 }}>{t.meeds.looksHint(COST, UNLOCK_DAYS)}</Muted>
            {UNLOCKABLE.map((k) => (
              <LookRow key={k} colors={k} have={n} until={unlockedUntil(meeds, k, Date.now())} />
            ))}
            <Button compact variant="ghost" icon="color-palette-outline" label={t.meeds.adjust} onPress={() => router.push('/design' as Href)} style={{ alignSelf: 'flex-start' }} />
          </Card>
          <DesignLink text={pieces ? tpi.waiting(pieces) : tpi.without} />
        </>
      )}

      <Card testID="meeds-how" style={{ gap: space.sm }}>
        <Eyebrow>{t.meeds.how}</Eyebrow>
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.md }}>
            <Display style={{ fontSize: 16, width: 32 }}>{`+${KINDS[k].each}`}</Display>
            <Body style={{ flex: 1 }}>{t.meeds.ways[k]}</Body>
            {KINDS[k].cap > 1 ? <Muted style={{ fontSize: 13 }}>{t.meeds.upTo(KINDS[k].cap)}</Muted> : null}
          </View>
        ))}
        <Muted style={{ fontSize: 13 }}>{t.meeds.calm}</Muted>
      </Card>

      <Card testID="meeds-recent" style={{ gap: space.sm }}>
        <Eyebrow>{t.meeds.recent}</Eyebrow>
        {days.length ? (
          days.map((d) => (
            <View key={d.day} style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.md }}>
              <Body style={{ flex: 1 }}>{day(d.day)}</Body>
              <Display style={{ fontSize: 16 }}>{`+${d.total}`}</Display>
            </View>
          ))
        ) : (
          <Muted>{t.meeds.none}</Muted>
        )}
      </Card>
    </Screen>
  );
}

function LookRow({ colors, have, until }: { colors: Color; have: number; until: string | null }) {
  const c = usePalette();
  const p = PALETTES[colors][useColorScheme()];
  const drawn = useLook();
  const saved = useDesignStore();
  const name = tde.colorNames[colors];
  const inUse = drawn.colors === colors && isUnlocked(saved, colors, Date.now());
  // Titles and corners are read at launch: a kept choice of them needs a reload.
  const restart = Platform.OS === 'web' && inUse && (drawn.titles !== LAUNCH_LOOK.titles || drawn.corners !== LAUNCH_LOOK.corners);
  return (
    <View testID={`meeds-look-${colors}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View aria-hidden style={{ width: 40, height: 40, borderRadius: radius.pill, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: c.lineDefault }}>
        <View style={{ flex: 1, backgroundColor: p.accent }} />
        <View style={{ flex: 1, backgroundColor: p.bg }} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Body style={{ fontFamily: font.textMedium }}>{name}</Body>
        {until ? (
          <Muted style={{ fontSize: 13 }}>{t.meeds.openUntil(new Date(until).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }))}</Muted>
        ) : have < COST ? (
          <Muted style={{ fontSize: 13 }}>{t.meeds.missing(COST - have)}</Muted>
        ) : null}
      </View>
      {restart ? (
        <Button compact variant="soft" icon="refresh-outline" label={tde.apply} onPress={() => window.location.reload()} />
      ) : until ? (
        <Button compact variant="soft" label={inUse ? t.meeds.inUse : t.meeds.use} accessibilityLabel={inUse ? `${name}, ${t.meeds.inUse}` : t.meeds.useName(name)} disabled={inUse} onPress={() => putOn(colors)} />
      ) : (
        <Button compact variant={have < COST ? 'soft' : 'primary'} label={t.meeds.unlock(COST)} accessibilityLabel={t.meeds.unlockName(name, COST)} disabled={have < COST} onPress={() => openLook(colors)} />
      )}
    </View>
  );
}
