import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Segments } from '@/components/GoalsBits';
import { DesignName } from '@/components/DesignName';
import { Body, Card, goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { isFr } from '@/lib/i18n';
import { legal, type LegalPart } from '@/lib/legalText';
import { sellerReady } from '@/lib/seller';

const PARTS: { key: LegalPart; label: string }[] = [
  { key: 'vente', label: 'Vente' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'donnees', label: 'Vos données' },
];

/** Terms of sale, legal notice and privacy policy. */
export default function Legal() {
  const asked = useLocalSearchParams<{ part?: string }>().part;
  const [part, setPart] = useState<LegalPart>(PARTS.find((p) => p.key === asked)?.key ?? 'vente');
  return (
    <Screen>
      <PageHeader back title={isFr ? 'Informations légales' : 'Legal information'} onClose={() => goBack('/settings')} />
      <Segments options={PARTS} value={part} onChange={setPart} />
      {sellerReady() ? null : <Muted testID="legal-draft">{isFr ? "Projet : rien n'est encore en vente, et les mentions entre crochets restent à compléter." : 'Draft: nothing is on sale yet, and the parts in brackets are still to be filled in.'}</Muted>}
      {isFr ? null : <Muted>These texts are in French, the language of the sale.</Muted>}
      <Card style={{ gap: space.lg }}>
        {legal()[part].map((s) => (
          <View key={s.title} style={{ gap: space.xs }}>
            <Body accessibilityRole="header" aria-level={2} style={{ fontFamily: font.textMedium }}>
              {s.title}
            </Body>
            {s.lines.map((l) => (
              <Muted key={l} selectable>
                <DesignName>{l}</DesignName>
              </Muted>
            ))}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
