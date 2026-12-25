import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { dropped } from '@/components/Drop';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/Backdrop';
import { useReducedMotion } from '@/components/Gummy';
import { Body, Button, Card, Display, Eyebrow, goBack, H2, IconButton, Muted, PageHeader, Screen, Title, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { useCgm, useGlucoseEntries } from '@/lib/cgmStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { num } from '@/lib/i18n';
import { activity, health, type Input, parsePeriod, pastPeriods, type Period, periodKey, periodQuery, recap } from '@/lib/wrapped';
import { sharePicture, wrappedImage } from '@/lib/wrappedImage';
import { useDesign } from '@/lib/designStore';
import { healthPage, type Page, pagesOf, titleOf } from '@/lib/wrappedPages';
import { useWrappedInput } from '@/lib/wrappedStore';
import { twr } from '@/lib/wrappedText';

const web = Platform.OS === 'web';
/** A swipe further than this turns the page. */
const SWIPE = 48;

const close = () => goBack('/' as Href);

export default dropped(Wrapped);

/** The look back: `?month=2026-11` or `?year=2026` as pages, without either the list of them. */
function Wrapped() {
  const params = useLocalSearchParams<{ month?: string; year?: string }>();
  const period = parsePeriod(params);
  const [now] = useState(() => Date.now());
  const input = useWrappedInput(now);
  const c = usePalette();
  if (!period) return <Periods input={input} />;
  if (!input) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return <Story key={periodKey(period)} input={input} period={period} />;
}

/** Every month and year there is something to look back at. */
function Periods({ input }: { input: Input | null }) {
  const found = useMemo(() => {
    if (!input) return null;
    const a = activity(input);
    return { ...pastPeriods(a), since: a.since };
  }, [input]);
  const row = (p: Period, label: string) => (
    <Button key={periodKey(p)} variant="soft" icon="sparkles-outline" label={label} onPress={() => router.push(`/wrapped?${periodQuery(p)}` as Href)} />
  );
  return (
    <Screen>
      <PageHeader back title={twr.listTitle} onClose={() => goBack('/week' as Href)} />
      {found?.years.length ? (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{twr.years}</Eyebrow>
          {found.years.map((p) => row(p, found.since! > `${p.year}-01-01` ? twr.sinceTitle(p.year, found.since!) : twr.yearTitle(p.year)))}
        </Card>
      ) : null}
      {found?.months.length ? (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{twr.months}</Eyebrow>
          {found.months.map((p) => row(p, twr.monthName(p.year, p.month)))}
        </Card>
      ) : null}
      {found && !found.years.length && !found.months.length ? <Body>{twr.none}</Body> : null}
      {found?.soon ? <Muted style={{ textAlign: 'center' }}>{twr.soon(found.soon)}</Muted> : null}
    </Screen>
  );
}

function Story({ input, period }: { input: Input; period: Period }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const entries = useGlucoseEntries();
  const tracks = useCare((s) => s.tracks);
  const settings = useDiabetes((s) => s.settings);
  const diabetes = useHasDiabetes();
  const sensor = useCgm((s) => !!s.status || s.readings.length > 0);

  const plan = useDesign();
  const r = useMemo(() => recap(input, period), [input, period]);
  const h = useMemo(() => health({ now: input.now, entries, tracks, settings, diabetes, sensor }, period), [input.now, entries, tracks, settings, diabetes, sensor, period]);
  // Asked for each time: nothing about it is kept.
  const [measures, setMeasures] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const pages = useMemo(() => {
    const base = pagesOf(plan ? r : { ...r, meeds: 0 }, twr);
    return measures && h && base.length ? [...base, healthPage(h, settings.unit, twr, num)] : base;
  }, [r, h, measures, settings.unit, plan]);
  const last = Math.max(0, pages.length - 1);
  const index = Math.min(at, last);
  const page: Page | undefined = pages[index];

  const turn = useCallback(
    (by: number) => {
      setFailed(false);
      setAt((i) => Math.max(0, Math.min(last, Math.min(i, last) + by)));
    },
    [last],
  );

  useFocusEffect(
    useCallback(() => {
      if (!web) return;
      const key = (e: KeyboardEvent) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1);
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1);
        else if (e.key === 'Escape') close();
        else return;
        e.preventDefault();
      };
      document.addEventListener('keydown', key);
      return () => document.removeEventListener('keydown', key);
    }, [turn]),
  );

  const turnRef = useRef(turn);
  turnRef.current = turn;
  const swipe = useRef(
    PanResponder.create({
      // Only a clearly sideways move: a tap stays a tap, and a long page still scrolls.
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy),
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) >= SWIPE) turnRef.current(g.dx < 0 ? 1 : -1);
      },
    }),
  ).current;

  const share = async () => {
    if (!page?.picture) return;
    setFailed(false);
    try {
      await sharePicture(await wrappedImage(page.picture, c, `remeed-${periodQuery(period).split('=')[1]}`));
    } catch {
      setFailed(true);
    }
  };

  const column = { width: '100%', maxWidth: 560, alignSelf: 'center' } as const;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Backdrop />
      <View style={[column, { paddingTop: insets.top + space.md, paddingHorizontal: space.lg, gap: space.md }]}>
        {pages.length ? (
          <View
            testID="wrapped-progress"
            accessibilityRole="progressbar"
            accessibilityLabel={twr.pageOf(index + 1, pages.length)}
            aria-valuemin={1}
            aria-valuemax={pages.length}
            aria-valuenow={index + 1}
            style={{ flexDirection: 'row', gap: space.xs }}>
            {pages.map((p, i) => (
              <View key={p.id} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= index ? c.accentText : c.lineDefault }} />
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <H2 accessibilityRole="header" style={{ flex: 1 }}>
            {titleOf(r, twr)}
          </H2>
          <IconButton icon="close" tone="ghost" label={twr.close} onPress={close} />
        </View>
      </View>

      <View style={{ flex: 1 }} {...swipe.panHandlers}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: space.xl }}>
            {page ? (
              // Behind the words: a third to go back, the rest to go on. The buttons below say the same aloud.
              <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]} aria-hidden>
                <Pressable testID="wrapped-tap-previous" accessible={false} tabIndex={-1} style={[{ flex: 1 }, sideways]} onPress={() => turn(-1)} />
                <Pressable testID="wrapped-tap-next" accessible={false} tabIndex={-1} style={[{ flex: 2 }, sideways]} onPress={() => turn(1)} />
              </View>
            ) : null}
            <View aria-live="polite" style={[column, { paddingHorizontal: space.xl, pointerEvents: 'none' }]}>
              {page ? (
                <Rise key={page.id}>
                  <View testID={`wrapped-page-${page.id}`} style={{ alignItems: 'center', gap: space.md }}>
                    <Eyebrow>{page.eyebrow}</Eyebrow>
                    {page.big !== undefined ? (
                      <Display testID="wrapped-big" color={c.accentText} style={page.big.length > 4 ? s.big : s.huge}>
                        {page.big}
                      </Display>
                    ) : null}
                    <Title accessibilityRole="header" style={s.title}>
                      {page.title}
                    </Title>
                    {page.lines.map((line) => (
                      <Body key={line} style={{ textAlign: 'center' }}>
                        {line}
                      </Body>
                    ))}
                    {page.note ? <Muted style={{ textAlign: 'center', fontSize: 13 }}>{page.note}</Muted> : null}
                  </View>
                </Rise>
              ) : (
                <View testID="wrapped-empty" style={{ alignItems: 'center', gap: space.md }}>
                  <Title style={s.title}>{twr.emptyTitle}</Title>
                  <Body style={{ textAlign: 'center' }}>{twr.empty}</Body>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={[column, { paddingHorizontal: space.lg, paddingBottom: web ? (`max(env(safe-area-inset-bottom), ${space.lg}px)` as unknown as number) : Math.max(insets.bottom, space.lg), gap: space.sm }]}>
        {failed ? <Muted style={{ textAlign: 'center', color: c.danger }}>{twr.shareFailed}</Muted> : null}
        {page?.id === 'end' && h && !measures ? (
          <Button
            variant="soft"
            icon="add"
            label={twr.healthAdd}
            onPress={() => {
              setMeasures(true);
              setAt(pages.length);
            }}
          />
        ) : null}
        {page ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <IconButton icon="chevron-back" label={twr.previous} disabled={index === 0} onPress={() => turn(-1)} />
            <View style={{ flex: 1, alignItems: 'center', minHeight: size.tap, justifyContent: 'center' }}>
              {web && page.picture ? <Button compact variant="ghost" icon="share-outline" label={twr.shareShort} accessibilityLabel={twr.share} onPress={() => void share()} /> : null}
            </View>
            <IconButton icon="chevron-forward" label={twr.next} disabled={index === last} onPress={() => turn(1)} />
          </View>
        ) : (
          <Button variant="soft" label={twr.close} onPress={close} />
        )}
      </View>
    </View>
  );
}

/** Web: the browser scrolls up and down, and leaves sideways moves to the page. */
const sideways = web ? ({ touchAction: 'pan-y pinch-zoom', cursor: 'default' } as object) : null;

/** The words of a page rise into place; still, for who asked for less motion. */
function Rise({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) v.setValue(1);
    else Animated.timing(v, { toValue: 1, duration: 420, useNativeDriver: !web }).start();
  }, [reduced]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  huge: { fontSize: 112, lineHeight: 124, fontFamily: font.monoMedium, textAlign: 'center' },
  big: { fontSize: 72, lineHeight: 84, fontFamily: font.monoMedium, textAlign: 'center' },
  title: { textAlign: 'center', fontSize: 26, lineHeight: 32 },
});
