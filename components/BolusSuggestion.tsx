import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { clock, useNow } from '@/components/diabetes';
import { Body, Button, Card, Mono, Muted, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { computeBolus } from '@/lib/bolus';
import { useGlucoseEntries } from '@/lib/cgmStore';
import { formatGlucose } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, t } from '@/lib/i18n';
import { tsafety } from '@/lib/safetyText';

const u = (n: number) => num(Math.round(n * 100) / 100);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${u(Math.abs(n))} U`;

/** "Suggestion: X U" with its calculation. Fills the field only when tapped. */
export function BolusSuggestion({ carbs, glucose, onUse }: { carbs?: number; glucose?: number; onUse: (units: number) => void }) {
  const c = usePalette();
  const bolus = useDiabetes((s) => s.bolus);
  const diabetes = useDiabetes((s) => s.settings);
  // Sensor readings too: a low the sensor saw counts like a typed one.
  const entries = useGlucoseEntries();
  const now = useNow();
  const [open, setOpen] = useState(false);
  // The capped dose asked for once: the second tap fills it in.
  const [asked, setAsked] = useState<string>();
  const r = computeBolus({ carbs, glucose, entries, bolus, diabetes, now });
  const hypo = r.warnings.includes('hypo') || !!r.low;
  const capped = r.warnings.includes('capped');
  // What the first tap was about: other numbers ask again.
  const about = `${carbs}|${glucose}|${r.rounded}`;
  const blocked = hypo || r.warnings.includes('invalid') || r.warnings.includes('missingParams');
  const g = (v: number) => num(formatGlucose(v, diabetes.unit));

  const line = (label: string, detail: string, value: string) => (
    <Row style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Body style={{ fontSize: 14 }}>{label}</Body>
        {detail ? <Muted style={{ fontSize: 12, lineHeight: 16 }}>{detail}</Muted> : null}
      </View>
      <Mono>{value}</Mono>
    </Row>
  );

  return (
    <Card style={{ padding: space.md, gap: space.sm, borderColor: hypo ? c.danger : c.line, backgroundColor: hypo ? c.dangerSoft : c.bg }}>
      {!blocked && (
        <Row style={{ gap: space.sm }}>
          <Body style={{ flex: 1, fontSize: 18 }}>{t.bolus.suggestion(u(r.rounded))}</Body>
          {r.rounded > 0 && (
            <Button
              variant="soft"
              label={capped && asked === about ? tsafety.useMax(u(r.rounded)) : t.bolus.use}
              onPress={() => (capped && asked !== about ? setAsked(about) : onUse(r.rounded))}
            />
          )}
        </Row>
      )}
      {blocked && <Body style={{ color: hypo ? c.danger : c.ink }}>{t.bolus.none}</Body>}
      {r.warnings.map((w) => (
        <Muted key={w} style={{ color: w === 'hypo' || w === 'recentHypo' ? c.danger : w === 'noGlucose' ? c.muted : c.warn }}>
          {w === 'recentHypo'
            ? tsafety.recentLow(`${g(r.low!.value)} ${diabetes.unit}`, clock(r.low!.at))
            : w === 'capped'
              ? tsafety.capped(u(r.uncapped!), u(bolus.maxBolus))
              : t.bolus.warnings[w]}
        </Muted>
      ))}
      {!blocked && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen(!open)}
            style={{ minHeight: size.tap - 4, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
            <Muted>{t.bolus.details}</Muted>
          </Pressable>
          {open && (
            <View style={{ gap: space.sm }}>
              {line(t.bolus.meal, carbs && r.icr ? `${num(carbs)} g ÷ ${num(r.icr)} (${t.bolus.blocks[r.block]})` : '', signed(r.meal))}
              {line(
                t.bolus.correction,
                glucose !== undefined ? `(${g(glucose)} − ${g(bolus.target!)}) ÷ ${g(bolus.isf!)}` : '',
                signed(r.correction),
              )}
              {line(t.bolus.iob, r.iob > 0 ? t.bolus.iobNote(u(r.iob)) : '', signed(-r.iobUsed))}
              {line(t.bolus.rounding, t.bolus.roundingDetail(u(r.total), num(bolus.step)), `${u(r.rounded)} U`)}
            </View>
          )}
        </>
      )}
      {!r.warnings.includes('missingParams') && <Muted style={{ fontSize: 12 }}>{tsafety.limits(u(bolus.maxBolus))}</Muted>}
      <Muted style={{ fontSize: 12 }}>{t.disclaimer}</Muted>
    </Card>
  );
}
