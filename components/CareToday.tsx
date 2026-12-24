import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Faces } from '@/components/CareInputs';
import { MoodFace } from '@/components/MoodFace';
import { useNow } from '@/components/diabetes';
import { Disc, Fill, useTint } from '@/components/Tinted';
import { Body, Button, Card, Eyebrow, H2, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { type Care, checksToday, defOf, lowSpell, toneOf } from '@/lib/care';
import { formatValue, idsIn } from '@/lib/careFormat';
import { useHelping } from '@/lib/circleHome';
import { useCare, useCareReady, useChecks, useHasDiabetes } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';
import { num } from '@/lib/i18n';
import { MEASURE_ICONS, TONE_ACCENT } from '@/lib/tint';

/** Nobody asked yet: one card, gone as soon as it is answered either way. */
function Ask() {
  const diabetes = useHasDiabetes();
  return (
    <Card testID="care-ask" style={{ gap: space.sm }}>
      <H2>{diabetes ? tca.moreTitle : tca.chooseTitle}</H2>
      <Muted>{diabetes ? tca.moreBody : tca.chooseBody}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button icon="options-outline" label={tca.choose} onPress={() => router.push('/settings/care' as Href)} />
        <Button variant="ghost" label={tca.later} onPress={() => useCare.getState().setConditions(diabetes ? ['diabetes'] : [])} />
      </Row>
    </Card>
  );
}

function Hard() {
  return (
    <View testID="low-spell" style={{ gap: space.sm }}>
      <Body style={{ fontSize: 15 }}>{tca.hard}</Body>
      <Button compact variant="soft" icon="heart-outline" label={tca.toPlan} onPress={() => router.push('/support' as Href)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

/** The same hand held out when the check-in is hidden from Today but still done elsewhere. */
export function HardSpell() {
  const ready = useCareReady();
  const checks = useChecks();
  const now = useNow(60_000).getTime();
  return ready && lowSpell(checks, now) ? <Card><Hard /></Card> : null;
}

/** One thing noted today: its icon, its number, and for a level its colour and how far up it is. */
function Noted({ id, values, custom }: { id: string; values: Record<string, number>; custom: Care['custom'] }) {
  const c = usePalette();
  const tone = toneOf(id, values[id]);
  const accent = tone ? TONE_ACCENT[tone] : 'blue';
  const tint = useTint(accent);
  const def = defOf(id, custom);
  const level = def?.kind === 'level' && values[id] !== undefined ? values[id] : undefined;
  const name = measureName(id, custom);
  const text = formatValue(id, values, custom);
  return (
    <View testID={`noted-${id}`} role="img" aria-label={`${name}, ${level === undefined ? text : tca.outOf(num(level), 10)}`} style={{ flexGrow: 1, flexBasis: 132, borderRadius: 16, borderWidth: 1, borderColor: tint.line, backgroundColor: tint.soft, overflow: 'hidden' }}>
      {level === undefined ? null : <Fill value={level / 10} color={tint.fill} />}
      <Row style={{ gap: space.sm, padding: space.sm }}>
        <Disc icon={MEASURE_ICONS[id as keyof typeof MEASURE_ICONS] ?? 'create-outline'} accent={accent} size={34} />
        <View style={{ flex: 1 }}>
          <Muted numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: c.ink2 }}>{name}</Muted>
          <Mono numberOfLines={1} style={{ fontFamily: font.monoMedium, fontSize: 17, lineHeight: 22 }}>{level === undefined ? text : num(level)}</Mono>
        </View>
      </Row>
    </View>
  );
}

/** How the person is today: one tap on a face notes it; the rest of the check-in is behind "Détails". */
export function CareToday() {
  const c = usePalette();
  const ready = useCareReady();
  const care = useCare((s) => s.care);
  const helping = useHelping().length > 0;
  const checks = useChecks();
  const now = useNow(60_000).getTime();
  const last = checksToday(checks, now)[0];
  const mood = last?.values.mood;
  const face = useTint(TONE_ACCENT[toneOf('mood', mood) ?? 'middle']);
  if (!ready) return null;
  // Someone here only for their circle isn't asked about their own health.
  if (!care) return helping ? null : <Ask />;
  if (!care.measures.length) return null;

  const others = last ? idsIn(last, care).filter((id) => id !== 'mood') : [];
  return (
    <Card testID="care-today" style={{ gap: space.md }}>
      {last ? (
        <>
        <Row style={{ gap: space.md }}>
          {mood ? <MoodFace level={mood} size={48} color={face.fg} /> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Eyebrow>{tca.doneToday}</Eyebrow>
            {mood ? <Body style={{ fontFamily: font.textMedium }}>{tca.moods[mood - 1]}</Body> : null}
          </View>
          <Button compact variant="soft" label={tca.details} onPress={() => router.push(`/check?id=${last.id}` as Href)} />
        </Row>
        {others.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {others.map((id) => <Noted key={id} id={id} values={last.values} custom={care.custom} />)}
          </View>
        ) : null}
        </>
      ) : (
        <>
          <H2 style={{ fontSize: 18 }}>{tca.checkToday}</H2>
          {care.measures.includes('mood') ? (
            <Faces value={undefined} onChange={(v) => v && useCare.getState().addCheck({ at: new Date().toISOString(), values: { mood: v } })} />
          ) : (
            <Button variant="soft" icon="create-outline" label={tca.check} onPress={() => router.push('/check' as Href)} style={{ alignSelf: 'flex-start' }} />
          )}
        </>
      )}
      {lowSpell(checks, now) ? (
        <View style={{ paddingTop: space.md, borderTopWidth: 1, borderTopColor: c.line }}>
          <Hard />
        </View>
      ) : null}
    </Card>
  );
}
