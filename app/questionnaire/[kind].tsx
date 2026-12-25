import { type Href, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CrisisLines } from '@/components/CrisisLines';
import { Explain } from '@/components/Explain';
import { Body, Button, Card, Display, Eyebrow, goBack, H2, Icon, IconButton, Muted, PageHeader, pressedState, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { band, complete, dayOf, ITEMS, maxScore, needsHelp, resultsOf, score, type TestKind, type TestResult, testWait } from '@/lib/care';
import { dayLabel } from '@/lib/careFormat';
import { useCare, useCareReady } from '@/lib/careStore';
import { forms, tca } from '@/lib/careText';
import { deleteResult } from '@/lib/undo';

const close = () => goBack('/follow' as Href);

/** PHQ-9 or GAD-7: the questions, then the results over time. Never a diagnosis. */
export default function Questionnaire() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const ready = useCareReady();
  const tracks = useCare((s) => s.tracks);
  const [filling, setFilling] = useState<boolean | undefined>(undefined);
  if (!ready) return null;
  const k: TestKind = kind === 'gad7' ? 'gad7' : 'phq9';
  const results = resultsOf(tracks, k);
  return filling || !results.length ? <Form kind={k} onDone={() => setFilling(false)} /> : <Results kind={k} results={results} wait={testWait(tracks, k, Date.now())} onFill={() => setFilling(true)} />;
}

/** Help first, before any number. */
function Help() {
  const c = usePalette();
  return (
    <View testID="help-first" style={{ gap: space.md }}>
      <Card style={{ borderColor: c.warm, backgroundColor: c.warmSoft }}>
        <Body style={{ fontFamily: font.textMedium }}>{tca.helpFirst}</Body>
      </Card>
      <CrisisLines />
    </View>
  );
}

function Form({ kind, onDone }: { kind: TestKind; onDone: () => void }) {
  const c = usePalette();
  const form = forms[kind];
  const [answers, setAnswers] = useState<(number | undefined)[]>(() => new Array(ITEMS[kind]).fill(undefined));
  const [start] = useState(answers);
  const { leave, dialog } = useLeaveGuard(useDirty(start, answers));
  const left = answers.filter((a) => a === undefined).length;
  const save = () => {
    if (!complete(kind, answers)) return;
    useCare.getState().addTest({ kind, at: new Date().toISOString(), answers });
    onDone();
  };
  return (
    <>
      <Screen>
        <PageHeader title={tca.testName[kind]} guarded onClose={() => leave(close)} />
        <Body style={{ fontFamily: font.textMedium }}>{form.lead}</Body>
        {form.items.map((text, i) => (
          <View key={i} style={{ gap: space.md }}>
            <Card testID={`question-${i + 1}`} style={{ gap: space.sm }}>
              <Muted style={{ fontSize: 13 }}>{tca.questionN(i + 1, ITEMS[kind])}</Muted>
              <Body style={{ fontFamily: font.textMedium, lineHeight: 24 }}>{text}</Body>
              {form.answers.map((a, v) => {
                const on = answers[i] === v;
                return (
                  <Pressable
                    key={a}
                    accessibilityRole="button"
                    accessibilityLabel={a}
                    {...pressedState(on)}
                    onPress={() => setAnswers(answers.map((x, j) => (j === i ? v : x)))}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : pressed ? c.bgMuted : c.surface })}>
                    <Icon name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? c.accentText : c.lineStrong} />
                    <Body style={{ color: on ? c.accentText : c.ink }}>{a}</Body>
                  </Pressable>
                );
              })}
            </Card>
            {/* Said at once, whether or not the rest gets filled in. */}
            {kind === 'phq9' && i === 8 && (answers[8] ?? 0) > 0 ? <Help /> : null}
          </View>
        ))}
        {left ? <Muted>{tca.remaining(left)}</Muted> : null}
        <Muted style={{ fontSize: 13 }}>{tca.credit}</Muted>
        <SaveBar icon="checkmark" label={tca.see} onSave={save} disabled={left > 0} />
      </Screen>
      {dialog}
    </>
  );
}

function Results({ kind, results, wait, onFill }: { kind: TestKind; results: TestResult[]; wait: number; onFill: () => void }) {
  const c = usePalette();
  const [last, ...older] = results;
  const total = score(last.answers);
  const b = band(kind, total);
  const when = (r: TestResult) => dayLabel(dayOf(r.at));
  return (
    <Screen>
      <PageHeader title={tca.testName[kind]} onClose={close} />
      {needsHelp(last) ? <Help /> : null}
      <Card testID="test-result" style={{ gap: space.sm }}>
        <Explain id={kind}>
          <Eyebrow>{`${tca.result} · ${when(last)}`}</Eyebrow>
        </Explain>
        <Row style={{ alignItems: 'baseline' }}>
          <Display big>{total}</Display>
          <Muted>{`/ ${maxScore(kind)}`}</Muted>
        </Row>
        {/* Where the score falls among the bands. */}
        <View aria-hidden style={{ flexDirection: 'row', gap: 2 }}>
          {tca.bands[kind].map((name, i) => (
            <View key={name} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i <= b ? c.accentText : c.bgMuted }} />
          ))}
        </View>
        <H2 style={{ fontSize: 18 }}>{tca.bands[kind][b]}</H2>
        {older.length ? <Muted>{tca.before(score(older[0].answers), when(older[0]))}</Muted> : null}
        {total >= 10 ? <Body>{tca.seeDoctor}</Body> : null}
        <Muted>{tca.notDiagnosis}</Muted>
      </Card>
      <Row style={{ flexWrap: 'wrap' }}>
        <Button variant={wait ? 'soft' : 'primary'} icon="create-outline" label={tca.refill} onPress={onFill} />
        {wait ? <Muted style={{ flex: 1 }}>{tca.wait(wait)}</Muted> : null}
      </Row>
      <Card style={{ paddingVertical: space.sm }}>
        {results.map((r, i) => (
          <Row key={r.id} style={{ minHeight: size.tap, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <Muted style={{ width: 110 }}>{when(r)}</Muted>
            <Body style={{ flex: 1, fontSize: 15 }}>{`${score(r.answers)} · ${tca.bands[kind][band(kind, score(r.answers))]}`}</Body>
            <IconButton icon="trash-outline" tone="ghost" label={`${tca.deleteResult} (${when(r)})`} onPress={() => deleteResult(r.id)} />
          </Row>
        ))}
      </Card>
      <Muted style={{ fontSize: 13 }}>{tca.credit}</Muted>
    </Screen>
  );
}
