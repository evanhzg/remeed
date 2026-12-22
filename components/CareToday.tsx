import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { Faces } from '@/components/CareInputs';
import { MoodFace } from '@/components/MoodFace';
import { useNow } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, H2, Muted, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { checksToday, lowSpell } from '@/lib/care';
import { formatValue, idsIn } from '@/lib/careFormat';
import { useHelping } from '@/lib/circleHome';
import { useCare, useCareReady, useChecks, useHasDiabetes } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';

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

/** How the person is today: one tap on a face notes it; the rest of the check-in is behind "Détails". */
export function CareToday() {
  const c = usePalette();
  const ready = useCareReady();
  const care = useCare((s) => s.care);
  const helping = useHelping().length > 0;
  const checks = useChecks();
  const now = useNow(60_000).getTime();
  if (!ready) return null;
  // Someone here only for their circle isn't asked about their own health.
  if (!care) return helping ? null : <Ask />;
  if (!care.measures.length) return null;

  const today = checksToday(checks, now);
  const last = today[0];
  const mood = last?.values.mood;
  const others = last ? idsIn(last, care).filter((id) => id !== 'mood') : [];
  return (
    <Card testID="care-today" style={{ gap: space.md }}>
      {last ? (
        <Row style={{ gap: space.md }}>
          {mood ? <MoodFace level={mood} size={44} on /> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Eyebrow>{tca.doneToday}</Eyebrow>
            {mood ? <Body style={{ fontFamily: font.textMedium }}>{tca.moods[mood - 1]}</Body> : null}
            {others.length ? <Muted numberOfLines={2} style={{ fontSize: 13 }}>{others.map((id) => `${measureName(id, care.custom)} ${formatValue(id, last.values, care.custom)}`).join(' · ')}</Muted> : null}
          </View>
          <Button compact variant="soft" label={tca.details} onPress={() => router.push(`/check?id=${last.id}` as Href)} />
        </Row>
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
