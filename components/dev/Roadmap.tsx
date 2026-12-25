import AsyncStorage from '@react-native-async-storage/async-storage';
import { openBrowserAsync } from 'expo-web-browser';
import { type ReactNode, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { PageTabs } from '@/components/PageTabs';
import { Body, Button, Card, Eyebrow, goBack, H2, Icon, IconButton, Mono, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { parseTicks, type Finding, type Item, type Roadmap as Data, shipped, stepOf, type Test, type Ticks, TICKS_KEY, toggleTick } from '@/lib/devRoadmap';
import { dateLocale, t } from '@/lib/i18n';
import { trm } from './text';
import { usePullToRefresh } from './usePullToRefresh';
import { useRoadmap } from './useRoadmap';

const when = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? iso : new Date(at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' });
};

const open = (url: string) => void (Platform.OS === 'web' ? Linking.openURL(url) : openBrowserAsync(url));

/** React Native Web presses on Space for buttons only: a checkbox would scroll the page instead. */
const spaceTicks = (tick: () => void) =>
  Platform.OS === 'web'
    ? ({
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key !== ' ') return;
          e.preventDefault();
          if (!e.repeat) tick();
        },
      } as object)
    : null;

/** The work on remeed, for the person who decides it: preview builds only (metro.config.js). */
export function Roadmap() {
  const c = usePalette();
  const { data, offline, busy, refresh } = useRoadmap();
  const [view, setView] = useState<'roadmap' | 'test'>('roadmap');
  usePullToRefresh(refresh);
  // "Updated N min ago" moves on by itself.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [data]);

  return (
    <Screen>
      <PageHeader back title={trm.title} onClose={() => goBack('/settings')} right={<IconButton icon="refresh" label={trm.refresh} onPress={() => void refresh()} />} />
      <PageTabs tabs={[{ key: 'roadmap', label: trm.roadmap }, { key: 'test', label: trm.test }]} value={view} onChange={setView} />
      {data ? (
        <>
          {/* Only the offline line is announced, once: it stays put through the automatic refreshes. */}
          <Muted testID="roadmap-age" accessibilityLiveRegion={offline ? 'polite' : 'none'} style={{ fontSize: 12, textAlign: 'center', color: offline ? c.warn : c.muted }}>
            {offline ? trm.offline(when(data.generatedAt)) : busy ? trm.refreshing : trm.updated(t.ago(Math.max(0, Math.floor((now - Date.parse(data.generatedAt)) / 60_000))))}
          </Muted>
          {view === 'roadmap' ? <Plan data={data} /> : <Tests tests={data.whatToTest} />}
        </>
      ) : (
        <Muted style={{ textAlign: 'center' }}>{trm.refreshing}</Muted>
      )}
    </Screen>
  );
}

function Plan({ data }: { data: Data }) {
  const c = usePalette();
  const { totals } = data;
  const backlog = data.phases.flatMap((p) => p.backlog.map((b) => ({ ...b, key: `${p.id}-${b.milestone}` })));
  return (
    <>
      <Card testID="roadmap-waiting" style={{ gap: space.sm, backgroundColor: data.waiting.length ? c.warnSoft : c.surface }}>
        <Eyebrow>{trm.waiting}</Eyebrow>
        {data.waiting.length ? data.waiting.map((w, i) => <Body key={i}>{w}</Body>) : <Muted>{trm.nothingWaiting}</Muted>}
      </Card>
      <Row testID="roadmap-totals" style={{ alignItems: 'stretch' }}>
        <Total value={`${totals.live}/${totals.prs}`} label={trm.prs} />
        <Total value={`${totals.findingsShipped}/${totals.findings}`} label={trm.findings} />
      </Row>

      <Eyebrow>{trm.moving}</Eyebrow>
      {data.active.length ? data.active.map((i) => <Moving key={i.key} item={i} />) : <Muted>{trm.nothingMoving}</Muted>}

      {data.phases.map((p) => {
        const done = p.items.filter(shipped);
        return (
          <View key={p.id} style={{ gap: space.sm }}>
            <H2>{p.title}</H2>
            {p.goal ? <Muted>{p.goal}</Muted> : null}
            {p.items.filter((i) => !shipped(i)).map((i) => <Entry key={i.key} item={i} />)}
            {done.length ? (
              <Fold title={trm.done(done.length)}>
                {done.map((i) => <Entry key={i.key} item={i} />)}
              </Fold>
            ) : null}
          </View>
        );
      })}

      {data.extras.length ? (
        <Fold title={`${trm.side} · ${data.extras.length}`}>
          {data.extras.map((i) => <Entry key={i.key} item={i} />)}
        </Fold>
      ) : null}
      {backlog.length ? (
        <Fold title={`${trm.backlog} · ${backlog.reduce((n, b) => n + b.findings.length, 0)}`}>
          {backlog.map((b) => (
            <View key={b.key} style={{ gap: space.sm }}>
              <Mono style={{ color: c.muted, fontSize: 12 }}>{b.milestone}</Mono>
              <Findings list={b.findings} />
            </View>
          ))}
        </Fold>
      ) : null}
      {data.decisions.length ? (
        <Fold title={`${trm.decisions} · ${data.decisions.length}`}>
          {data.decisions.map((d, i) => (
            <Row key={`${d.id}-${i}`} style={{ alignItems: 'flex-start', gap: space.sm }}>
              <Mono style={{ color: c.muted, fontSize: 12, minWidth: 40 }}>{d.id}</Mono>
              <Body style={{ flex: 1, fontSize: 14 }}>{d.text}</Body>
            </Row>
          ))}
        </Fold>
      ) : null}
    </>
  );
}

