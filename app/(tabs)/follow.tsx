import { type Href, router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { CareFollow } from '@/components/CareFollow';
import { GlucoseFollow } from '@/components/GlucoseFollow';
import { Body, Button, IconButton, Screen, TopBar, usePalette } from '@/components/ui';
import { radius } from '@/constants/theme';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { tcost } from '@/lib/costsText';
import { tmo } from '@/lib/modesText';
import { tpat } from '@/lib/patternsText';
import { trx } from '@/lib/rxText';
import { tagp } from '@/lib/agpText';
import { t } from '@/lib/i18n';

/** Glucose, the check-ins, or a switch between the two for someone who follows both. */
export default function Follow() {
  const c = usePalette();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const diabetes = useHasDiabetes();
  const checks = useCare((s) => !!s.care?.measures.length || s.tracks.length > 0);
  const current = !diabetes || (checks && view === 'care') ? 'care' : 'glucose';
  return (
    <Screen>
      <TopBar
        title={t.follow}
        actions={
          current === 'care' ? (
            <IconButton icon="options-outline" label={tca.title} onPress={() => router.push('/settings/care' as Href)} />
          ) : (
            <IconButton icon="options-outline" label={t.diabetesSettings} onPress={() => router.push('/diabetes-settings' as Href)} />
          )
        }
      />
      {diabetes && checks ? (
        <View style={{ flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: c.bgMuted }}>
          {(['glucose', 'care'] as const).map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              aria-pressed={key === current}
              onPress={() => router.setParams({ view: key })}
              style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: key === current ? c.bg : 'transparent' }}>
              <Body style={{ color: key === current ? c.ink : c.muted }}>{key === 'care' ? tca.mine : tca.glucose}</Body>
            </Pressable>
          ))}
        </View>
      ) : null}
      {current === 'care' ? <CareFollow /> : <GlucoseFollow />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        <Button variant="soft" icon="calendar-outline" label={t.dayWeek.weekTitle} onPress={() => router.push('/week' as Href)} />
        {current === 'glucose' ? <Button variant="soft" icon="pulse-outline" label={tagp.open} onPress={() => router.push('/glucose-report' as Href)} /> : null}
        <Button variant="soft" icon="git-compare-outline" label={tpat.open} onPress={() => router.push('/patterns' as Href)} />
        <Button variant="soft" icon="wallet-outline" label={tcost.open} onPress={() => router.push('/costs' as Href)} />
        <Button variant="soft" icon="airplane-outline" label={tmo.tripOpen} onPress={() => router.push('/travel' as Href)} />
        <Button variant="soft" icon="thermometer-outline" label={tmo.sickOpen} onPress={() => router.push('/sick' as Href)} />
        <Button variant="soft" icon="document-text-outline" label={trx.title} onPress={() => router.push('/prescriptions' as Href)} />
      </View>
    </Screen>
  );
}
