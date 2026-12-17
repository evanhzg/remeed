import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Rect } from 'react-native-svg';
import { Chip, rangeColor } from '@/components/diabetes';
import { Segments } from '@/components/GoalsBits';
import { Reorder } from '@/components/Reorder';
import { Body, Card, Eyebrow, Icon, type IconName, Muted, Row } from '@/components/ui';
import { dark, font, light, type Palette, radius, space } from '@/constants/theme';
import { useColorScheme } from '@/components/useColorScheme';
import { useCare, useChecks, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { useCgm } from '@/lib/cgmStore';
import { useDiabetes } from '@/lib/diabetesStore';
import { useGoals } from '@/lib/goalsStore';
import { isFr, t, twidgetSizes } from '@/lib/i18n';
import { useReminders } from '@/lib/remindersStore';
import { useStore } from '@/lib/store';
import { buildFeed, type Feed } from '@/lib/widgetFeed';
import { type Block, BLOCKS, DIABETES_BLOCKS, LOOKS, type WidgetPrefs } from '@/lib/widgetPrefs';
import { useBasalWords } from '@/lib/usePump';
import { useWidgetPrefs, useWidgetStore } from '@/lib/widgetStore';

const LISTS: readonly Block[] = ['check', 'next', 'stock', 'steps'];

/** What the widget shows, its order and colours. Every tap is kept, and reaches the widget at its next refresh. */
export function WidgetChoices() {
  const prefs = useWidgetPrefs();
  const words = useBasalWords();
  const diabetes = useHasDiabetes();
  const checks = useCare((s) => !!s.care?.measures.length);
  const save = (p: Partial<WidgetPrefs>) => useWidgetStore.getState().set({ ...prefs, ...p });
  const offered = BLOCKS.filter((b) => prefs.show.includes(b) || (b === 'check' ? checks : diabetes || !DIABETES_BLOCKS.includes(b)));
  const lists = prefs.show.filter((b) => LISTS.includes(b));
  // The glucose side has its own place; only the lists are ordered.
  const fixed = (show: Block[]) => BLOCKS.filter((b) => show.includes(b) && !LISTS.includes(b));
  return (
    <Card testID="widget-choices" style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Preview prefs={prefs} />
        <Muted style={{ fontSize: 13 }}>{twidgetSizes.preview}</Muted>
      </View>
      <View style={{ gap: space.sm }}>
        <Eyebrow>{twidgetSizes.what}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {offered.map((b) => (
            <Chip
              key={b}
              label={b === 'basal' ? words.basal : twidgetSizes.blocks[b]}
              on={prefs.show.includes(b)}
              onPress={() => {
                const show = prefs.show.includes(b) ? prefs.show.filter((x) => x !== b) : [...prefs.show, b];
                save({ show: [...fixed(show), ...show.filter((x) => LISTS.includes(x))] });
              }}
            />
          ))}
        </Row>
        {prefs.show.length ? null : <Muted>{twidgetSizes.nothing}</Muted>}
      </View>
      {lists.length > 1 ? (
        <View style={{ gap: space.xs }}>
          <Eyebrow>{twidgetSizes.order}</Eyebrow>
          <Reorder sections={[{ key: '', ids: lists }]} label={(id) => twidgetSizes.blocks[id as Block]} noSection="" onChange={(next) => save({ show: [...fixed(prefs.show), ...(next.flatMap((s) => s.ids) as Block[])] })} />
        </View>
      ) : null}
      <View style={{ gap: space.sm }}>
        <Eyebrow>{twidgetSizes.look}</Eyebrow>
        <Segments options={LOOKS.map((key) => ({ key, label: twidgetSizes.looks[key] }))} value={prefs.look} onChange={(look) => save({ look })} />
      </View>
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Chip label={twidgetSizes.discreet} on={!!prefs.discreet} onPress={() => save({ discreet: !prefs.discreet })} />
        <Muted style={{ fontSize: 13 }}>{twidgetSizes.discreetHint}</Muted>
      </View>
    </Card>
  );
}

/** The medium widget as it will look, from the same summary the server makes. */
function Preview({ prefs }: { prefs: WidgetPrefs }) {
  const system = useColorScheme();
  const words = useBasalWords();
  const c = (prefs.look === 'auto' ? system : prefs.look) === 'dark' ? dark : light;
  const items = useStore((s) => s.items);
  const reminders = useReminders((s) => s.reminders);
  const entries = useDiabetes((s) => s.entries);
  const settings = useDiabetes((s) => s.settings);
  const readings = useCgm((s) => s.readings);
  const carelink = useCgm((s) => s.status);
  const goals = useGoals((s) => s.goals);
  const steps = useGoals((s) => s.steps);
  const care = useCare((s) => s.care);
  const lastCheck = useChecks()[0]?.at;
  const feed = useMemo(
    // 'UTC': no shift, the device already reads its own hours.
    () => buildFeed({ now: Date.now(), tz: 'UTC', lang: isFr ? 'fr' : 'en', items, reminders, entries, settings, readings, carelink, goals, steps, care, lastCheck, prefs }),
    [items, reminders, entries, settings, readings, carelink, goals, steps, care, lastCheck, prefs],
  );
  const on = (b: Block) => prefs.show.includes(b);
  const sugar = on('glucose');
  const facts = on('pump') && feed.pump ? [feed.pump.iob !== undefined && `${feed.pump.iob} U`, feed.pump.reservoir !== undefined && `${feed.pump.reservoir} U`, feed.pump.battery !== undefined && `${feed.pump.battery} %`].filter(Boolean).join(' · ') : '';
  const lines = linesOf(feed, prefs.show).slice(0, sugar ? 5 : 6);
  return (
    <View
      testID="widget-preview"
      aria-hidden
      style={{ flexDirection: 'row', gap: space.md, minHeight: 158, maxWidth: 364, width: '100%', alignSelf: 'center', padding: 14, borderRadius: 24, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, boxShadow: c.shadowRaised }}>
      {sugar ? (
        <View style={{ width: 104, justifyContent: 'space-between' }}>
          <View>
            <Body style={{ fontFamily: font.display, fontSize: 34, lineHeight: 40, color: feed.glucose ? rangeColor(c, feed.glucose.range === 'veryHigh' ? 'high' : feed.glucose.range) : c.muted }}>{feed.glucose ? `${feed.glucose.text} ${feed.glucose.arrow}` : '—'}</Body>
            <Muted style={{ fontSize: 11, color: c.muted }}>{feed.glucose ? t.ago(feed.glucose.minutes) : settings.unit}</Muted>
          </View>
          <Curve feed={feed} c={c} />
          {on('basal') ? <Body style={{ fontSize: 12, lineHeight: 16, fontFamily: font.textSemi, color: feed.basal.done ? c.success : c.warm }}>{[words.basal, feed.basal.done ? '✓' : feed.basal.due].filter(Boolean).join(' ')}</Body> : null}
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 5 }}>
        {!sugar && on('basal') ? <Body style={{ fontSize: 12, lineHeight: 16, fontFamily: font.textSemi, color: feed.basal.done ? c.success : c.warm }}>{[words.basal, feed.basal.done ? '✓' : feed.basal.due].filter(Boolean).join(' ')}</Body> : null}
        {facts ? <Body style={{ fontSize: 11, lineHeight: 15, color: c.muted }}>{facts}</Body> : null}
        {lines.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={l.icon} size={12} color={l.hot ? c.warm : l.quiet ? c.success : c.accentText} />
            <Body numberOfLines={1} style={{ flex: 1, fontSize: 12, lineHeight: 16, color: l.quiet ? c.muted : c.ink }}>{l.title}</Body>
            {l.when ? <Body style={{ fontSize: 11, lineHeight: 16, fontFamily: font.textMedium, color: l.hot ? c.warm : c.muted }}>{l.when}</Body> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

type Line = { icon: IconName; title: string; when?: string; hot?: boolean; quiet?: boolean };
function linesOf(feed: Feed, show: Block[]): Line[] {
  return show.flatMap((b): Line[] => {
    if (b === 'next') return !feed.next.length ? [{ icon: 'checkmark-circle-outline', title: twidgetSizes.noNext, quiet: true }] : feed.next.map((n) => ({ icon: 'calendar', title: n.title, when: n.when, hot: n.late }));
    if (b === 'stock') return !feed.stock.length ? [{ icon: 'checkmark-circle-outline', title: twidgetSizes.noStock, quiet: true }] : feed.stock.map((s) => ({ icon: 'cube', title: s.name, when: s.text, hot: s.now }));
    if (b === 'steps') return (feed.steps ?? []).map((s) => ({ icon: 'flag', title: s.title, hot: s.late }));
    if (b === 'check' && feed.check) return [{ icon: feed.check.done ? 'checkmark-circle' : 'create', title: tca.check, quiet: feed.check.done }];
    return [];
  });
}

function Curve({ feed, c }: { feed: Feed; c: Palette }) {
  const spark = feed.spark ?? [];
  if (spark.length < 2) return <View style={{ height: 34, borderRadius: radius.sm, backgroundColor: c.surface }} />;
  const [low, high] = feed.target ?? [70, 180];
  const max = Math.max(high + 30, ...spark.map((p) => p[1]));
  const min = Math.min(low - 20, ...spark.map((p) => p[1]));
  const y = (v: number) => 2 + (1 - (v - min) / (max - min)) * 30;
  return (
    <Svg width={104} height={34}>
      <Rect x={0} y={y(high)} width={104} height={y(low) - y(high)} rx={4} fill={c.successSoft} />
      <Polyline points={spark.map(([ago, v]) => `${2 + (1 - ago / 180) * 100},${y(v)}`).join(' ')} fill="none" stroke={c.success} strokeWidth={2} />
    </Svg>
  );
}
