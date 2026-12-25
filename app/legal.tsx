import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Segments } from '@/components/GoalsBits';
import { DesignName } from '@/components/DesignName';
import { Body, Button, Card, goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { isFr } from '@/lib/i18n';
import { legal, PRIVACY_EN, type LegalPart } from '@/lib/legalText';
import { sellerReady } from '@/lib/seller';

const PARTS: { key: LegalPart; label: string }[] = [
  { key: 'vente', label: 'Vente' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'donnees', label: 'Vos données' },
];

/** Terms of sale, legal notice and privacy policy. */
export default function Legal() {
  const asked = useLocalSearchParams<{ part?: string }>().part;
  // Terms of sale only once something is sold.
  const parts = sellerReady() ? PARTS : PARTS.filter((p) => p.key !== 'vente');
  const [part, setPart] = useState<LegalPart>(parts.find((p) => p.key === asked)?.key ?? parts[0].key);
  return (
    <Screen>
      <PageHeader back title={isFr ? 'Informations légales' : 'Legal information'} onClose={() => goBack('/settings')} />
      <Segments options={parts} value={part} onChange={setPart} />
      {isFr ? null : <Muted>These texts are in French.</Muted>}
      <Card style={{ gap: space.lg }}>
        {[...(!isFr && part === 'donnees' ? [PRIVACY_EN] : []), ...legal()[part]].map((s) => (
          <View key={s.title} style={{ gap: space.xs }}>
            <Body accessibilityRole="header" aria-level={2} style={{ fontFamily: font.textMedium }}>
              {s.title}
            </Body>
            {s.lines.map((l) => (
              <Muted key={l} selectable>
                <DesignName>{l}</DesignName>
              </Muted>
            ))}
            {s.link ? <Button compact variant="ghost" icon="open-outline" label={s.link.label} onPress={() => void Linking.openURL(s.link!.url)} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
