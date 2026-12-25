import { router } from 'expo-router';
import { View } from 'react-native';
import { clock, GlucoseChart, rangeColor, TREND_ARROW, useNow } from '@/components/diabetes';
import { Body, Button, Card, Display, Empty, Eyebrow, H2, Icon, Mono, Muted, RangeBadge, Row, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { classify, dayKey, formatGlucose, type GlucosePart, latest, summarize, trend } from '@/lib/diabetes';
import { useWarmup } from '@/components/CarelinkCard';
import { Prop3D } from '@/components/Prop3D';
import { PumpStrip } from '@/components/PumpStrip';
import { cgmTrend, isSensorId } from '@/lib/cgm';
import { escalation } from '@/lib/medSafety';
import { EscalationCard } from '@/components/Escalation';
import { useCgm, useGlucoseEntries } from '@/lib/cgmStore';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { num, t, tcl } from '@/lib/i18n';
import { useBasalWords, useHidden } from '@/lib/usePump';

/** After a low: the countdown to the next check. First on Today, whatever is hidden or moved there. */
export function RecheckCard() {
  const ready = useDiabetesReady();
  const at = useDiabetes((s) => s.recheckAt);
  return ready && at ? <Recheck at={at} /> : null;
}

function Recheck({ at }: { at: string }) {
  const c = usePalette();
  const clear = useDiabetes((s) => s.clearRecheck);
  const now = useNow(1000);
  const left = Math.max(0, Math.ceil((Date.parse(at) - now.getTime()) / 1000));
  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <Card style={{ borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.sm }}>
      <H2 color={c.danger}>{left ? t.recheckIn(mmss) : t.recheckNow}</H2>
      <Body>{t.hypoText}</Body>
      <Muted style={{ fontSize: 12 }}>{t.disclaimer}</Muted>
      <Row>
        <Button icon="water" label={t.recheck} onPress={() => router.push('/log')} />
        <Button variant="ghost" label={t.dismiss} onPress={clear} />
      </Row>
    </Card>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Display style={{ fontSize: 20 }}>{value}</Display>
      {sub ? <Muted style={{ fontSize: 12 }}>{sub}</Muted> : null}
    </View>
  );
}

/** A new sensor has no readings for its first two hours: say so, instead of an empty curve. */
function Warmup({ text }: { text: string }) {
  const c = usePalette();
  return (
    <Row testID="warmup" style={{ gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
      <Icon name="hourglass-outline" size={20} color={c.accentText} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontFamily: font.textMedium, color: c.accentText }}>{tcl.warmup}</Body>
        <Muted style={{ color: c.ink2 }}>{text}</Muted>
      </View>
    </Row>
  );
}

