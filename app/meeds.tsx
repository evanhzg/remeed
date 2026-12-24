import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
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
import { byDay, KINDS, type Color, type Kind, UNLOCKABLE, unlockedUntil } from '@/lib/meeds';
import { putOn, refreshMeeds, useBalance, useMeeds, useOpened } from '@/lib/meedsStore';
import { tpi } from '@/lib/piecesText';
import { restart as restartApp } from '@/lib/device';

const RECENT = 7;
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });

/** Meeds, part of remeed design: how many the account has, how they come, and the pieces they open. Without the plan: what they are, and what is kept. */
export default function MeedsPage() {
  const meeds = useMeeds((s) => s.meeds);
  const account = useMeeds((s) => s.account);
  const plan = useDesign();
  const pieces = useOpened().length;
  const n = useBalance();
  const days = byDay(meeds, account).slice(0, RECENT);
  // Opened with meeds before they came with the plan: these run to their end.
  const looks = plan ? [] : UNLOCKABLE.filter((k) => unlockedUntil(meeds, k, Date.now()));
  useEffect(() => {
    void refreshMeeds();
  }, [plan]);
  return (
    <Screen>
      <PageHeader back scrollTitle={t.meeds.name} onClose={() => goBack('/settings')} />
      <View testID="meeds-balance" style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <MeedMark size={56} />
        <Title style={{ flex: 1, fontSize: 32, lineHeight: 38 }}>{plan ? t.meeds.count(n) : t.meeds.name}</Title>
      </View>
      <Muted>{t.meeds.intro}</Muted>

      {plan ? (
        <MeedsCollection />
      ) : (
        <>
          <DesignLink text={tpi.without} />
          {n || pieces ? (
            <Card testID="meeds-kept" style={{ gap: space.sm }}>
              {n ? <Body>{tpi.kept(n)}</Body> : null}
              {pieces ? <Body>{tpi.waiting(pieces)}</Body> : null}
            </Card>
          ) : null}
          {looks.length ? (
            <Card testID="meeds-looks" style={{ gap: space.md }}>
              <Eyebrow>{t.meeds.looks}</Eyebrow>
              {looks.map((k) => (
                <LookRow key={k} colors={k} until={unlockedUntil(meeds, k, Date.now())!} />
              ))}
              <Button compact variant="ghost" icon="color-palette-outline" label={t.meeds.adjust} onPress={() => router.push('/design' as Href)} style={{ alignSelf: 'flex-start' }} />
            </Card>
          ) : null}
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

      {plan ? <Card testID="meeds-recent" style={{ gap: space.sm }}>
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
      </Card> : null}
    </Screen>
  );
}

function LookRow({ colors, until }: { colors: Color; until: string }) {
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
        <Muted style={{ fontSize: 13 }}>{t.meeds.openUntil(new Date(until).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }))}</Muted>
      </View>
      {restart ? (
        <Button compact variant="soft" icon="refresh-outline" label={tde.apply} onPress={() => restartApp()} />
      ) : (
        <Button compact variant="soft" label={inUse ? t.meeds.inUse : t.meeds.use} accessibilityLabel={inUse ? `${name}, ${t.meeds.inUse}` : t.meeds.useName(name)} disabled={inUse} onPress={() => putOn(colors)} />
      )}
    </View>
  );
}