function Total({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ flex: 1, gap: space.xs, padding: space.md }}>
      <Mono style={{ fontFamily: font.monoMedium, fontSize: 22 }}>{value}</Mono>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
    </Card>
  );
}

function Moving({ item }: { item: Item }) {
  const c = usePalette();
  const at = stepOf(item.stage);
  return (
    <Card testID={`moving-${item.key}`} style={{ gap: space.sm }}>
      <Body style={{ fontFamily: font.textSemi }}>{item.title}</Body>
      <View accessible role="img" aria-label={trm.stepOf(at < 0 ? trm.notStarted : trm.steps[Math.min(at, 4)])} style={{ flexDirection: 'row', gap: space.xs }}>
        {trm.steps.map((step, i) => (
          <View key={step} style={{ flex: 1, gap: space.xs }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: i < at ? c.success : i === at ? c.accent : c.bgMuted }} />
            <Muted numberOfLines={1} style={{ fontSize: 11, textAlign: 'center', color: i === at ? c.ink : c.muted }}>{step}</Muted>
          </View>
        ))}
      </View>
      {item.label ? <Muted>{item.label}</Muted> : null}
      {item.next ? <Body style={{ fontSize: 14 }}>{trm.next(item.next)}</Body> : null}
      <Refs item={item} />
      <Found item={item} />
    </Card>
  );
}

function Entry({ item }: { item: Item }) {
  return (
    <Card style={{ gap: space.xs, padding: space.md }}>
      <Body style={{ fontFamily: font.textMedium }}>{item.title}</Body>
      {item.label ? <Muted>{item.label}</Muted> : null}
      {item.next ? <Muted style={{ fontSize: 13 }}>{item.next}</Muted> : null}
      <Refs item={item} />
      <Found item={item} />
    </Card>
  );
}

/** The pull request, its checks and its last commit. */
function Refs({ item }: { item: Item }) {
  const c = usePalette();
  const rest = [item.ci ? `CI ${item.ci}` : '', item.head.slice(0, 7)].filter(Boolean).join(' · ');
  if (!item.pr && !rest) return null;
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      {item.pr ? <PrLink pr={item.pr} repo={item.repo} /> : null}
      {rest ? <Mono style={{ color: c.muted, fontSize: 12 }}>{rest}</Mono> : null}
    </Row>
  );
}

function PrLink({ pr, repo }: { pr: number; repo: string }) {
  const c = usePalette();
  const url = `https://github.com/${repo || 'evanhzg/remeed'}/pull/${pr}`;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`PR #${pr}`} onPress={() => open(url)} hitSlop={12} style={{ paddingVertical: space.xs }}>
      <Mono style={{ color: c.accentText, fontSize: 13, textDecorationLine: 'underline' }}>{`PR #${pr}`}</Mono>
    </Pressable>
  );
}

function Found({ item }: { item: Item }) {
  if (!item.findings.length) return null;
  return (
    <Fold quiet title={trm.findingsN(item.findings.length)} label={`${trm.findingsN(item.findings.length)}, ${item.title}`}>
      <Findings list={item.findings} />
    </Fold>
  );
}

function Findings({ list }: { list: Finding[] }) {
  const c = usePalette();
  const dot: Record<string, string> = { critical: c.danger, high: c.danger, medium: c.warn, low: c.muted };
  return (
    <View style={{ gap: space.sm }}>
      {list.map((f, i) => (
        <Row key={`${f.id}-${i}`} style={{ alignItems: 'flex-start', gap: space.sm }}>
          {/* The severity is in words too, for a screen reader: the colour is not the only cue. */}
          <View accessible role="img" aria-label={f.severity} style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: dot[f.severity] ?? c.muted }} />
          <Mono style={{ color: c.muted, fontSize: 12 }}>{f.id}</Mono>
          <Body style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{f.title}</Body>
        </Row>
      ))}
    </View>
  );
}