/** Where I am: last reading, insulin, today's totals and the last 24 h. */
export function GlucosePanel() {
  const c = usePalette();
  const ready = useDiabetesReady();
  const entries = useGlucoseEntries();
  const readings = useCgm((s) => s.readings);
  const words = useBasalWords();
  const parts = useHidden();
  const warming = useWarmup();
  const settings = useDiabetes((s) => s.settings);
  const now = useNow();

  if (!ready) return null;
  if (!entries.length) {
    return (
      <View testID="glucose-panel" style={{ gap: space.sm }}>
        {warming ? <Warmup text={warming} /> : null}
        <Empty icon="water-outline" scene="drop" title={t.firstLog} hint={t.firstLogHint} action={<Button icon="add" label={t.logAction} onPress={() => router.push('/log')} />} />
      </View>
    );
  }

  const minutes = (at: string) => Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 60_000));
  const last = latest(entries, 'glucose');
  // A sensor reading gets a CGM-style arrow (rate over 15 min); a fingerstick, the usual one.
  const fromSensor = !!last && isSensorId(last.id);
  const arrow = last ? (fromSensor ? cgmTrend(readings, last.at) : trend(entries, last)) : null;
  const color = last ? rangeColor(c, classify(last.value, settings)) : c.muted;
  // For an hour after a very low or very high reading, what to do stays under it.
  const level = last && minutes(last.at) < 60 ? escalation(last.value, settings) : undefined;
  // The last dose I decided on, not the pump's own corrections.
  const rapid = latest(entries.filter((e) => !e.auto), 'insulin', 'rapid');
  const today = summarize(entries.filter((e) => dayKey(e.at) === dayKey(now)));
  // A pump's basal isn't typed: with nothing from the pump today, the empty fact is left out, unless chosen.
  const hide = (p: GlucosePart) => parts.hide(p) || (p === 'basal' && parts.pump && !parts.chosen && !today.basal);

  return (
    <View testID="glucose-panel" style={{ gap: space.sm }}>
      <Card style={{ gap: space.xs }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>{t.glucose}</Eyebrow>
          {last ? <RangeBadge range={classify(last.value, settings)} /> : null}
        </Row>
        {last ? (
          <Row style={{ gap: space.sm }}>
            <View style={{ flex: 1, gap: space.xs }}>
              <Row style={{ alignItems: 'baseline', gap: space.sm }}>
                <Display big testID="last-glucose" color={color}>{num(formatGlucose(last.value, settings.unit))}</Display>
                {arrow ? (
                  <Mono accessibilityLabel={t.trends[arrow]} style={{ fontSize: 34, color }}>{TREND_ARROW[arrow]}</Mono>
                ) : null}
                <Muted>{settings.unit}</Muted>
              </Row>
              <Muted>{`${t.ago(minutes(last.at))} · ${clock(last.at)}${fromSensor ? ` · ${tcl.fromSensor}` : ''}`}</Muted>
            </View>
            {/* The drop of the welcome tour, in the colour of the range. */}
            <Prop3D scene="drop" size={88} tint={color} />
          </Row>
        ) : (
          <Mono style={{ fontSize: 48, lineHeight: 56, color }}>—</Mono>
        )}
        {warming ? <Warmup text={warming} /> : null}
        {!hide('chart') && <GlucoseChart entries={entries} settings={settings} now={now} />}
        {!hide('pumpStrip') && <PumpStrip />}
      </Card>
      {level ? <EscalationCard level={level} /> : null}
      {/* The day so far, in one card: the last dose, the basal, then the totals. */}
      {(!hide('rapid') || !hide('basal') || !hide('totals')) && (
        <Card style={{ padding: space.md, gap: space.sm }}>
          {(!hide('rapid') || !hide('basal')) && (
            <Row style={{ alignItems: 'stretch', gap: space.md }}>
              {!hide('rapid') && <Fact label={t.lastRapid} value={rapid ? `${num(rapid.value)} U` : '—'} sub={rapid ? t.ago(minutes(rapid.at)) : t.none} />}
              {!hide('basal') && <Fact label={words.today} value={today.basal ? `${num(today.basal)} U` : '—'} sub={today.basal ? words.taken : t.notLogged} />}
            </Row>
          )}
          {!hide('totals') && (
            <View style={{ gap: 2, ...(hide('rapid') && hide('basal') ? {} : { borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.sm }) }}>
              <Muted style={{ fontSize: 12 }}>{t.todayTotals}</Muted>
              <Mono style={{ fontSize: 14 }}>{[`${t.rapid} ${num(today.rapid)} U`, hide('basal') ? '' : `${words.basal} ${num(today.basal)} U`, `${num(today.carbs)} g`].filter(Boolean).join(' · ')}</Mono>
              {today.avg !== undefined && (
                <Muted style={{ fontSize: 13 }}>
                  {`${t.average} ${num(formatGlucose(today.avg, settings.unit))} · ${t.range} ${num(formatGlucose(today.min!, settings.unit))}–${num(formatGlucose(today.max!, settings.unit))}`}
                </Muted>
              )}
            </View>
          )}
        </Card>
      )}
    </View>
  );
}