/** A line that opens on tap. `quiet`: inside a card, without one of its own. */
/** `label`: its name for a screen reader, when several folds read the same. */
function Fold({ title, label, quiet, initial = false, children }: { title: string; label?: string; quiet?: boolean; initial?: boolean; children: ReactNode }) {
  const c = usePalette();
  const [shown, setShown] = useState(initial);
  return (
    <View style={{ gap: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-expanded={shown}
        onPress={() => setShown(!shown)}
        style={({ pressed }) => [
          { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap },
          !quiet && { paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: pressed ? c.line : c.bgMuted },
        ]}>
        <Body style={{ flex: 1, fontSize: 14, fontFamily: font.textMedium, color: quiet ? c.accentText : c.ink }}>{title}</Body>
        <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
      </Pressable>
      {shown ? children : null}
    </View>
  );
}

function Tests({ tests }: { tests: Test[] }) {
  const [ticks, setTicks] = useState<Ticks | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(TICKS_KEY).then(
      (saved) => setTicks(parseTicks(saved)),
      () => setTicks({}),
    );
  }, []);
  const change = (next: Ticks) => {
    setTicks(next);
    AsyncStorage.setItem(TICKS_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  const first = (tests.find((x) => x.where === 'dev') ?? tests[0])?.id;
  if (!tests.length) return <Muted>{trm.nothingToTest}</Muted>;
  // Not before the saved ticks are read: a tap would write over them.
  if (!ticks) return null;
  return (
    <>
      {tests.map((x) => (
        <TestCard
          key={x.id}
          test={x}
          initial={x.id === first}
          ticked={ticks[x.id] ?? []}
          onTick={(step) => change(toggleTick(ticks, x.id, step))}
          onReset={() => change({ ...ticks, [x.id]: [] })}
        />
      ))}
    </>
  );
}

function TestCard({ test, initial, ticked, onTick, onReset }: { test: Test; initial: boolean; ticked: string[]; onTick: (step: string) => void; onReset: () => void }) {
  const c = usePalette();
  const [shown, setShown] = useState(initial);
  const n = test.steps.filter((s) => ticked.includes(s)).length;
  const dev = test.where === 'dev';
  return (
    <Card testID={`test-${test.id}`} style={{ gap: space.md, padding: space.md }}>
      <Pressable accessibilityRole="button" aria-expanded={shown} onPress={() => setShown(!shown)} style={{ gap: space.xs, minHeight: size.tap }}>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          <View style={{ paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: dev ? c.warmSoft : c.successSoft }}>
            <Mono style={{ fontSize: 12, color: dev ? c.warm : c.success }}>{test.where || '?'}</Mono>
          </View>
          <Mono style={{ flex: 1, fontSize: 12, color: c.muted }}>{[test.version, when(test.date)].filter(Boolean).join(' · ')}</Mono>
          <Mono style={{ fontSize: 12, color: test.steps.length && n === test.steps.length ? c.success : c.muted }}>{trm.ticked(n, test.steps.length)}</Mono>
          <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
        </Row>
        <Body style={{ fontFamily: font.textSemi }}>{test.title}</Body>
      </Pressable>
      {shown ? (
        <>
          {test.pr ? <PrLink pr={test.pr} repo="" /> : null}
          {test.summary ? <Muted>{test.summary}</Muted> : null}
          <View>
            {test.steps.map((step, i) => {
              const on = ticked.includes(step);
              return (
                <Pressable
                  key={`${i}-${step}`}
                  accessibilityRole="checkbox"
                  aria-checked={on}
                  accessibilityState={{ checked: on }}
                  onPress={() => onTick(step)}
                  {...spaceTicks(() => onTick(step))}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: space.sm, minHeight: size.tap, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: pressed ? c.accentSoft : 'transparent' })}>
                  <Icon name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.success : c.muted} />
                  <Mono style={{ fontSize: 13, lineHeight: 22, color: c.muted }}>{`${i + 1}.`}</Mono>
                  <Body style={{ flex: 1, fontSize: 15, color: on ? c.muted : c.ink }}>{step}</Body>
                </Pressable>
              );
            })}
          </View>
          {test.limits.length ? (
            <View style={{ gap: space.xs }}>
              <Eyebrow>{trm.limits}</Eyebrow>
              {test.limits.map((l, i) => <Muted key={i}>{`• ${l}`}</Muted>)}
            </View>
          ) : null}
          {n ? <Button compact variant="ghost" icon="refresh" label={trm.reset} onPress={onReset} /> : null}
        </>
      ) : null}
    </Card>
  );
}
